import { describe, expect, it } from "vitest";
import { superioresDoOrganograma } from "@/modules/organograma/arvore";

describe("organograma", () => {
  it("usa o líder direto e, sem ele, o coordenador", () => {
    const s = superioresDoOrganograma([
      { pessoa_id: "igor", tipo: "lider_direto", superior_id: "cristian" },
      { pessoa_id: "caio", tipo: "coordenador", superior_id: "igor" },
      { pessoa_id: "giovana", tipo: "lider_direto", superior_id: "caio" },
      { pessoa_id: "giovana", tipo: "coordenador", superior_id: "igor" },
    ]);
    expect(s.get("caio")).toBe("igor");
    expect(s.get("giovana")).toBe("caio");
    expect(s.get("igor")).toBe("cristian");
  });
});
