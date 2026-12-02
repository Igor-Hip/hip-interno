import { lazy } from "react";
import { Sheet } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "planilha-mae",
  label: "Planilha Mãe",
  icone: Sheet,
  grupo: "ferramentas",
  ordem: 20,
  rota: "/planilha-mae",
  pagina: lazy(() => import("./Pagina")),
  // A ferramenta mora no espaço da equipe Dados: herda o nível de lá.
  visivel: { nivelMinimo: { equipe: "dados", nivel: 1 } },
};
export default manifest;
