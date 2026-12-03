import { lazy } from "react";
import { Network } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "organograma",
  label: "Organograma",
  icone: Network,
  grupo: "geral",
  ordem: 15,
  rota: "/organograma",
  pagina: lazy(() => import("./Pagina")),
};
export default manifest;
