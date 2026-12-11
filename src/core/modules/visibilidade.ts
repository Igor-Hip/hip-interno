import type { NivelRank } from "@/lib/dominio";
import { CARGOS_ACESSO_TOTAL } from "@/lib/dominio";
import { GRUPOS, type ContextoAcesso, type GrupoMenu, type ItemMenu, type ModuleManifest, type Visibilidade } from "./types";

export function acessoTotal(ctx: ContextoAcesso): boolean {
  return CARGOS_ACESSO_TOTAL.includes(ctx.cargo) || ctx.adminSistema;
}

export function podeConcederEm(ctx: ContextoAcesso, equipeId: string): boolean {
  return acessoTotal(ctx) || ctx.coordena.includes(equipeId);
}

export function podeConcederAlgum(ctx: ContextoAcesso): boolean {
  return acessoTotal(ctx) || ctx.coordena.length > 0;
}

export function nivelNaEquipe(ctx: ContextoAcesso, slugOuId: string): NivelRank {
  const equipe = ctx.equipes.find((e) => e.slug === slugOuId || e.id === slugOuId);
  return equipe ? (ctx.niveis[equipe.id] ?? 0) : 0;
}

export function podeVer(v: Visibilidade | undefined, ctx: ContextoAcesso): boolean {
  if (!v) return true;
  if (v.cargos && !v.cargos.includes(ctx.cargo)) return false;
  if (v.podeConceder && !podeConcederAlgum(ctx)) return false;
  if (v.nivelMinimo) {
    const { equipe, nivel } = v.nivelMinimo;
    const max =
      equipe === "*"
        ? Math.max(0, ...Object.values(ctx.niveis))
        : nivelNaEquipe(ctx, equipe);
    if (max < nivel) return false;
  }
  if (v.ferramenta && (ctx.ferramentas[v.ferramenta.id] ?? 0) < v.ferramenta.nivel) return false;
  if (v.regra && !v.regra(ctx)) return false;
  return true;
}

export interface EntradaMenu extends ItemMenu {
  subitens: ItemMenu[];
}
export interface GrupoComItens {
  id: GrupoMenu;
  label: string;
  itens: EntradaMenu[];
}

/** Monta o menu lateral a partir dos manifestos e do contexto da pessoa. */
export function montarMenu(modulos: ModuleManifest[], ctx: ContextoAcesso): GrupoComItens[] {
  return GRUPOS.map((g) => {
    const itens = modulos
      .filter((m) => m.grupo === g.id && !m.oculto && podeVer(m.visivel, ctx))
      .sort((a, b) => a.ordem - b.ordem || a.label.localeCompare(b.label, "pt-BR"))
      .flatMap<EntradaMenu>((m) => {
        if (m.itensDinamicos) {
          return m.itensDinamicos(ctx)
            .filter((i) => podeVer(i.visivel, ctx))
            .map((i) => ({ ...i, icone: i.icone ?? m.icone, subitens: [] }));
        }
        return [
          {
            id: m.id,
            label: m.label,
            rota: m.rota,
            icone: m.icone,
            subitens: (m.subitens ?? []).filter((s) => podeVer(s.visivel, ctx)),
          },
        ];
      });
    return { ...g, itens };
  }).filter((g) => g.itens.length > 0);
}
