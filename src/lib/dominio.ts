export type Cargo = "admin" | "diretor" | "pm" | "coordenador" | "lider" | "membro";
export type NivelAcesso = "sem_acesso" | "leitor" | "operador";
export type SituacaoPessoa = "ativo" | "ausente" | "desligado";
export type StatusSolicitacao = "pendente" | "aprovada" | "recusada";
export type TipoHierarquia = "lider_direto" | "coordenador";

/** 0 sem acesso · 1 leitor · 2 operador · 3 gestão (líder/coordenação/direção) */
export type NivelRank = 0 | 1 | 2 | 3;
export const NIVEL = { SEM_ACESSO: 0, LEITOR: 1, OPERADOR: 2, GESTAO: 3 } as const;

export const CARGOS: Cargo[] = ["diretor", "pm", "coordenador", "lider", "membro", "admin"];
export const CARGO_LABEL: Record<Cargo, string> = {
  admin: "Admin (técnico)",
  diretor: "Diretor(a)",
  pm: "PM",
  coordenador: "Coordenador(a)",
  lider: "Líder de Equipe",
  membro: "Membro",
};
/** Cargos que só direção, PM ou admin podem atribuir. */
export const CARGOS_RESTRITOS: Cargo[] = ["admin", "diretor", "pm", "coordenador"];
export const CARGOS_ACESSO_TOTAL: Cargo[] = ["admin", "diretor", "pm"];
export const CARGOS_LIDERANCA: Cargo[] = ["diretor", "pm", "coordenador"];

export const NIVEL_LABEL: Record<NivelAcesso, string> = {
  sem_acesso: "Sem acesso",
  leitor: "Leitor",
  operador: "Operador",
};
export const SITUACAO_LABEL: Record<SituacaoPessoa, string> = {
  ativo: "Ativo",
  ausente: "Ausente",
  desligado: "Desligado",
};

export interface Pessoa {
  id: string;
  user_id: string | null;
  nome: string;
  usuario: string | null;
  cargo: Cargo;
  situacao: SituacaoPessoa;
  /** administra o sistema (acesso total), independente do cargo */
  admin_sistema?: boolean;
  foto_url: string | null;
  email_contato: string | null;
  telefone: string | null;
  data_entrada: string | null;
  funcoes: string | null;
  areas_atuacao: string[];
  cor: string | null;
}

export interface Equipe {
  id: string;
  slug: string;
  nome: string;
  descricao: string | null;
  cor: string;
  lider_id: string | null;
  ativa: boolean;
  ordem: number;
}

export interface Membro {
  equipe_id: string;
  pessoa_id: string;
}

export interface AcessoEquipe {
  pessoa_id: string;
  equipe_id: string;
  nivel: NivelAcesso;
  concedido_por: string | null;
  updated_at: string;
}

export interface Hierarquia {
  pessoa_id: string;
  tipo: TipoHierarquia;
  superior_id: string;
}

export interface Solicitacao {
  id: string;
  user_id: string;
  nome: string;
  usuario: string;
  mensagem: string | null;
  status: StatusSolicitacao;
  pessoa_id: string | null;
  decidido_por: string | null;
  decidido_em: string | null;
  motivo: string | null;
  created_at: string;
}

export interface RegistroAuditoria {
  id: number;
  ator_id: string | null;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  dados: { antes?: Record<string, unknown> | null; depois?: Record<string, unknown> | null } & Record<string, unknown>;
  created_at: string;
}
