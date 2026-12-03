import { describe, expect, it } from "vitest";
import { compactarEstados, decodificar, expandirEstados, gerarCsv, lerCsv, lerData, linkDownloadDrive } from "@/modules/planilha-mae/csv";
import { converterLinha, linhaExportacao, reconhecerPerfil, validarExportacao, COLUNAS_PLATAFORMA, type Mapeamento, type PerfilExportacao } from "@/modules/planilha-mae/plataforma";
import type { Edital, ItemLista } from "@/modules/planilha-mae/dados";

const maps: Mapeamento[] = [
  { id: "1", campo: "leis_incentivo", valor_interno: "Rouanet", valor_plataforma: "Lei Rouanet", suposicao: false },
  { id: "2", campo: "proponente", valor_interno: "Ambos", valor_plataforma: "pf_pj", suposicao: false },
  { id: "3", campo: "tipo_prazo", valor_interno: "data", valor_plataforma: "date", suposicao: false },
  { id: "4", campo: "tipo_prazo", valor_interno: "continuo", valor_plataforma: "continuous", suposicao: true },
  { id: "5", campo: "status", valor_interno: "aberto", valor_plataforma: "active", suposicao: false },
];
const listas = (["Cultura", "Esportes"].map((v) => ({ lista: "categoria", valor: v })) as Partial<ItemLista>[])
  .concat(["Rouanet"].map((v) => ({ lista: "lei_incentivo", valor: v })), ["PF", "PJ", "Ambos"].map((v) => ({ lista: "pj_pf", valor: v })))
  .map((i, n) => ({ id: String(n), ordem: n, ativo: true, ...i })) as ItemLista[];

const plataforma: PerfilExportacao = {
  id: "p",
  nome: "Plataforma HipGlobal",
  colunas: COLUNAS_PLATAFORMA.map((c) => ({ cabecalho: c, origem: `plat.${c}` })),
  delimitador: ",",
  bom: true,
  formato_data: "iso",
  sistema: true,
};

const edital = (p: Partial<Edital>): Edital =>
  ({
    id: "e1", parent_id: null, categorias: [], titulo: "", tipo_incentivo: null, deadline: null, prazo_continuo: false,
    valor_incentivo: null, pj_pf: null, descricao: null, nacional_inter: null, estados: [], leis_incentivo: [], site: "",
    contato: null, hub: null, fonte: null, data_add: "2026-12-03", subiu_no_site: false, paises: [], moeda: null,
    valor_minimo: null, valor_maximo: null, valor_maximo_por_projeto: null, restricao_especifica: null, data_abertura: null,
    requisitos: null, criterios_elegibilidade: null, processo_participacao: null, pdf_urls: [], trt_categoria: null,
    trt_maior_valor: null, trt_moeda: null, trt_obs_incentivo: null, legacy_area: null, situacao: "aberto", protegido: false,
    created_by: null, created_at: "", updated_at: "", ...p,
  }) as Edital;

describe("gerador de CSV", () => {
  it("BOM, tudo entre aspas, aspas escapadas, quebra de linha preservada e LF", () => {
    const csv = gerarCsv([["a", 'diz "oi"'], ["linha1\nlinha2", 10000]]);
    expect(csv).toBe('﻿"a","diz ""oi"""\n"linha1\nlinha2","10000"\n');
    const lido = lerCsv(csv);
    expect(lido.cabecalho).toEqual(["a", 'diz "oi"']);
    expect(lido.linhas).toEqual([["linha1\nlinha2", "10000"]]);
  });

  it("lê ; e CRLF, decodifica BOM e cai para Windows-1252", () => {
    expect(lerCsv("a;b\r\n1;\"x;y\"\r\n").linhas).toEqual([["1", "x;y"]]);
    expect(decodificar(new Uint8Array([0xef, 0xbb, 0xbf, 0x61])).codificacao).toBe("UTF-8 com BOM");
    expect(decodificar(new Uint8Array([0x45, 0x64, 0x75, 0x63, 0x61, 0xe7, 0xe3, 0x6f])).texto).toBe("Educação");
  });

  it("datas em dd/mm/aaaa, ISO e número de série do Sheets", () => {
    expect(lerData("31/12/2026")).toBe("2026-12-31");
    expect(lerData("2026-09-01")).toBe("2026-09-01");
    expect(lerData("45982")).toBe("2025-11-21");
    expect(lerData("31/02/2026")).toBeNull();
  });

  it("regiões viram UFs e voltam; link do Drive vira download direto", () => {
    expect(expandirEstados(["REGIÃO SUL", "SP", "-"])).toEqual(["PR", "SC", "RS", "SP"]);
    expect(compactarEstados(["ES", "MG", "SP", "RJ"])).toEqual(["REGIÃO SUDESTE"]);
    expect(linkDownloadDrive("https://drive.google.com/file/d/1AbC_dEf-123456/view?usp=sharing")).toBe(
      "https://drive.usercontent.google.com/download?id=1AbC_dEf-123456&export=download&authuser=0",
    );
  });
});

