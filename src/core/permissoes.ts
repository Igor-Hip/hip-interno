// Espelho no cliente das regras do banco (public.nivel_rank, pode_gerir_pessoa).
// Serve só para a interface decidir o que mostrar; quem decide de verdade é a RLS.
import type { AcessoEquipe, Cargo, Equipe, Membro, NivelRank, Pessoa } from "@/lib/dominio";
import { CARGOS_ACESSO_TOTAL, CARGOS_RESTRITOS } from "@/lib/dominio";

export type MotivoGestao = "cargo" | "coordenacao" | "lideranca";

export interface NivelCalculado {
  nivel: NivelRank;
  /** quando o nível 3 vem do cargo/função, e não de uma linha de acesso */
  implicito?: MotivoGestao;
}

export function nivelEfetivo(
  pessoa: Pick<Pessoa, "id" | "cargo" | "situacao" | "admin_sistema">,
  equipe: Pick<Equipe, "id" | "lider_id">,
  coordenadores: Membro[],
  acessos: Pick<AcessoEquipe, "pessoa_id" | "equipe_id" | "nivel">[],
): NivelCalculado {
  if (pessoa.situacao === "desligado") return { nivel: 0 };
  if (CARGOS_ACESSO_TOTAL.includes(pessoa.cargo) || pessoa.admin_sistema) return { nivel: 3, implicito: "cargo" };
  if (coordenadores.some((c) => c.equipe_id === equipe.id && c.pessoa_id === pessoa.id))
    return { nivel: 3, implicito: "coordenacao" };
  if (pessoa.cargo !== "membro" && equipe.lider_id === pessoa.id) return { nivel: 3, implicito: "lideranca" };
  const a = acessos.find((x) => x.pessoa_id === pessoa.id && x.equipe_id === equipe.id);
  return { nivel: a?.nivel === "operador" ? 2 : a?.nivel === "leitor" ? 1 : 0 };
}

export function podeGerirPessoa(
  eu: { cargo: Cargo; coordena: string[]; adminSistema?: boolean },
  pessoaId: string,
  membros: Membro[],
): boolean {
  if (CARGOS_ACESSO_TOTAL.includes(eu.cargo) || eu.adminSistema) return true;
  if (eu.coordena.length === 0) return false;
  const equipesDaPessoa = membros.filter((m) => m.pessoa_id === pessoaId).map((m) => m.equipe_id);
  return equipesDaPessoa.length === 0 || equipesDaPessoa.some((id) => eu.coordena.includes(id));
}

/** Cargos que a pessoa logada pode atribuir. */
export function cargosAtribuiveis(meuCargo: Cargo, adminSistema = false): Cargo[] {
  const todos: Cargo[] = ["diretor", "pm", "coordenador", "lider", "membro", "admin"];
  return CARGOS_ACESSO_TOTAL.includes(meuCargo) || adminSistema ? todos : todos.filter((c) => !CARGOS_RESTRITOS.includes(c));
}
