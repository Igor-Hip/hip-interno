import type { ComponentType, LazyExoticComponent } from "react";
import type { LucideIcon } from "lucide-react";
import type { Cargo, Equipe, NivelRank } from "@/lib/dominio";

export type GrupoMenu = "geral" | "ferramentas" | "equipes" | "acompanhamento" | "administracao";

export const GRUPOS: { id: GrupoMenu; label: string }[] = [
  { id: "geral", label: "Geral" },
  { id: "ferramentas", label: "Ferramentas" },
  { id: "equipes", label: "Equipes" },
  { id: "acompanhamento", label: "Acompanhamento" },
  { id: "administracao", label: "Administração" },
];

/** O que o menu sabe sobre a pessoa logada. */
export interface ContextoAcesso {
  pessoaId: string;
  cargo: Cargo;
  /** admin do sistema: acesso total sem mudar o cargo */
  adminSistema: boolean;
  equipes: Equipe[];
  /** nível efetivo por equipe_id (0 a 3) */
  niveis: Record<string, NivelRank>;
  /** ids das equipes que a pessoa coordena */
  coordena: string[];
  /** nível efetivo em cada ferramenta: o maior nível nos espaços onde ela está montada */
  ferramentas: Record<string, NivelRank>;
}

/**
 * Regra de visibilidade. Todas as condições informadas precisam ser verdadeiras.
 * Sem regra = visível para qualquer usuário ativo. A RLS do banco continua
 * valendo: esconder do menu é conveniência, não segurança.
 */
export interface Visibilidade {
  /** a pessoa precisa ter um destes cargos */
  cargos?: Cargo[];
  /** nível mínimo numa equipe (slug) ou em qualquer equipe ("*") */
  nivelMinimo?: { equipe: string; nivel: NivelRank };
  /** precisa poder conceder acesso em pelo menos uma equipe */
  podeConceder?: boolean;
  /** nível mínimo numa ferramenta montável (ex.: planilha-mae) */
  ferramenta?: { id: string; nivel: NivelRank };
  /** regra livre, para casos especiais */
  regra?: (ctx: ContextoAcesso) => boolean;
}

export interface ItemMenu {
  id: string;
  label: string;
  rota: string;
  icone?: LucideIcon;
  /** ponto colorido ao lado do rótulo (ex.: cor da equipe) */
  cor?: string;
  visivel?: Visibilidade;
}

export interface ModuleManifest {
  /** identificador único, igual ao nome da pasta em src/modules */
  id: string;
  label: string;
  icone: LucideIcon;
  grupo: GrupoMenu;
  /** ordem dentro do grupo (menor primeiro) */
  ordem: number;
  /** rota base; o módulo cuida das sub-rotas (ex.: "/kanban" atende "/kanban/*") */
  rota: string;
  /** página carregada sob demanda: lazy(() => import("./Pagina")) */
  pagina: LazyExoticComponent<ComponentType>;
  visivel?: Visibilidade;
  /** subitens fixos exibidos abaixo do item (ex.: Kanban → Quadro, Aprovações) */
  subitens?: ItemMenu[];
  /** itens gerados a partir dos dados; substituem o item único no menu */
  itensDinamicos?: (ctx: ContextoAcesso) => ItemMenu[];
  /** não mostrar no menu (a rota continua existindo) */
  oculto?: boolean;
}