describe("plataforma HipGlobal", () => {
  const e = edital({
    titulo: " Edital de exemplo ", descricao: "Descrição do incentivo", categorias: ["Cultura", "Esportes"], tipo_incentivo: "Bolsas",
    nacional_inter: "Nacional", estados: ["RJ", "SP"], moeda: "BRL", valor_minimo: 10000, valor_maximo: 50000,
    valor_maximo_por_projeto: 20000, leis_incentivo: ["Rouanet"], pj_pf: "Ambos", deadline: "2026-12-31",
    data_abertura: "2026-09-01", contato: "contato@example.com", site: "https://example.com/edital?utm_source=x",
    pdf_urls: ["https://example.com/edital.pdf"],
  });

  it("gera a linha do exemplo da plataforma, nas 23 colunas", () => {
    const linha = linhaExportacao(e, plataforma, maps);
    expect(linha).toHaveLength(23);
    expect(linha).toEqual([
      "Edital de exemplo", "Descrição do incentivo", "Cultura|Esportes", "Bolsas", "Brasil", "RJ|SP", "BRL", "10000", "50000",
      "20000", "Lei Rouanet", "pf_pj", "", "date", "2026-09-01", "2026-12-31", "", "", "", "contato@example.com",
      "https://example.com/edital", "https://example.com/edital.pdf", "active",
    ]);
    expect(validarExportacao(e, plataforma, maps)).toBeNull();
    expect(validarExportacao(edital({ titulo: "x", site: "sem url", valor_minimo: 5, valor_maximo: 1 }), plataforma, maps)?.grave).toBe(true);
  });

  it("importa o próprio CSV exportado de volta (ida e volta)", () => {
    const csv = gerarCsv([plataforma.colunas.map((c) => c.cabecalho), linhaExportacao(e, plataforma, maps)]);
    const lido = lerCsv(decodificar(new TextEncoder().encode(csv)).texto);
    const { perfil, destinos } = reconhecerPerfil(lido.cabecalho);
    expect(perfil).toBe("plataforma");
    const { edital: volta, avisos } = converterLinha(lido.linhas[0]!, destinos, { maps, listas, padroes: { hub: "Prosas" } });
    expect(avisos).toEqual([]);
    expect(volta).toMatchObject({
      titulo: "Edital de exemplo", categorias: ["Cultura", "Esportes"], nacional_inter: "Nacional", paises: [],
      estados: ["RJ", "SP"], leis_incentivo: ["Rouanet"], pj_pf: "Ambos", deadline: "2026-12-31", valor_maximo: 50000, hub: "Prosas",
    });
  });

  it("reconhece o cabeçalho da planilha (16 colunas) e lê prazo contínuo", () => {
    const cab = ["1", "Título", "Tipo de Incentivo", "Deadline", "Valor do incentivo", "PJ ou PF", "Descrição", "Nacional/Inter", "Estado", "Leis de Incentivo", "Site", "Contato", "Hub", "Fonte", "Data de Add", "Subiu no Site?"];
    const { perfil, destinos } = reconhecerPerfil(cab);
    expect(perfil).toBe("planilha");
    const { edital: x } = converterLinha(["cultura", "T", "", "Prazo contínuo", "", "", "", "", "", "", "x.org", "", "", "", "45982", "Sim"], destinos, { maps, listas, padroes: {} });
    expect(x).toMatchObject({ categorias: ["Cultura"], prazo_continuo: true, deadline: null, data_add: "2025-11-21", subiu_no_site: true });
  });
});
