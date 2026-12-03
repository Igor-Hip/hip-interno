import { lazy } from "react";
import { BarChart3, CheckCheck, Handshake, KanbanSquare, LayoutGrid } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";
import { CARGOS_LIDERANCA } from "@/lib/dominio";

const manifest: ModuleManifest = {
  id: "kanban",
  label: "Kanban",
  icone: KanbanSquare,
  grupo: "ferramentas",
  ordem: 10,
  rota: "/kanban",
  pagina: lazy(() => import("./Pagina")),
  // Quem não tem acesso a nenhuma equipe não vê o Kanban.
  visivel: { nivelMinimo: { equipe: "*", nivel: 1 } },
  subitens: [
    { id: "kanban-quadro", label: "Quadro", rota: "/kanban/quadro", icone: LayoutGrid },
    { id: "kanban-colaboracoes", label: "Colaborações", rota: "/kanban/colaboracoes", icone: Handshake },
    { id: "kanban-aprovacoes", label: "Aprovações", rota: "/kanban/aprovacoes", icone: CheckCheck },
    // Analytics: direção e PM (todas as equipes) e coordenação (só as suas). Admin não vê.
    { id: "kanban-analytics", label: "Analytics", rota: "/kanban/analytics", icone: BarChart3, visivel: { cargos: CARGOS_LIDERANCA } },
  ],
};
export default manifest;
