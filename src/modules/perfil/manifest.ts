import { lazy } from "react";
import { UserRound } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "perfil",
  label: "Meu perfil",
  icone: UserRound,
  grupo: "geral",
  ordem: 10,
  // /perfil = meu perfil · /perfil/:id = perfil de outra pessoa
  rota: "/perfil",
  pagina: lazy(() => import("./Pagina")),
};
export default manifest;
