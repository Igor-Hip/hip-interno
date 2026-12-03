import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Carregando } from "@/components/ui/estados";
import { NaoEncontrado } from "@/pages/Estados";
import PaginaQuadro from "./Quadro";

const Aprovacoes = lazy(() => import("./Aprovacoes"));
const Colaboracoes = lazy(() => import("./Colaboracoes"));
// recharts só é baixado por quem abre o Analytics
const Analytics = lazy(() => import("./Analytics"));

export default function Pagina() {
  return (
    <Suspense fallback={<Carregando linhas={6} />}>
      <Routes>
        <Route index element={<Navigate to="quadro" replace />} />
        <Route path="quadro" element={<PaginaQuadro />} />
        <Route path="aprovacoes" element={<Aprovacoes />} />
        <Route path="colaboracoes" element={<Colaboracoes />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="*" element={<NaoEncontrado />} />
      </Routes>
    </Suspense>
  );
}
