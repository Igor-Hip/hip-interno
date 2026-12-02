import { lazy } from "react";
import { Users } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";
import { NIVEL } from "@/lib/dominio";

const manifest: ModuleManifest = {
  id: "equipes",
  label: "Equipes",
  icone: Users,
  grupo: "equipes",
  ordem: 10,
  rota: "/equipes",
  pagina: lazy(() => import("./Pagina")),
  // Uma entrada por equipe. Sem acesso = a aba nem aparece.
  itensDinamicos: (ctx) =>
    ctx.equipes
      .filter((e) => (ctx.niveis[e.id] ?? 0) >= NIVEL.LEITOR)
      .map((e) => ({ id: `equipe-${e.slug}`, label: e.nome, rota: `/equipes/${e.slug}`, cor: e.cor })),
};
export default manifest;
