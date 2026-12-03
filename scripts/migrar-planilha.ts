// Migração inicial (5.12): lê reference/csv/*.xlsx e popula a Planilha Mãe.
//
//   npx vite-node scripts/migrar-planilha.ts            → só simula e grava o relatório (nada no banco)
//   npx vite-node scripts/migrar-planilha.ts --gravar   → grava
//
// Entra como o usuário do .env (ADMIN_USERNAME/ADMIN_PASSWORD) e usa as mesmas funções do importador,
// então a RLS vale. Idempotente: cada bloco vira um lote "Migração inicial · <aba> · n/N"; lote já
// gravado (e não desfeito) é pulado. Tudo pode ser desfeito pela tela de lotes (líder e acima).
import "dotenv/config";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { createClient } from "@supabase/supabase-js";
import { completarValores, prepararEdital, type ItemLista, type NovoEdital } from "@/modules/planilha-mae/dados";
import { avaliarRegras, chaveUrl, type Regra } from "@/modules/planilha-mae/regras";
import { converterLinha, type Mapeamento } from "@/modules/planilha-mae/plataforma";
import { lerData } from "@/modules/planilha-mae/csv";
import { duplicadosNoArquivo, normalizarTitulo, CONFIG_PADRAO, type ConfigDuplicados } from "@/modules/planilha-mae/duplicidade";

