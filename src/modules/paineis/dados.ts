import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export interface Painel {
  id: string;
  equipe_id: string;
  titulo: string;
  url: string;
  ordem: number;
}

export const chavePaineis = (equipeId: string) => ["paineis_looker", equipeId] as const;

export const usePaineis = (equipeId: string) =>
  useQuery({
    queryKey: chavePaineis(equipeId),
    queryFn: async () => {
      const { data, error } = await supabase.from("paineis_looker").select("*").eq("equipe_id", equipeId).order("ordem").order("created_at");
      if (error) throw error;
      return (data ?? []) as Painel[];
    },
  });

/**
 * Aceita o link normal do relatório ou o de incorporação e devolve o de incorporação.
 * Ex.: https://lookerstudio.google.com/reporting/ID/page/P → https://lookerstudio.google.com/embed/reporting/ID/page/P
 * Também aceita o código <iframe> copiado do Looker ("Incorporar relatório").
 */
export function urlDeIncorporacao(entrada: string): string | null {
  let s = entrada.trim();
  const src = s.match(/src="([^"]+)"/i);
  if (src) s = src[1]!;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.hostname === "datastudio.google.com") u.hostname = "lookerstudio.google.com";
  if (u.hostname !== "lookerstudio.google.com") return null;
  u.protocol = "https:";
  u.pathname = u.pathname.replace(/^\/u\/\d+/, "");
  if (!u.pathname.startsWith("/embed/")) {
    if (!u.pathname.startsWith("/reporting/")) return null;
    u.pathname = `/embed${u.pathname}`;
  }
  u.hash = "";
  return u.toString();
}

/** Link para abrir o relatório fora do sistema (sem /embed). */
export const urlNormal = (url: string) => url.replace("lookerstudio.google.com/embed/", "lookerstudio.google.com/");
