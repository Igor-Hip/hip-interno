import { lazy } from "react";
import { Activity } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";
import { CARGOS_LIDERANCA } from "@/lib/dominio";

const manifest: ModuleManifest = {
  id: "acompanhamento",
  label: "Acompanhamento",
  icone: Activity,
  grupo: "acompanhamento",
  ordem: 10,
  rota: "/acompanhamento",
  pagina: lazy(() => import("./Pagina")),
  visivel: { cargos: CARGOS_LIDERANCA },
};
export default manifest;
