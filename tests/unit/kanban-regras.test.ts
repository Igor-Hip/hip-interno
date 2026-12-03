import { describe, expect, it } from "vitest";
import {
  caminhoAnexo,
  colunaNoConvidado,
  colunaVizinha,
  diasEntre,
  estadoPrazo,
  hojeSP,
  lerEtiquetas,
  posicaoNoFim,
} from "@/modules/kanban/regras";

describe("hojeSP", () => {
  it("usa o fuso de São Paulo (01h UTC ainda é ontem em SP)", () => {
    expect(hojeSP(new Date("2026-12-03T01:30:00Z"))).toBe("2026-12-02");
    expect(hojeSP(new Date("2026-12-03T15:00:00Z"))).toBe("2026-12-03");
  });
});

describe("estadoPrazo", () => {
  const hoje = "2026-12-03";
  it("faixas de cor da Planilha Mãe", () => {
    expect(estadoPrazo("2026-12-01", hoje)).toMatchObject({ faixa: "vencido", tom: "perigo", texto: "Vencida há 2 dias" });
    expect(estadoPrazo("2026-12-02", hoje).texto).toBe("Venceu ontem");
    expect(estadoPrazo("2026-12-03", hoje)).toMatchObject({ faixa: "curto", tom: "aviso", texto: "Vence hoje" });
    expect(estadoPrazo("2026-12-09", hoje)).toMatchObject({ faixa: "curto", dias: 6 });
    expect(estadoPrazo("2026-12-10", hoje)).toMatchObject({ faixa: "medio", tom: "atencao", dias: 7 });
    expect(estadoPrazo("2027-01-02", hoje)).toMatchObject({ faixa: "medio", dias: 30 });
    expect(estadoPrazo("2027-01-03", hoje)).toMatchObject({ faixa: "longo", tom: "sucesso" });
  });
  it("tarefa concluída não fica vermelha", () => {
    expect(estadoPrazo("2026-11-01", hoje, true)).toMatchObject({ faixa: "concluida", tom: "neutro" });
  });
  it("conta dias corretamente na virada de ano", () => {
    expect(diasEntre("2026-12-31", "2027-01-01")).toBe(1);
  });
});

describe("colunas", () => {
  const dona = [
    { id: "a", nome: "A fazer", posicao: 0, concluida: false },
    { id: "b", nome: "Em andamento", posicao: 1, concluida: false },
    { id: "c", nome: "Feito", posicao: 2, concluida: true },
  ];
  const convidado = [
    { id: "x", nome: "Backlog", posicao: 0, concluida: false },
    { id: "y", nome: "em ANDAMENTO", posicao: 1, concluida: false },
    { id: "z", nome: "Concluído", posicao: 3, concluida: true },
  ];
  it("tarefa colaborativa: concluída → concluída; mesmo nome; senão a primeira", () => {
    expect(colunaNoConvidado(dona[2], convidado)).toBe("z");
    expect(colunaNoConvidado(dona[1], convidado)).toBe("y");
    expect(colunaNoConvidado(dona[0], convidado)).toBe("x");
    expect(colunaNoConvidado(undefined, convidado)).toBe("x");
  });
  it("vizinha para atalho de teclado", () => {
    expect(colunaVizinha(dona, "b", 1)).toBe("c");
    expect(colunaVizinha(dona, "b", -1)).toBe("a");
    expect(colunaVizinha(dona, "a", -1)).toBeUndefined();
    expect(colunaVizinha(dona, "c", 1)).toBeUndefined();
  });
  it("posição no fim", () => {
    expect(posicaoNoFim([])).toBe(1);
    expect(posicaoNoFim([1, 4.5, 2])).toBe(5.5);
  });
});

describe("etiquetas e anexos", () => {
  it("limpa, tira # e repetidas", () => {
    expect(lerEtiquetas("campanha, Site ,  , #lançamento, site")).toEqual(["campanha", "Site", "lançamento"]);
  });
  it("caminho do anexo começa pelo id da tarefa e não tem caracteres estranhos", () => {
    expect(caminhoAnexo("t1", "Relatório final (v2).pdf", 42)).toBe("t1/42-Relatorio_final_v2_.pdf");
  });
});
