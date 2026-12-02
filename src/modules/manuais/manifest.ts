import { lazy } from "react";
import { BookOpen } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "manuais",
  label: "Manuais",
  icone: BookOpen,
  grupo: "geral",
  ordem: 20,
  rota: "/manuais",
  pagina: lazy(() => import("./Pagina")),
};
export default manifest;
