import { describe, expect, it } from "vitest";
import { avaliarRegras, chaveUrl, faixaPrazo, interpretarValor, limparUrl, type Regra } from "@/modules/planilha-mae/regras";

describe("parser de valor", () => {
  it("reconhece moedas, separadores, faixas e textos sem número", () => {
    expect(interpretarValor("U$4.690,96")).toMatchObject({ maximo: 4690.96, moeda: "USD", minimo: null });
    expect(interpretarValor("US 180.000")).toMatchObject({ maximo: 180000, moeda: "USD" });
    expect(interpretarValor("Até £200.000")).toMatchObject({ maximo: 200000, moeda: "GBP", obs: "até" });
    expect(interpretarValor("US$ 180,000.00")).toMatchObject({ maximo: 180000 });
    expect(interpretarValor("de R$ 10 mil a R$ 1,5 milhão")).toMatchObject({ minimo: 10000, maximo: 1_500_000, moeda: "BRL" });
    expect(interpretarValor("€ 50.000")).toMatchObject({ maximo: 50000, moeda: "EUR" });
    expect(interpretarValor("Variante por projeto")).toEqual({ minimo: null, maximo: null, moeda: null, obs: "Variante por projeto" });
    expect(interpretarValor("")).toEqual({ minimo: null, maximo: null, moeda: null, obs: null });
  });
});

describe("urls", () => {
  it("tira utm_* ao gravar e normaliza a chave de duplicado", () => {
    expect(limparUrl(" https://www.x.org/edital?utm_source=a&id=3 ")).toBe("https://www.x.org/edital?id=3");
    expect(chaveUrl("http://www.X.org/edital/?utm_medium=b")).toBe("x.org/edital");
    expect(chaveUrl("https://x.org/edital")).toBe("x.org/edital");
  });
});

describe("prazo", () => {
  it("cores da planilha; hoje ainda está aberto", () => {
    const hoje = "2026-12-03";
    expect(faixaPrazo("2026-12-02", false, hoje)).toBe("vencido");
    expect(faixaPrazo("2026-12-03", false, hoje)).toBe("urgente");
    expect(faixaPrazo("2026-12-10", false, hoje)).toBe("proximo");
    expect(faixaPrazo("2027-01-02", false, hoje)).toBe("proximo");
    expect(faixaPrazo("2027-01-03", false, hoje)).toBe("longe");
    expect(faixaPrazo(null, true, hoje)).toBe("continuo");
    expect(faixaPrazo(null, false, hoje)).toBeNull();
  });
});

describe("regras de preenchimento", () => {
  const r = (p: Partial<Regra>): Regra => ({
    id: Math.random().toString(),
    descricao: "",
    campo: "",
    acao: "obrigatorio",
    valor: null,
    quando_campo: null,
    quando_valor: null,
    severidade: "erro",
    ativo: true,
    ordem: 0,
    ...p,
  });
  const regras = [
    r({ campo: "site", descricao: "Site obrigatório", ordem: 1 }),
    r({ campo: "estados", acao: "padrao", valor: "-", quando_campo: "nacional_inter", quando_valor: "Internacional", ordem: 2 }),
    r({ campo: "estados", acao: "exigir_valor", valor: "-", quando_campo: "nacional_inter", quando_valor: "Internacional", descricao: "Internacional não leva UF", ordem: 3 }),
    r({ campo: "estados", acao: "evitar_valor", valor: "-", quando_campo: "nacional_inter", quando_valor: "Nacional", severidade: "aviso", descricao: "Confira a UF", ordem: 4 }),
    r({ campo: "deadline", severidade: "aviso", descricao: "Sem prazo", ordem: 5 }),
  ];

  it("aplica padrão, erro e aviso conforme a condição", () => {
    const a = avaliarRegras({ site: "x", nacional_inter: "Internacional", estados: [] as string[], deadline: null, prazo_continuo: true }, regras);
    expect(a.valores.estados).toEqual(["-"]);
    expect(a.problemas).toEqual([]);

    const b = avaliarRegras({ site: "", nacional_inter: "Internacional", estados: ["SP"], deadline: null, prazo_continuo: false }, regras);
    expect(b.problemas.map((p) => p.mensagem)).toEqual(["Site obrigatório", "Internacional não leva UF", "Sem prazo"]);

    const c = avaliarRegras({ site: "x", nacional_inter: "Nacional", estados: ["-"], deadline: "2026-12-31", prazo_continuo: false }, regras);
    expect(c.problemas).toEqual([{ campo: "estados", mensagem: "Confira a UF", severidade: "aviso" }]);
  });
});

describe("mesclar duplicado", () => {
  it("original manda; candidato preenche vazios e soma listas", async () => {
    const { mesclarEditais } = await import("@/modules/planilha-mae/regras");
    const m = mesclarEditais(
      { titulo: "A", contato: null, categorias: ["Cultura"], deadline: null, prazo_continuo: true, situacao: "aberto" },
      { titulo: "B", contato: "x@y.org", categorias: ["Cultura", "Esportes"], deadline: "2027-01-01", situacao: "vencido" },
    );
    expect(m).toEqual({ contato: "x@y.org", categorias: ["Cultura", "Esportes"] });
  });
});
