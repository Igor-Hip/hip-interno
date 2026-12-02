import { lazy } from "react";
import { Network } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "admin-equipes",
  label: "Equipes",
  icone: Network,
  grupo: "administracao",
  ordem: 20,
  rota: "/admin/equipes",
  pagina: lazy(() => import("./Pagina")),
  visivel: { podeConceder: true },
};
export default manifest;
