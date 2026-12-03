import { describe, expect, it } from "vitest";
import { calcularPeriodo, inicioSemana } from "@/lib/periodos";
import { situacaoMeta, valorIndicador } from "@/modules/equipes/metas";

describe("períodos e metas", () => {
  it("semana começa na segunda (03/12/2026 é quinta)", () => {
    expect(inicioSemana("2026-12-03")).toBe("2026-11-30");
    expect(calcularPeriodo("semana", "2026-12-06")).toEqual({ de: "2026-11-30", ate: "2026-12-06" });
    expect(calcularPeriodo("trimestre", "2026-12-03")).toEqual({ de: "2026-10-01", ate: "2026-12-31" });
  });

  it("situação: ritmo proporcional ao tempo decorrido; 'no máximo' para atraso", () => {
    const mes = { de: "2026-12-01", ate: "2026-12-30" };
    expect(situacaoMeta({ indicador: "concluidas", alvo: 30 }, 10, mes, "2026-12-10")).toBe("no_ritmo");
    expect(situacaoMeta({ indicador: "concluidas", alvo: 30 }, 5, mes, "2026-12-10")).toBe("abaixo");
    expect(situacaoMeta({ indicador: "concluidas", alvo: 30 }, 5, mes, "2027-01-02")).toBe("encerrada");
    expect(situacaoMeta({ indicador: "em_atraso", alvo: 2 }, 3, mes, "2026-12-10")).toBe("estourada");
    const d = { criadas: 10, concluidas: 4, concluidas_com_prazo: 4, concluidas_no_prazo: 3, em_atraso: 1, em_aberto: 6, aprovadas: 0 };
    expect(valorIndicador("no_prazo", d)).toBe(75);
    expect(valorIndicador("taxa_conclusao", d)).toBe(40);
  });
});
