// Ferramentas que podem ser montadas nos espaços das equipes (tabela espaco_ferramentas).
// Para registrar uma nova: acrescente aqui; depois a coordenação monta pelo espaço da equipe.
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileUp, Sheet, type LucideIcon } from "lucide-react";
import { supabase } from "@/lib/supabase";

export interface Ferramenta {
  id: string;
  label: string;
  descricao: string;
  /** rota absoluta, ou "?aba=..." para abrir uma aba dentro do próprio espaço da equipe */
  rota: string;
  icone: LucideIcon;
}

export const FERRAMENTAS: Ferramenta[] = [
  {
    id: "planilha-mae",
    label: "Planilha Mãe",
    descricao: "Base de editais com prazos, situação e filtros.",
    rota: "/planilha-mae",
    icone: Sheet,
  },
  {
    id: "importador-csv",
    label: "Importador de CSV",
    descricao: "Importa e exporta editais no formato da plataforma.",
    rota: "/planilha-mae/importar",
    icone: FileUp,
  },
  {
    id: "paineis-looker",
    label: "Painéis (Looker)",
    descricao: "Relatórios do Looker Studio abertos dentro do espaço, numa janela de navegador.",
    rota: "?aba=paineis",
    icone: BarChart3,
  },
];

export const ferramentaPorId = (id: string) => FERRAMENTAS.find((f) => f.id === id);

export interface Montagem {
  equipe_id: string;
  ferramenta: string;
  ordem: number;
}

/** Montagens visíveis para a pessoa (a RLS devolve só as das equipes em que ela tem acesso). */
export const useMontagens = () =>
  useQuery({
    queryKey: ["espaco_ferramentas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("espaco_ferramentas").select("equipe_id, ferramenta, ordem").order("ordem");
      if (error) throw error;
      return (data ?? []) as Montagem[];
    },
  });
