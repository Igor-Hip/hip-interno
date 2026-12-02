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
  visivel: { cargos: ["admin", "diretor", "pm", "coordenador"] },
};
export default manifest;
