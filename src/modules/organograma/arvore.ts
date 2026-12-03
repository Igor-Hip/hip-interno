/**
 * Quem fica abaixo de quem no organograma: o líder direto; sem líder direto, o coordenador.
 * Ex.: Caio (líder do Marketing, coordenado por Igor) fica abaixo de Igor; Giovana (líder direto Caio) abaixo de Caio.
 */
export function superioresDoOrganograma(hierarquia: { pessoa_id: string; tipo: string; superior_id: string }[]) {
  const lider = new Map<string, string>();
  const coord = new Map<string, string>();
  for (const h of hierarquia) (h.tipo === "lider_direto" ? lider : coord).set(h.pessoa_id, h.superior_id);
  const superior = new Map(coord);
  for (const [p, s] of lider) superior.set(p, s);
  return superior;
}
