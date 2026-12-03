import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CircleAlert, CopyCheck, Download, FileUp, Loader2, Pencil, RotateCcw, TriangleAlert, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { cn, formatarDataHora } from "@/lib/utils";
import type { NivelRank } from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { usePessoas } from "@/core/data/org";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Checkbox } from "@/components/ui/checkbox";
import { Vazio } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { Campo as CampoForm } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { SemAcesso } from "@/pages/Estados";
import { baixarArquivo, decodificar, gerarCsv, lerCsv, normalizarCabecalho, type CsvLido } from "./csv";
import { CAMPOS, chavesPlanilha, completarValores, prepararEdital, useListas, useRegras, valoresDe, type NovoEdital } from "./dados";
import { chavesCsv, detectarDuplicados, itemDeteccao, useConfigDuplicados, useLotes, useMapeamentos, usePerfisImportacao, type LoteImportacao } from "./dadosCsv";
import { ChipPontuacao, CompararComCadastrado, DialogoComparar } from "./Comparar";
import { duplicadosNoArquivo, type NivelDup, type Sinais } from "./duplicidade";
import { FormEdital } from "./FormEdital";
import { COLUNAS_PLATAFORMA, converterLinha, reconhecerPerfil, type PerfilImport } from "./plataforma";
import { avaliarRegras } from "./regras";

type Acao = "importar" | "duplicado" | "rejeitar";
/** Possível duplicado: de um edital da base ou de uma linha anterior do próprio arquivo. */
type DupPrevia = { pontos: number; nivel: NivelDup; sinais: Sinais; original_titulo: string } & (
  | { origem: "base"; original_id: string }
  | { origem: "arquivo"; linhaArquivo: number }
);
interface LinhaPrevia {
  n: number; // número da linha no arquivo (cabeçalho = 1)
  brutos: string[];
  edital: NovoEdital;
  erros: string[];
  avisos: string[];
  dup: DupPrevia | null;
  acao: Acao;
}

const NOME_PERFIL: Record<PerfilImport, string> = {
  plataforma: "Plataforma HipGlobal (23 colunas)",
  planilha: "Planilha Mãe (16 colunas)",
  manual: "Mapeamento manual",
};

const DESTINOS = [
  { grupo: "Planilha Mãe", itens: CAMPOS.filter((c) => c.chave !== "trt_maior_valor").map((c) => ({ v: `campo.${c.chave}`, r: c.rotulo })) },
  { grupo: "Plataforma (regras da plataforma)", itens: COLUNAS_PLATAFORMA.map((c) => ({ v: `plat.${c}`, r: c })) },
];

