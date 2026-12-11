import { describe, expect, it, vi } from "vitest";
import { Activity, KeyRound, Sheet, Users } from "lucide-react";
import type { ComponentType, LazyExoticComponent } from "react";
import { montarMenu, podeVer } from "@/core/modules/visibilidade";
import type { ContextoAcesso, ModuleManifest } from "@/core/modules/types";
import type { Equipe } from "@/lib/dominio";

const pagina = vi.fn() as unknown as LazyExoticComponent<ComponentType>;

const equipes: Equipe[] = [
  { id: "e-tech", slug: "tech", nome: "Tech", descricao: null, cor: "#000", lider_id: null, ativa: true, ordem: 1 },
  { id: "e-dados", slug: "dados", nome: "Dados", descricao: null, cor: "#111", lider_id: null, ativa: true, ordem: 2 },
];

const ctx = (parcial: Partial<ContextoAcesso>): ContextoAcesso => ({
  pessoaId: "p",
  cargo: "membro",
  adminSistema: false,
  equipes,
  niveis: { "e-tech": 0, "e-dados": 0 },
  coordena: [],
  ferramentas: {},
  ...parcial,
});

const modulos: ModuleManifest[] = [
  {
    id: "equipes",
    label: "Equipes",
    icone: Users,
    grupo: "equipes",
    ordem: 1,
    rota: "/equipes",
    pagina,
    itensDinamicos: (c) =>
      c.equipes.filter((e) => (c.niveis[e.id] ?? 0) >= 1).map((e) => ({ id: e.slug, label: e.nome, rota: `/equipes/${e.slug}` })),
  },
  { id: "planilha", label: "Planilha Mãe", icone: Sheet, grupo: "ferramentas", ordem: 1, rota: "/planilha", pagina, visivel: { nivelMinimo: { equipe: "dados", nivel: 1 } } },
  { id: "acomp", label: "Acompanhamento", icone: Activity, grupo: "acompanhamento", ordem: 1, rota: "/acomp", pagina, visivel: { cargos: ["diretor", "pm", "coordenador"] } },
  { id: "acessos", label: "Acessos", icone: KeyRound, grupo: "administracao", ordem: 1, rota: "/acessos", pagina, visivel: { podeConceder: true } },
];

const rotulos = (c: ContextoAcesso) => montarMenu(modulos, c).flatMap((g) => g.itens.map((i) => i.label));

describe("visibilidade do menu", () => {
  it("sem acesso a uma equipe, a aba dela nem aparece", () => {
    expect(rotulos(ctx({ niveis: { "e-tech": 2, "e-dados": 0 } }))).toEqual(["Tech"]);
  });

  it("leitor em Dados vê a aba Dados e a Planilha Mãe", () => {
    expect(rotulos(ctx({ niveis: { "e-tech": 0, "e-dados": 1 } }))).toEqual(["Planilha Mãe", "Dados"]);
  });

  it("Acompanhamento só para direção, PM e coordenação", () => {
    expect(rotulos(ctx({ cargo: "lider" }))).not.toContain("Acompanhamento");
    expect(rotulos(ctx({ cargo: "admin" }))).not.toContain("Acompanhamento");
    for (const cargo of ["diretor", "pm", "coordenador"] as const) {
      expect(rotulos(ctx({ cargo }))).toContain("Acompanhamento");
    }
  });

  it("Acessos aparece para quem pode conceder em alguma equipe", () => {
    expect(rotulos(ctx({ cargo: "lider" }))).not.toContain("Acessos");
    expect(rotulos(ctx({ cargo: "coordenador", coordena: ["e-tech"] }))).toContain("Acessos");
    expect(rotulos(ctx({ cargo: "admin" }))).toContain("Acessos");
  });

  it("grupos vazios somem e a ordem dos grupos é fixa", () => {
    const grupos = montarMenu(modulos, ctx({ cargo: "diretor", niveis: { "e-tech": 3, "e-dados": 3 } })).map((g) => g.id);
    expect(grupos).toEqual(["ferramentas", "equipes", "acompanhamento", "administracao"]);
  });

  it("regra livre combina com as demais (todas precisam passar)", () => {
    expect(podeVer({ cargos: ["pm"], regra: () => false }, ctx({ cargo: "pm" }))).toBe(false);
    expect(podeVer({ cargos: ["pm"], regra: () => true }, ctx({ cargo: "pm" }))).toBe(true);
    expect(podeVer(undefined, ctx({}))).toBe(true);
  });
});
