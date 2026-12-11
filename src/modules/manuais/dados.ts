import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import type { Cargo } from "@/lib/dominio";

export type SituacaoManual = "rascunho" | "publicado" | "arquivado";
export type TipoEscopo = "geral" | "equipe" | "ferramenta";

export interface Escopo {
  id: string;
  manual_id: string;
  tipo: TipoEscopo;
  equipe_id: string | null;
  ferramenta: string | null;
}

export interface Manual {
  id: string;
  titulo: string;
  resumo: string;
  tags: string[];
  situacao: SituacaoManual;
  obrigatorio: boolean;
  versao: number;
  arquivo_caminho: string;
  arquivo_nome: string;
  arquivo_tipo: string | null;
  arquivo_tamanho: number | null;
  responsavel_id: string | null;
  criado_por: string | null;
  created_at: string;
  updated_at: string;
  escopos: Escopo[];
}

export interface Versao {
  id: string;
  versao: number;
  arquivo_caminho: string;
  arquivo_nome: string;
  arquivo_tipo: string | null;
  arquivo_tamanho: number | null;
  enviado_por: string | null;
  created_at: string;
}

export interface Leitura {
  pessoa_id: string;
  manual_id: string;
  versao: number;
  confirmado_em: string;
}

export const SITUACAO_MANUAL_LABEL: Record<SituacaoManual, string> = {
  rascunho: "Rascunho",
  publicado: "Publicado",
  arquivado: "Arquivado",
};

/** Coordenação, PM, direção e admin anexam e editam manuais (decisão do Igor, 03/12). */
export const escreveManuais = (cargo: Cargo, adminSistema = false) => adminSistema || ["coordenador", "pm", "diretor", "admin"].includes(cargo);

export const chavesManuais = {
  lista: ["manuais"] as const,
  favoritos: ["manuais", "favoritos"] as const,
  leituras: ["manuais", "leituras"] as const,
  versoes: (id: string) => ["manuais", "versoes", id] as const,
};

async function lista<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T[];
}

/** Todos os manuais que a pessoa pode ver (a RLS filtra). */
export const useManuais = () =>
  useQuery({
    queryKey: chavesManuais.lista,
    queryFn: () =>
      lista<Manual>(supabase.from("manuais").select("*, escopos:manual_escopos(*)").order("titulo")),
  });

export const useFavoritos = () =>
  useQuery({
    queryKey: chavesManuais.favoritos,
    queryFn: async () =>
      new Set((await lista<{ manual_id: string }>(supabase.from("manual_favoritos").select("manual_id"))).map((f) => f.manual_id)),
  });

export const useLeituras = () =>
  useQuery({
    queryKey: chavesManuais.leituras,
    queryFn: () => lista<Leitura>(supabase.from("manual_leituras").select("*")),
  });

export const useVersoes = (manualId: string, habilitado: boolean) =>
  useQuery({
    queryKey: chavesManuais.versoes(manualId),
    enabled: habilitado,
    queryFn: () =>
      lista<Versao>(supabase.from("manual_versoes").select("*").eq("manual_id", manualId).order("versao", { ascending: false })),
  });

export async function abrirArquivo(caminho: string, baixar = false, nome?: string) {
  const { data, error } = await supabase.storage
    .from("manuais")
    .createSignedUrl(caminho, 300, baixar ? { download: nome ?? true } : undefined);
  if (error || !data) {
    toast.error("Não foi possível abrir o arquivo.");
    return;
  }
  window.open(data.signedUrl, "_blank", "noopener");
}

export function caminhoManual(manualId: string, nome: string, carimbo = Date.now()) {
  const seguro = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(-120);
  return `${manualId}/${carimbo}-${seguro}`;
}

export function tamanhoLegivel(bytes: number | null | undefined) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** Manuais que aparecem num lugar (perfil = gerais; espaço = da equipe e das ferramentas montadas). */
export function filtrarPorEscopo(manuais: Manual[], alvo: { geral?: boolean; equipe?: string; ferramentas?: string[] }) {
  return manuais.filter(
    (m) =>
      m.situacao === "publicado" &&
      m.escopos.some(
        (e) =>
          (alvo.geral && e.tipo === "geral") ||
          (alvo.equipe && e.tipo === "equipe" && e.equipe_id === alvo.equipe) ||
          (alvo.ferramentas && e.tipo === "ferramenta" && e.ferramenta && alvo.ferramentas.includes(e.ferramenta)),
      ),
  );
}

/** Grupo de manuais na página: "geral", "equipe:<id>" ou "ferramenta:<id>". Um manual pode estar em vários. */
export type ChaveGrupo = string;

export const chaveDoEscopo = (e: Pick<Escopo, "tipo" | "equipe_id" | "ferramenta">): ChaveGrupo =>
  e.tipo === "geral" ? "geral" : e.tipo === "equipe" ? `equipe:${e.equipe_id}` : `ferramenta:${e.ferramenta}`;

function escopoDaChave(chave: ChaveGrupo) {
  const [tipo, valor] = chave.split(":") as [TipoEscopo, string | undefined];
  return { tipo, equipe_id: tipo === "equipe" ? valor! : null, ferramenta: tipo === "ferramenta" ? valor! : null };
}

/** Põe ou tira o manual de um grupo. A RLS impede coordenador de mexer em equipe que não coordena. */
export async function alternarGrupo(manual: Manual, chave: ChaveGrupo) {
  const atual = manual.escopos.find((e) => chaveDoEscopo(e) === chave);
  const { error } = atual
    ? await supabase.from("manual_escopos").delete().eq("id", atual.id)
    : await supabase.from("manual_escopos").insert({ ...escopoDaChave(chave), manual_id: manual.id });
  if (error) throw error;
}

/** Arrastar de um grupo para outro: entra no destino e sai da origem. */
export async function moverGrupo(manual: Manual, de: ChaveGrupo | null, para: ChaveGrupo) {
  if (de === para) return;
  if (!manual.escopos.some((e) => chaveDoEscopo(e) === para)) await alternarGrupo(manual, para);
  const origem = de ? manual.escopos.find((e) => chaveDoEscopo(e) === de) : undefined;
  if (origem) {
    const { error } = await supabase.from("manual_escopos").delete().eq("id", origem.id);
    if (error) throw error;
  }
}
