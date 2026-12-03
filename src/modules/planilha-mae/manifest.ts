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
  // Herda o maior nível da pessoa nos espaços onde a ferramenta está montada.
  visivel: { ferramenta: { id: "planilha-mae", nivel: 1 } },
};
export default manifest;