export function Importar() {
  const { ctx } = useSessao();
  const nivel = (ctx.ferramentas["planilha-mae"] ?? 0) as NivelRank;
  const qc = useQueryClient();
  const { data: listas = [] } = useListas();
  const { data: regras = [] } = useRegras();
  const { data: maps = [] } = useMapeamentos();
  const { data: perfisImp = [] } = usePerfisImportacao();
  const { data: config } = useConfigDuplicados();

  const [arquivo, setArquivo] = useState<{ nome: string; csv: CsvLido } | null>(null);
  const [perfil, setPerfil] = useState<PerfilImport>("manual");
  const [nomePerfilSalvo, setNomePerfilSalvo] = useState<string | null>(null);
  const [destinos, setDestinos] = useState<string[]>([]);
  const [salvarPerfil, setSalvarPerfil] = useState("");
  const [hub, setHub] = useState("");
  const [fonte, setFonte] = useState("");
  const [previa, setPrevia] = useState<LinhaPrevia[] | null>(null);
  const [processando, setProcessando] = useState(false);
  const [filtro, setFiltro] = useState<"todas" | "erros" | "avisos" | "duplicadas">("todas");
  const [corrigindo, setCorrigindo] = useState<LinhaPrevia | null>(null);
  const [comparando, setComparando] = useState<LinhaPrevia | null>(null);
  const [relatorio, setRelatorio] = useState<{ lote: string; importadas: number; duplicadas: number; rejeitadas: LinhaPrevia[] } | null>(null);

  if (nivel < 2) return <SemAcesso />;

  async function carregar(f: File) {
    const { texto, codificacao } = decodificar(await f.arrayBuffer());
    const lido = lerCsv(texto);
    if (!lido.cabecalho.length) return toast.error("Arquivo vazio.");
    const csv: CsvLido = { ...lido, codificacao };
    const assinatura = lido.cabecalho.map(normalizarCabecalho);
    const salvo = perfisImp.find((p) => p.cabecalhos.length === assinatura.length && p.cabecalhos.every((c, i) => c === assinatura[i]));
    const rec = reconhecerPerfil(lido.cabecalho);
    setArquivo({ nome: f.name, csv });
    setPerfil(salvo ? "manual" : rec.perfil);
    setNomePerfilSalvo(salvo?.nome ?? null);
    setDestinos(salvo ? lido.cabecalho.map((_, i) => salvo.mapeamento[String(i)] ?? "") : rec.destinos);
    setPrevia(null);
    setRelatorio(null);
  }

  function avaliar(edital: NovoEdital, avisosConversao: string[]) {
    const { valores, problemas } = avaliarRegras(completarValores(edital), regras);
    return {
      edital: valores,
      erros: problemas.filter((p) => p.severidade === "erro").map((p) => p.mensagem),
      avisos: [...avisosConversao, ...problemas.filter((p) => p.severidade === "aviso").map((p) => p.mensagem)],
    };
  }

  async function preVisualizar() {
    if (!arquivo) return;
    setProcessando(true);
    try {
      const linhas: LinhaPrevia[] = arquivo.csv.linhas.map((brutos, i) => {
        const conv = converterLinha(brutos, destinos, { maps, listas, padroes: { hub: hub || null, fonte: fonte || null } });
        return { n: i + 2, brutos, ...avaliar(conv.edital, conv.avisos), dup: null, acao: "importar" };
      });
      // Repetidos dentro do próprio arquivo (mesma pontuação do detector).
      duplicadosNoArquivo(linhas.map((l) => l.edital), config).forEach((d, i) => {
        if (!d) return;
        const o = linhas[d.pos]!;
        linhas[i]!.dup = { origem: "arquivo", linhaArquivo: o.n, original_titulo: o.edital.titulo ?? "", pontos: d.pontos, nivel: d.nivel, sinais: d.sinais };
      });
      // Contra a base: fica o candidato de maior pontuação.
      const candidatos = await detectarDuplicados(
        linhas.filter((l) => l.edital.site || l.edital.titulo).map((l) => itemDeteccao(l.n, l.edital)),
      );
      const porLinha = new Map(linhas.map((l) => [l.n, l]));
      for (const c of candidatos) {
        const l = porLinha.get(c.idx);
        if (l && (!l.dup || c.pontos > l.dup.pontos)) l.dup = { origem: "base", ...c };
      }
      for (const l of linhas) l.acao = l.erros.length ? "rejeitar" : l.dup ? "duplicado" : "importar";
      setPrevia(linhas);
      setFiltro("todas");
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setProcessando(false);
    }
  }

  async function confirmar() {
    if (!previa || !arquivo) return;
    setProcessando(true);
    try {
      const entram = previa.filter((l) => l.acao === "importar");
      const importar = entram.map((l) => prepararEdital(l.edital));
      const posicao = new Map(entram.map((l, i) => [l.n, i]));
      const duplicados = previa
        .filter((l) => l.acao === "duplicado")
        .map((l) => ({
          dados: prepararEdital(l.edital),
          original_id: l.dup?.origem === "base" ? l.dup.original_id : "",
          // repetido do arquivo: liga à linha que entrou neste lote
          original_pos: l.dup?.origem === "arquivo" ? (posicao.get(l.dup.linhaArquivo) ?? null) : null,
          motivo: l.dup?.origem === "arquivo" ? "arquivo" : "pontuacao",
          pontos: l.dup?.pontos ?? null,
          sinais: l.dup?.sinais ?? null,
        }));
      const rejeitadas = previa.filter((l) => l.acao === "rejeitar");
      const rejeicoes = rejeitadas.map((l) => ({ linha: l.n, motivo: l.erros.join("; ") || "rejeitada na pré-visualização", valores: l.brutos }));
      const nomePerfil = perfil === "manual" ? (salvarPerfil.trim() || nomePerfilSalvo || NOME_PERFIL.manual) : NOME_PERFIL[perfil];
      const { data: lote, error } = await supabase.rpc("importar_editais", {
        p_arquivo: arquivo.nome,
        p_perfil: nomePerfil,
        p_total: previa.length,
        p_editais: importar,
        p_duplicados: duplicados,
        p_rejeicoes: rejeicoes,
      });
      if (error) throw error;
      if (perfil === "manual" && salvarPerfil.trim()) {
        const mapeamento = Object.fromEntries(destinos.map((d, i) => [String(i), d]).filter(([, d]) => d));
        const r = await supabase
          .from("perfis_importacao")
          .upsert({ nome: salvarPerfil.trim(), cabecalhos: arquivo.csv.cabecalho.map(normalizarCabecalho), mapeamento }, { onConflict: "nome" });
        if (r.error) toast.error(`Lote importado, mas o perfil não foi salvo: ${mensagemErro(r.error)}`);
      }
      setRelatorio({ lote: lote as string, importadas: importar.length, duplicadas: duplicados.length, rejeitadas });
      setPrevia(null);
      toast.success("Importação concluída.");
      await Promise.all([
        qc.invalidateQueries({ queryKey: chavesPlanilha.editais }),
        qc.invalidateQueries({ queryKey: chavesCsv.lotes }),
        qc.invalidateQueries({ queryKey: chavesCsv.duplicados }),
        qc.invalidateQueries({ queryKey: chavesCsv.perfisImp }),
      ]);
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setProcessando(false);
    }
  }

  const visiveis = (previa ?? []).filter((l) =>
    filtro === "erros" ? l.erros.length : filtro === "avisos" ? l.avisos.length : filtro === "duplicadas" ? l.dup : true,
  );
  const conta = (a: Acao) => (previa ?? []).filter((l) => l.acao === a).length;

  return (
    <>
      <PageHeader
        rotulo="Ferramentas"
        titulo="Importador de CSV"
        descricao="CSVs dos scrapers e da planilha. Nada é gravado antes da confirmação; o lote inteiro pode ser desfeito."
        acoes={
          <Button variant="secondary" asChild>
            <Link to="/planilha-mae">
              <ArrowLeft /> Planilha Mãe
            </Link>
          </Button>
        }
      />

      {relatorio ? (
        <Relatorio r={relatorio} cabecalho={arquivo?.csv.cabecalho ?? []} onNovo={() => { setRelatorio(null); setArquivo(null); }} />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>1. Arquivo</CardTitle>
              <CardDescription>UTF-8 (com ou sem BOM) ou Windows-1252, separado por vírgula ou ponto e vírgula.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <label
                className="flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-border p-8 text-center hover:border-primary"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files[0];
                  if (f) void carregar(f);
                }}
              >
                <Upload className="size-8 text-accent" />
                <span className="font-semibold">{arquivo ? arquivo.nome : "Arraste o CSV aqui ou clique para escolher"}</span>
                <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && void carregar(e.target.files[0])} />
              </label>
              {arquivo ? (
                <div className="flex flex-wrap gap-2 text-sm">
                  <Chip>{arquivo.csv.linhas.length} linhas</Chip>
                  <Chip>{arquivo.csv.cabecalho.length} colunas</Chip>
                  <Chip>{arquivo.csv.codificacao}</Chip>
                  <Chip>Delimitador "{arquivo.csv.delimitador === "\t" ? "tab" : arquivo.csv.delimitador}"</Chip>
                  <Chip tom="azul">Perfil: {nomePerfilSalvo ? `salvo "${nomePerfilSalvo}"` : NOME_PERFIL[perfil]}</Chip>
                  {arquivo.csv.codificacao === "Windows-1252" ? <Chip tom="aviso">Não era UTF-8: confira os acentos na prévia</Chip> : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {arquivo ? (
            <Card>
              <CardHeader>
                <CardTitle>2. Colunas e padrões</CardTitle>
                <CardDescription>
                  {perfil === "manual"
                    ? "Cabeçalho não reconhecido: confira para onde vai cada coluna (já sugerimos). Salve o mapeamento para a próxima vez."
                    : "Perfil reconhecido pelo cabeçalho. Valores da plataforma são traduzidos pelo mapeamento de Listas e regras."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <CampoForm id="imp-hub" rotulo="Hub (quando a linha não tiver)">
                    <Input id="imp-hub" list="imp-hubs" value={hub} onChange={(e) => setHub(e.target.value)} />
                  </CampoForm>
                  <datalist id="imp-hubs">
                    {valoresDe(listas, "hub").map((h) => (
                      <option key={h} value={h} />
                    ))}
                  </datalist>
                  <CampoForm id="imp-fonte" rotulo="Fonte (quando a linha não tiver)">
                    <NativeSelect id="imp-fonte" value={fonte} onChange={(e) => setFonte(e.target.value)}>
                      <option value="">—</option>
                      {valoresDe(listas, "fonte").map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </NativeSelect>
                  </CampoForm>
                </div>
                {perfil === "manual" ? (
                  <>
                    <div className="overflow-auto rounded-field border border-border">
                      <table className="w-full text-sm">
                        <thead className="bg-surface-2 text-left text-xs text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2">Coluna do CSV</th>
                            <th className="px-3 py-2">Exemplo</th>
                            <th className="px-3 py-2">Vai para</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {arquivo.csv.cabecalho.map((c, i) => (
                            <tr key={i}>
                              <td className="px-3 py-1.5 font-semibold">{c || `(coluna ${i + 1})`}</td>
                              <td className="max-w-[280px] truncate px-3 py-1.5 text-muted-foreground">{arquivo.csv.linhas[0]?.[i] ?? ""}</td>
                              <td className="px-3 py-1.5">
                                <NativeSelect
                                  aria-label={`Destino de ${c}`}
                                  className="h-9 w-64"
                                  value={destinos[i] ?? ""}
                                  onChange={(e) => setDestinos((d) => d.map((x, j) => (j === i ? e.target.value : x)))}
                                >
                                  <option value="">Ignorar</option>
                                  {DESTINOS.map((g) => (
                                    <optgroup key={g.grupo} label={g.grupo}>
                                      {g.itens.map((o) => (
                                        <option key={o.v} value={o.v}>
                                          {o.r}
                                        </option>
                                      ))}
                                    </optgroup>
                                  ))}
                                </NativeSelect>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <CampoForm id="imp-perfil" rotulo="Salvar este mapeamento como (nome da fonte, opcional)">
                      <Input id="imp-perfil" className="max-w-sm" placeholder="Ex.: Scraper FINEP" value={salvarPerfil} onChange={(e) => setSalvarPerfil(e.target.value)} />
                    </CampoForm>
                  </>
                ) : null}
                <Button onClick={() => void preVisualizar()} disabled={processando || !destinos.some(Boolean)}>
                  {processando ? <Loader2 className="animate-spin" /> : <FileUp />} Pré-visualizar e validar
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {previa ? (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
                <div>
                  <CardTitle>3. Pré-visualização (nada gravado ainda)</CardTitle>
                  <CardDescription>
                    {conta("importar")} para importar · {conta("duplicado")} para Duplicados · {conta("rejeitar")} rejeitadas. Corrija linhas aqui
                    mesmo pelo lápis.
                  </CardDescription>
                </div>
                <Button onClick={() => void confirmar()} disabled={processando || conta("importar") + conta("duplicado") === 0}>
                  {processando ? <Loader2 className="animate-spin" /> : null} Confirmar importação
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar linhas">
                  {(
                    [
                      ["todas", `Todas (${previa.length})`],
                      ["erros", `Com erro (${previa.filter((l) => l.erros.length).length})`],
                      ["avisos", `Com aviso (${previa.filter((l) => l.avisos.length).length})`],
                      ["duplicadas", `Possíveis duplicados (${previa.filter((l) => l.dup).length})`],
                    ] as const
                  ).map(([v, r]) => (
                    <Button key={v} size="sm" variant={filtro === v ? "primary" : "secondary"} aria-pressed={filtro === v} onClick={() => setFiltro(v)}>
                      {r}
                    </Button>
                  ))}
                </div>
                <div className="max-h-[60vh] overflow-auto rounded-field border border-border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-surface-2 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Linha</th>
                        <th className="px-3 py-2">Título / site</th>
                        <th className="px-3 py-2">Validação</th>
                        <th className="px-3 py-2">O que fazer</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {visiveis.map((l) => (
                        <tr key={l.n} className={cn("align-top", l.acao === "rejeitar" && "bg-danger/5")}>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">{l.n}</td>
                          <td className="max-w-[360px] px-3 py-2">
                            <p className="truncate font-semibold">{l.edital.titulo || "(sem título)"}</p>
                            <p className="truncate text-xs text-muted-foreground">{l.edital.site || "(sem site)"}</p>
                          </td>
                          <td className="max-w-[420px] space-y-1 px-3 py-2 text-xs">
                            {l.erros.map((m) => (
                              <p key={m} className="flex items-start gap-1 text-ink-danger">
                                <CircleAlert className="mt-px size-3.5 shrink-0" /> {m}
                              </p>
                            ))}
                            {l.avisos.map((m) => (
                              <p key={m} className="flex items-start gap-1 text-ink-warning">
                                <TriangleAlert className="mt-px size-3.5 shrink-0" /> {m}
                              </p>
                            ))}
                            {l.dup ? (
                              <div className="space-y-1">
                                <ChipPontuacao pontos={l.dup.pontos} alto={l.dup.nivel === "alto"} />
                                <p className="flex items-start gap-1 text-ink-info">
                                  <CopyCheck className="mt-px size-3.5 shrink-0" />
                                  <span>
                                    {l.dup.origem === "arquivo" ? `parece a linha ${l.dup.linhaArquivo} deste arquivo` : "parece"}: "{l.dup.original_titulo}"{" "}
                                    <button type="button" className="font-semibold text-primary underline" onClick={() => setComparando(l)}>
                                      Comparar
                                    </button>
                                  </span>
                                </p>
                              </div>
                            ) : null}
                            {!l.erros.length && !l.avisos.length && !l.dup ? <span className="text-ink-success">ok</span> : null}
                          </td>
                          <td className="px-3 py-2">
                            <NativeSelect
                              aria-label={`Ação da linha ${l.n}`}
                              className="h-9 w-48"
                              value={l.acao}
                              onChange={(e) => setPrevia((p) => p!.map((x) => (x.n === l.n ? { ...x, acao: e.target.value as Acao } : x)))}
                            >
                              <option value="importar" disabled={l.erros.length > 0 || (l.dup?.nivel === "alto" && nivel < 3)}>
                                {l.dup ? "Importar (não é o mesmo)" : "Importar"}
                              </option>
                              <option value="duplicado" disabled={l.erros.length > 0}>
                                Enviar para Duplicados
                              </option>
                              <option value="rejeitar">Rejeitar</option>
                            </NativeSelect>
                          </td>
                          <td className="px-1 py-2">
                            <button
                              type="button"
                              aria-label={`Corrigir linha ${l.n}`}
                              className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-primary"
                              onClick={() => setCorrigindo(l)}
                            >
                              <Pencil className="size-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {visiveis.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nenhuma linha neste filtro.</p> : null}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      <Lotes nivel={nivel} />

      {comparando?.dup?.origem === "base" ? (
        <CompararComCadastrado novo={comparando.edital} id={comparando.dup.original_id} rotuloA={`Linha ${comparando.n}`} onFechar={() => setComparando(null)} />
      ) : comparando?.dup?.origem === "arquivo" ? (
        <DialogoComparar
          a={comparando.edital}
          b={previa?.find((x) => x.n === (comparando.dup as { linhaArquivo: number }).linhaArquivo)?.edital ?? {}}
          rotuloA={`Linha ${comparando.n}`}
          rotuloB={`Linha ${comparando.dup.linhaArquivo}`}
          onFechar={() => setComparando(null)}
        />
      ) : null}

      {corrigindo ? (
        <FormEdital
          nivel={nivel}
          rascunho={corrigindo.edital}
          titulo={`Corrigir linha ${corrigindo.n}`}
          onLocal={(e) => {
            const r = avaliar(e, []);
            setPrevia((p) =>
              p!.map((x) =>
                x.n === corrigindo.n
                  ? {
                      ...x,
                      ...r,
                      acao: r.erros.length ? "rejeitar" : x.acao === "rejeitar" ? (x.dup ? "duplicado" : "importar") : x.acao,
                    }
                  : x,
              ),
            );
          }}
          onFechar={() => setCorrigindo(null)}
        />
      ) : null}
    </>
  );
}

function baixarRejeitadas(nome: string, cabecalho: string[], rej: { linha: number; motivo: string; valores: string[] }[]) {
  const csv = gerarCsv([["linha", "motivo", ...cabecalho], ...rej.map((r) => [String(r.linha), r.motivo, ...r.valores])]);
  baixarArquivo(csv, `rejeitadas-${nome.replace(/\.csv$/i, "")}.csv`);
}

function Relatorio({
  r,
  cabecalho,
  onNovo,
}: {
  r: { lote: string; importadas: number; duplicadas: number; rejeitadas: LinhaPrevia[] };
  cabecalho: string[];
  onNovo: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Importação concluída</CardTitle>
        <CardDescription>O lote fica no histórico abaixo e pode ser desfeito por líder e acima.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Numero rotulo="Importadas" valor={r.importadas} />
          <Numero rotulo="Enviadas para Duplicados" valor={r.duplicadas} />
          <Numero rotulo="Rejeitadas" valor={r.rejeitadas.length} />
        </div>
        <div className="flex flex-wrap gap-2">
          {r.rejeitadas.length ? (
            <Button
              variant="secondary"
              onClick={() =>
                baixarRejeitadas(
                  "importacao",
                  cabecalho,
                  r.rejeitadas.map((l) => ({ linha: l.n, motivo: l.erros.join("; ") || "rejeitada na pré-visualização", valores: l.brutos })),
                )
              }
            >
              <Download /> Baixar rejeitadas (CSV)
            </Button>
          ) : null}
          {r.duplicadas ? (
            <Button variant="secondary" asChild>
              <Link to="/planilha-mae?aba=duplicados">
                <CopyCheck /> Tratar duplicados
              </Link>
            </Button>
          ) : null}
          <Button onClick={onNovo}>
            <FileUp /> Importar outro arquivo
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

const Numero = ({ rotulo, valor }: { rotulo: string; valor: number }) => (
  <div className="rounded-field bg-surface-2 p-4">
    <p className="text-sm text-muted-foreground">{rotulo}</p>
    <p className="font-display text-3xl font-bold tabular-nums">{valor}</p>
  </div>
);

function Lotes({ nivel }: { nivel: number }) {
  const qc = useQueryClient();
  const { data: lotes = [] } = useLotes();
  const pessoas = usePessoas();
  const nome = (id: string | null) => pessoas.data?.find((p) => p.id === id)?.nome ?? "—";
  const [mostrarDesfeitos, setMostrarDesfeitos] = useState(false);
  const visiveis = useMemo(() => lotes.filter((l) => mostrarDesfeitos || !l.desfeito_em), [lotes, mostrarDesfeitos]);

  async function desfazer(l: LoteImportacao) {
    if (!confirm(`Desfazer o lote "${l.arquivo_nome}"? Os ${l.importadas} editais importados (e edições feitas neles depois) serão apagados.`)) return;
    const { data, error } = await supabase.rpc("desfazer_importacao", { p_lote: l.id });
    if (error) return toast.error(mensagemErro(error));
    toast.success(`Lote desfeito: ${data as number} editais removidos.`);
    await Promise.all([qc.invalidateQueries({ queryKey: chavesCsv.lotes }), qc.invalidateQueries({ queryKey: chavesPlanilha.editais }), qc.invalidateQueries({ queryKey: chavesCsv.duplicados })]);
  }

  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Lotes importados</CardTitle>
          <CardDescription>Últimos 20. Desfazer apaga os editais do lote e os candidatos a duplicado ainda pendentes.</CardDescription>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={mostrarDesfeitos} onCheckedChange={(v) => setMostrarDesfeitos(v === true)} /> Mostrar desfeitos
        </label>
      </CardHeader>
      <CardContent>
        {visiveis.length === 0 ? (
          <Vazio titulo="Nenhum lote importado ainda." />
        ) : (
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Quando</th>
                  <th className="py-2 pr-3">Arquivo</th>
                  <th className="py-2 pr-3">Perfil</th>
                  <th className="py-2 pr-3 text-right">Import.</th>
                  <th className="py-2 pr-3 text-right">Dupl.</th>
                  <th className="py-2 pr-3 text-right">Rejeit.</th>
                  <th className="py-2 pr-3">Quem</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visiveis.map((l) => (
                  <tr key={l.id} className={l.desfeito_em ? "opacity-60" : undefined}>
                    <td className="py-2 pr-3 whitespace-nowrap">{formatarDataHora(l.created_at)}</td>
                    <td className="max-w-[220px] truncate py-2 pr-3">{l.arquivo_nome}</td>
                    <td className="py-2 pr-3">{l.perfil}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{l.importadas}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{l.duplicadas}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{l.rejeitadas}</td>
                    <td className="py-2 pr-3">{nome(l.criado_por)}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {l.rejeitadas ? (
                        <Button size="sm" variant="ghost" onClick={() => baixarRejeitadas(l.arquivo_nome, [], l.rejeicoes)}>
                          <Download /> Rejeitadas
                        </Button>
                      ) : null}
                      {l.desfeito_em ? (
                        <Chip>desfeito</Chip>
                      ) : nivel >= 3 ? (
                        <Button size="sm" variant="ghost" className="text-ink-danger" onClick={() => void desfazer(l)}>
                          <RotateCcw /> Desfazer
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
