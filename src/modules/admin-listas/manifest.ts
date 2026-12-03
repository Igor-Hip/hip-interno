import { lazy } from "react";
import { ListChecks } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "admin-listas",
  label: "Listas e regras",
  icone: ListChecks,
  grupo: "administracao",
  ordem: 30,
  rota: "/admin/listas",
  pagina: lazy(() => import("./Pagina")),
  // Quem tem gestão (3) na Planilha Mãe edita listas e regras.
  visivel: { ferramenta: { id: "planilha-mae", nivel: 3 } },
};
export default manifest;