const GRAVAR = process.argv.includes("--gravar");
const PASTA = path.resolve("reference/csv");
const LINHAS_PROTEGIDAS = 454; // linhas da aba Geral até a 454 (contando o cabeçalho) ficam protegidas
const BLOCO = 250;
const LOTE = "Migração inicial";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Falta ${k} no .env`);
  return v;
};
const sb = createClient(env("VITE_SUPABASE_URL"), env("VITE_SUPABASE_ANON_KEY"), { auth: { persistSession: false } });

// ---------------------------------------------------------------- leitura da planilha
type Celula = ExcelJS.CellValue;
function texto(v: Celula, preferirLink = false): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    // Datas do Excel chegam como meia-noite UTC.
    const d = v.toISOString().slice(0, 10).split("-");
    return `${d[2]}/${d[1]}/${d[0]}`;
  }
  if (typeof v === "object") {
    if ("hyperlink" in v) return preferirLink && v.hyperlink ? String(v.hyperlink) : texto(v.text as Celula);
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return texto(v.result as Celula);
    if ("text" in v) return String((v as { text: unknown }).text);
    if ("error" in v) return "";
    return "";
  }
  return String(v);
}
const vazio = (s: string) => (/^\s*[-–—]?\s*$/.test(s) ? "" : s.trim());

function lerAba(ws: ExcelJS.Worksheet, colunas: number, colunasLink: number[] = []) {
  const linhas: { n: number; valores: string[] }[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const valores = Array.from({ length: colunas }, (_, i) => vazio(texto(row.getCell(i + 1).value, colunasLink.includes(i))));
    if (valores.some(Boolean)) linhas.push({ n, valores });
  });
  return linhas;
}

// ---------------------------------------------------------------- mapeamentos por aba
const GERAL = [
  "campo.categorias", "campo.titulo", "campo.tipo_incentivo", "campo.deadline", "campo.valor_incentivo", "campo.pj_pf",
  "campo.descricao", "campo.nacional_inter", "campo.estados", "campo.leis_incentivo", "campo.site", "campo.contato",
  "campo.hub", "campo.fonte", "campo.data_add", "campo.subiu_no_site",
];
// 5.5: Área de abrangência, Categoria (Plataforma), Nome, Tipo, Deadline Inscrição, Valor, PJ/PF, Resumo, Nac/Inter, Site, Contato, Hub, Fonte
const VENCIDOS = [
  "campo.legacy_area", "campo.categorias", "campo.titulo", "campo.tipo_incentivo", "campo.deadline", "campo.valor_incentivo",
  "campo.pj_pf", "campo.descricao", "campo.nacional_inter", "campo.site", "campo.contato", "campo.hub", "campo.fonte",
];

interface Linha {
  aba: string;
  n: number;
  edital: NovoEdital;
  erros: string[]; // impedem gravar (título ou site vazio)
  avisos: string[]; // regras e conversão: relatados, não corrigidos
  protegido: boolean;
}

async function main() {
  const arquivo = readdirSync(PASTA).find((f) => f.toLowerCase().endsWith(".xlsx"));
  if (!arquivo) throw new Error(`Nenhum .xlsx em ${PASTA}`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(PASTA, arquivo));
  const aba = (nome: string) => {
    const ws = wb.worksheets.find((w) => w.name.trim().toLowerCase() === nome.toLowerCase());
    if (!ws) throw new Error(`Aba "${nome}" não encontrada`);
    return ws;
  };

  const { error: eLogin } = await sb.auth.signInWithPassword({
    email: `${env("ADMIN_USERNAME")}@${process.env.VITE_USERNAME_EMAIL_DOMAIN || "usuarios.hip.local"}`,
    password: env("ADMIN_PASSWORD"),
  });
  if (eLogin) throw new Error(`Login: ${eLogin.message}`);
  const [listas, regras, maps, cfg] = await Promise.all([
    sb.from("listas").select("*"),
    sb.from("regras_preenchimento").select("*"),
    sb.from("mapeamentos_plataforma").select("*"),
    sb.from("config_duplicados").select("*").eq("id", 1).maybeSingle(),
  ]);
  for (const r of [listas, regras, maps]) if (r.error) throw r.error;
  const config = (cfg.data as ConfigDuplicados | null) ?? CONFIG_PADRAO;

  const converter = (nomeAba: string, n: number, valores: string[], destinos: string[], protegido: boolean): Linha => {
    const conv = converterLinha(valores, destinos, { maps: maps.data as Mapeamento[], listas: listas.data as ItemLista[], padroes: {} });
    const { valores: e, problemas } = avaliarRegras(completarValores(conv.edital), regras.data as Regra[]);
    const edital = prepararEdital(e);
    const erros: string[] = [];
    if (!edital.titulo?.trim()) erros.push("sem título");
    if (!edital.site?.trim()) erros.push("sem site");
    if (edital.valor_minimo != null && edital.valor_maximo != null && edital.valor_minimo > edital.valor_maximo) {
      edital.valor_minimo = null;
      conv.avisos.push("valor mínimo maior que o máximo (mínimo descartado)");
    }
    return { aba: nomeAba, n, edital, erros, avisos: [...conv.avisos, ...problemas.map((p) => p.mensagem)], protegido };
  };

  const geral = lerAba(aba("Editais - Geral"), 16, [10]).map((l) => converter("Geral", l.n, l.valores, GERAL, l.n <= LINHAS_PROTEGIDAS));
  // A aba Vencidos mistura dois formatos: o antigo (13 colunas, site na 10ª) e linhas coladas no formato
  // do Geral com "Área de abrangência" na frente (17 colunas, site na 12ª). Decide linha a linha.
  const pareceUrl = (s: string) => /^(https?:\/\/|www\.)|^[\w-]+(\.[\w-]+)+(\/|$)/i.test(s);
  const layouts = { antigo: 0, novo: 0 };
  const vencidos = lerAba(aba("Editais Vencidos - Geral"), 17, [9, 11]).map((l) => {
    const novo = !pareceUrl(l.valores[9]!) && pareceUrl(l.valores[11]!);
    layouts[novo ? "novo" : "antigo"]++;
    const r = converter("Vencidos", l.n, novo ? l.valores : l.valores.slice(0, 13), novo ? ["campo.legacy_area", ...GERAL] : VENCIDOS, false);
    if (novo) r.avisos.push("linha no formato de 17 colunas (Geral + Área)");
    return r;
  });
  // Duplicados: mesmo esquema do Geral com "Indústria" no início (que é a categoria).
  const duplicadosAba = lerAba(aba("Editais Duplicados"), 16, [10]).map((l) => converter("Duplicados", l.n, l.valores, GERAL, false));

  const embaixadas = lerAba(aba("Embaixadas"), 7, [1]).map(({ n, valores: v }) => ({
    n,
    pais_org: v[0]!,
    site: v[1] || null,
    foco: v[2] || null,
    programas: v[3] || null,
    potencial: v[4] || null,
    prioridade: v[5] ? Math.min(5, (v[5].match(/★/g) ?? []).length || Number(v[5]) || 0) : null,
    pesquisador: v[6] || null,
  }));
  const hubs = lerAba(aba("HUBs"), 7, [1]).map(({ n, valores: v }) => ({
    n,
    nome: v[0]!,
    site: v[1] || null,
    contato: v[2] || null,
    extracao: v[3] || null,
    resumo: v[4] || null,
    data_verificacao: lerData(v[5]),
    qtd_extraidos: /^\d+$/.test(v[6] ?? "") ? Number(v[6]) : null,
    dataBruta: v[5],
  }));

  // Repetidos dentro da planilha (Geral + Vencidos), com a mesma pontuação do sistema.
  const base = [...geral, ...vencidos].filter((l) => !l.erros.length);
  const repetidos = duplicadosNoArquivo(base.map((l) => l.edital), config)
    .map((d, i) => (d ? { candidato: base[i]!, original: base[d.pos]!, ...d } : null))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Cópia idêntica: mesmo título normalizado, mesmo site e mesmo prazo.
  const iguais = (r: { candidato: Linha; original: Linha }) =>
    normalizarTitulo(r.candidato.edital.titulo) === normalizarTitulo(r.original.edital.titulo) &&
    chaveUrl(r.candidato.edital.site) === chaveUrl(r.original.edital.site) &&
    (r.candidato.edital.deadline ?? "") === (r.original.edital.deadline ?? "");
  // Cópias da aba Vencidos que continuam no Geral: no sistema "Vencidos" é filtro do prazo, então fica só a do Geral.
  const copias = new Set(repetidos.filter((r) => r.candidato.aba === "Vencidos" && r.original.aba === "Geral" && iguais(r)).map((r) => r.candidato));
  const repetidosRevisao = repetidos.filter((r) => !copias.has(r.candidato) && !copias.has(r.original));

  // ------------------------------------------------------------ relatório
  const hoje = new Date().toISOString().slice(0, 10);
  const venc = (l: Linha) => !l.edital.prazo_continuo && l.edital.deadline && l.edital.deadline < hoje;
  const resumo = (ls: Linha[]) => ({
    linhas: ls.length,
    gravaveis: ls.filter((l) => !l.erros.length).length,
    rejeitadas: ls.filter((l) => l.erros.length).length,
    com_avisos: ls.filter((l) => l.avisos.length).length,
    vao_para_vencidos: ls.filter((l) => !l.erros.length && venc(l)).length,
    abertos: ls.filter((l) => !l.erros.length && !venc(l)).length,
  });
  const contarAvisos = (ls: Linha[]) => {
    const c = new Map<string, number>();
    for (const l of ls) for (const a of l.avisos) {
      const k = a.replace(/"[^"]*"/g, '"…"');
      c.set(k, (c.get(k) ?? 0) + 1);
    }
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
  };
  const relatorio = {
    arquivo,
    geral: { ...resumo(geral), protegidas: geral.filter((l) => l.protegido && !l.erros.length).length, avisos: contarAvisos(geral) },
    vencidos: { ...resumo(vencidos), formatos: layouts, ainda_abertos_pelo_prazo: vencidos.filter((l) => !l.erros.length && !venc(l)).length, avisos: contarAvisos(vencidos) },
    duplicados_aba: resumo(duplicadosAba),
    copias_de_vencidos_no_geral_nao_importadas: { total: copias.size, linhas_vencidos: [...copias].map((l) => l.n) },
    para_revisao_na_aba_duplicados: {
      total: repetidosRevisao.length,
      alto: repetidosRevisao.filter((r) => r.nivel === "alto").length,
      possivel: repetidosRevisao.filter((r) => r.nivel === "possivel").length,
    },
    repetidos_na_planilha: {
      total: repetidos.length,
      alto: repetidos.filter((r) => r.nivel === "alto").length,
      possivel: repetidos.filter((r) => r.nivel === "possivel").length,
      exemplos: repetidos.slice(0, 15).map((r) => `${r.pontos} pts · ${r.candidato.aba} ${r.candidato.n} "${r.candidato.edital.titulo}" ≈ ${r.original.aba} ${r.original.n} "${r.original.edital.titulo}"`),
      por_par_de_abas: Object.fromEntries([...repetidos.reduce((m, r) => { const k = `${r.original.aba}→${r.candidato.aba} ${r.nivel}${iguais(r) ? " (cópia idêntica)" : ""}`; return m.set(k, (m.get(k) ?? 0) + 1); }, new Map<string, number>())]),
    },
    embaixadas: embaixadas.length,
    hubs: { total: hubs.length, data_nao_reconhecida: hubs.filter((h) => h.dataBruta && !h.data_verificacao).length },
    rejeitadas: [...geral, ...vencidos, ...duplicadosAba].filter((l) => l.erros.length).map((l) => `${l.aba} linha ${l.n}: ${l.erros.join(", ")} · "${l.edital.titulo || l.edital.site || ""}"`),
  };
  const saida = process.env.RELATORIO ?? path.resolve("reference/csv/relatorio-migracao.json");
  writeFileSync(saida, JSON.stringify(relatorio, null, 2));
  console.log(JSON.stringify({ ...relatorio, rejeitadas: relatorio.rejeitadas.length, geral: { ...relatorio.geral, avisos: undefined }, vencidos: { ...relatorio.vencidos, avisos: undefined } }, null, 2));
  console.log(`Relatório completo: ${saida}`);
  if (!GRAVAR) return console.log("\nSimulação apenas. Rode com --gravar para gravar.");

  // ------------------------------------------------------------ gravação
  const { data: lotesExistentes, error: eL } = await sb.from("import_batches").select("arquivo_nome").is("desfeito_em", null).like("arquivo_nome", `${LOTE}%`);
  if (eL) throw eL;
  const jaFeitos = new Set((lotesExistentes ?? []).map((l) => l.arquivo_nome as string));
  const idPorLinha = new Map<string, string>(); // "Geral:12" → id

  async function gravarAba(nome: string, ls: Linha[]) {
    const blocos = Math.ceil(ls.length / BLOCO);
    for (let b = 0; b < blocos; b++) {
      const parte = ls.slice(b * BLOCO, (b + 1) * BLOCO);
      const nomeLote = `${LOTE} · ${nome} · ${b + 1}/${blocos}`;
      if (jaFeitos.has(nomeLote)) {
        console.log(`pulado (já gravado): ${nomeLote}`);
        continue;
      }
      const ok = parte.filter((l) => !l.erros.length);
      const rej = parte.filter((l) => l.erros.length).map((l) => ({ linha: l.n, motivo: l.erros.join("; "), valores: [l.edital.titulo ?? "", l.edital.site ?? ""] }));
      const { data: lote, error } = await sb.rpc("importar_editais", {
        p_arquivo: nomeLote,
        p_perfil: "Planilha Mãe (migração)",
        p_total: parte.length,
        p_editais: ok.map((l) => l.edital),
        p_duplicados: [],
        p_rejeicoes: rej,
      });
      if (error) throw new Error(`${nomeLote}: ${error.message}`);
      // ids na ordem de inserção (created_at igual no lote: casa por título+site)
      const { data: criados, error: eC } = await sb.from("editais").select("id, titulo, site").eq("import_batch_id", lote as string);
      if (eC) throw eC;
      const livres = [...(criados ?? [])];
      for (const l of ok) {
        const i = livres.findIndex((c) => c.titulo === l.edital.titulo && c.site === l.edital.site);
        if (i >= 0) idPorLinha.set(`${l.aba}:${l.n}`, livres.splice(i, 1)[0]!.id as string);
      }
      const proteger = ok.filter((l) => l.protegido).map((l) => idPorLinha.get(`${l.aba}:${l.n}`)).filter(Boolean) as string[];
      if (proteger.length) {
        const { error: eP } = await sb.from("editais").update({ protegido: true }).in("id", proteger);
        if (eP) throw eP;
      }
      console.log(`ok: ${nomeLote} (${ok.length} gravados, ${rej.length} rejeitados, ${proteger.length} protegidos)`);
    }
  }
  await gravarAba("Geral", geral);
  await gravarAba("Vencidos", vencidos.filter((l) => !copias.has(l)));

  // Repetidos → aba Duplicados para revisão (como a varredura faz).
  const pares = repetidosRevisao
    .map((r) => ({ a: idPorLinha.get(`${r.original.aba}:${r.original.n}`), b: idPorLinha.get(`${r.candidato.aba}:${r.candidato.n}`), r }))
    .filter((p) => p.a && p.b);
  for (let i = 0; i < pares.length; i += 200) {
    const { error } = await sb.from("editais_duplicados").insert(
      pares.slice(i, i + 200).map((p) => ({ dados: p.r.candidato.edital, candidato_id: p.b, original_id: p.a, motivo: "varredura", pontos: p.r.pontos, sinais: p.r.sinais })),
    );
    if (error) throw error;
  }
  console.log(`ok: ${pares.length} pares repetidos enviados para a aba Duplicados`);

  // Aba "Editais Duplicados" da planilha → candidatos (motivo planilha), ligados ao original mais parecido.
  const loteDup = `${LOTE} · Duplicados · 1/1`;
  if (!jaFeitos.has(loteDup)) {
    const okDup = duplicadosAba.filter((l) => !l.erros.length);
    const { data: cand, error: eD } = await sb.rpc("detectar_duplicados", {
      p_itens: okDup.map((l, i) => ({ idx: i, titulo: l.edital.titulo, site: l.edital.site, pdf_urls: [], contato: l.edital.contato, deadline: l.edital.deadline, prazo_continuo: l.edital.prazo_continuo, trt_maior_valor: l.edital.trt_maior_valor, descricao: l.edital.descricao, hub: l.edital.hub })),
    });
    if (eD) throw eD;
    const melhor = new Map<number, { original_id: string; pontos: number; sinais: unknown }>();
    for (const c of (cand ?? []) as { idx: number; original_id: string; pontos: number; sinais: unknown }[])
      if (!melhor.has(c.idx) || c.pontos > melhor.get(c.idx)!.pontos) melhor.set(c.idx, c);
    const { error } = await sb.rpc("importar_editais", {
      p_arquivo: loteDup,
      p_perfil: "Planilha Mãe (migração)",
      p_total: duplicadosAba.length,
      p_editais: [],
      p_duplicados: okDup.map((l, i) => ({ dados: l.edital, original_id: melhor.get(i)?.original_id ?? "", motivo: "planilha", pontos: melhor.get(i)?.pontos ?? null, sinais: melhor.get(i)?.sinais ?? null })),
      p_rejeicoes: duplicadosAba.filter((l) => l.erros.length).map((l) => ({ linha: l.n, motivo: l.erros.join("; "), valores: [] })),
    });
    if (error) throw error;
    console.log(`ok: ${okDup.length} linhas da aba Duplicados enviadas para revisão`);
  }

  // Embaixadas e HUBs: só se a tabela estiver vazia (idempotente).
  for (const [tabela, linhas] of [
    ["embaixadas", embaixadas.map(({ n: _n, ...r }) => r)],
    ["hubs", hubs.map(({ n: _n, dataBruta: _d, ...r }) => r)],
  ] as const) {
    const { count } = await sb.from(tabela).select("id", { count: "exact", head: true });
    if (count) {
      console.log(`pulado: ${tabela} já tem ${count} linhas`);
      continue;
    }
    const { error } = await sb.from(tabela).insert(linhas as unknown as Record<string, unknown>[]);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    console.log(`ok: ${linhas.length} ${tabela}`);
  }
  console.log("\nMigração concluída.");
}


main().catch((e) => {
  console.error("ERRO:", e instanceof Error ? e.message : JSON.stringify(e));
  process.exit(1);
});
