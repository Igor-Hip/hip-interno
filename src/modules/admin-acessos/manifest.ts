import { lazy } from "react";
import { KeyRound } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "admin-acessos",
  label: "Acessos",
  icone: KeyRound,
  grupo: "administracao",
  ordem: 10,
  rota: "/admin/acessos",
  pagina: lazy(() => import("./Pagina")),
  // Direção, PM, admin e coordenadores (estes, só nas equipes que coordenam).
  visivel: { podeConceder: true },
};
export default manifest;
