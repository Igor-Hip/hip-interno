import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Columns3, FileSearch, Lock, Maximize2, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Erro, Esqueleto, Vazio } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { EditorCampo, ValorCampo } from "./Campos";
import {
  CAMPOS,
  chavesPlanilha,
  POR_PAGINA,
  prepararEdital,
  useEditais,
  useListas,
  useRegras,
  valoresDe,
  type Campo,
  type Edital,
  type FiltrosEditais,
} from "./dados";
import { avaliarRegras, type Regra } from "./regras";

const ORDENAVEIS = new Set<string>([
  "titulo", "tipo_incentivo", "deadline", "pj_pf", "nacional_inter", "site", "hub", "fonte", "data_add", "subiu_no_site",
  "moeda", "valor_minimo", "valor_maximo", "valor_maximo_por_projeto", "data_abertura", "trt_maior_valor",
]);
const CHAVE_COLUNAS = "hip:planilha:colunas-extras";

export function Grade({
  situacao,
  nivel,
  onAbrir,
  selecionados,
  onSelecionar,
}: {
  situacao: "aberto" | "vencido";
  nivel: number;
  onAbrir: (e: Edital) => void;
  selecionados: Set<string>;
  onSelecionar: (ids: string[], marcar: boolean) => void;
}) {
  const { data: listas } = useListas();
  const { data: regras = [] } = useRegras();
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [f, setF] = useState<Omit<FiltrosEditais, "busca" | "situacao">>({
    categoria: "",
    fonte: "",
    subiu: "",
    ordem: { campo: situacao === "aberto" ? "deadline" : "deadline", asc: situacao === "aberto" },
    pagina: 0,
  });
  const [extras, setExtras] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(CHAVE_COLUNAS) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  useEffect(() => localStorage.setItem(CHAVE_COLUNAS, JSON.stringify(extras)), [extras]);
  // Busca com pequeno atraso para não consultar a cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      setBuscaAplicada(busca);
      setF((x) => ({ ...x, pagina: 0 }));
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  const consulta = useEditais({ ...f, busca: buscaAplicada, situacao });
  const colunas = CAMPOS.filter((c) => !c.extra || extras.includes(c.chave));
  const total = consulta.data?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  const idsPagina = (consulta.data?.linhas ?? []).map((e) => e.id);
  const marcadosNaPagina = idsPagina.filter((id) => selecionados.has(id)).length;
  const paginaMarcada = !idsPagina.length || !marcadosNaPagina ? "nenhuma" : marcadosNaPagina === idsPagina.length ? "todas" : "algumas";

  const ordenar = (campo: string) =>
    setF((x) => ({ ...x, pagina: 0, ordem: { campo, asc: x.ordem.campo === campo ? !x.ordem.asc : true } }));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input aria-label="Buscar editais" placeholder="Buscar por título, site, descrição ou hub" className="w-80 pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <NativeSelect aria-label="Categoria" className="w-48" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value, pagina: 0 })}>
          <option value="">Todas as categorias</option>
          {valoresDe(listas, "categoria").map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Fonte" className="w-40" value={f.fonte} onChange={(e) => setF({ ...f, fonte: e.target.value, pagina: 0 })}>
          <option value="">Todas as fontes</option>
          {valoresDe(listas, "fonte").map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Subiu no site" className="w-44" value={f.subiu} onChange={(e) => setF({ ...f, subiu: e.target.value as FiltrosEditais["subiu"], pagina: 0 })}>
          <option value="">Subiu no site: todos</option>
          <option value="nao">Ainda não subiu</option>
          <option value="sim">Já subiu</option>
        </NativeSelect>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary">
              <Columns3 /> Colunas da plataforma {extras.length ? `(${extras.length})` : ""}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {CAMPOS.filter((c) => c.extra).map((c) => (
              <DropdownMenuItem
                key={c.chave}
                onSelect={(e) => {
                  e.preventDefault();
                  setExtras((x) => (x.includes(c.chave) ? x.filter((k) => k !== c.chave) : [...x, c.chave]));
                }}
              >
                <Check className={cn(!extras.includes(c.chave) && "invisible")} /> {c.rotulo}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="ml-auto text-sm text-muted-foreground" aria-live="polite">
          {total.toLocaleString("pt-BR")} {total === 1 ? "edital" : "editais"}
        </span>
      </div>

      {consulta.error ? (
        <Erro erro={consulta.error} tentar={() => void consulta.refetch()} />
      ) : (
        <Card className="overflow-hidden">
          <div className="max-h-[calc(100vh-300px)] min-h-[320px] overflow-auto">
            <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-20 bg-surface-2 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th scope="col" className="sticky left-0 z-30 w-[84px] border-b border-border bg-surface-2 px-2 py-2.5">
                    <span className="flex items-center gap-2">
                      <Checkbox
                        aria-label="Selecionar esta página"
                        checked={paginaMarcada === "todas" ? true : paginaMarcada === "algumas" ? "indeterminate" : false}
                        onCheckedChange={(v) => onSelecionar(idsPagina, v === true)}
                      />
                      {selecionados.size ? <span className="tabular-nums">{selecionados.size}</span> : null}
                    </span>
                  </th>
                  {colunas.map((c) => (
                    <th
                      key={c.chave}
                      scope="col"
                      style={{ minWidth: c.largura, maxWidth: c.largura }}
                      aria-sort={f.ordem.campo === c.chave ? (f.ordem.asc ? "ascending" : "descending") : undefined}
                      className="border-b border-border px-3 py-2.5"
                    >
                      {ORDENAVEIS.has(c.chave) ? (
                        <button type="button" onClick={() => ordenar(c.chave)} className="inline-flex items-center gap-1 hover:text-foreground">
                          {c.rotulo}
                          {f.ordem.campo === c.chave ? f.ordem.asc ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" /> : null}
                        </button>
                      ) : (
                        c.rotulo
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {consulta.isLoading
                  ? Array.from({ length: 8 }, (_, i) => (
                      <tr key={i}>
                        <td colSpan={colunas.length + 1} className="px-3 py-2">
                          <Esqueleto className="h-6 w-full" />
                        </td>
                      </tr>
                    ))
                  : consulta.data!.linhas.map((e) => (
                      <tr key={e.id} className="group">
                        <td className="sticky left-0 z-10 border-b border-border bg-surface px-2 py-1.5 group-hover:bg-surface-2">
                          <span className="flex items-center gap-1">
                          <Checkbox
                            aria-label={`Selecionar ${e.titulo}`}
                            checked={selecionados.has(e.id)}
                            onCheckedChange={(v) => onSelecionar([e.id], v === true)}
                          />
                          <button
                            type="button"
                            onClick={() => onAbrir(e)}
                            aria-label={`Abrir ${e.titulo}`}
                            title={e.protegido ? "Abrir (protegido)" : "Abrir"}
                            className="flex size-8 items-center justify-center rounded-field text-muted-foreground hover:bg-surface hover:text-primary"
                          >
                            {e.protegido ? <Lock className="size-4" /> : <Maximize2 className="size-4" />}
                          </button>
                          </span>
                        </td>
                        {colunas.map((c) => (
                          <Celula key={c.chave} campo={c} e={e} editavel={nivel >= 2 && (!e.protegido || nivel >= 3)} regras={regras} />
                        ))}
                      </tr>
                    ))}
              </tbody>
            </table>
            {!consulta.isLoading && consulta.data!.linhas.length === 0 ? (
              <div className="p-6">
                <Vazio titulo={situacao === "aberto" ? "Nenhum edital aberto com esses filtros." : "Nenhum edital vencido com esses filtros."} icone={<FileSearch className="size-8" />} />
              </div>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 text-sm">
            <span className="text-muted-foreground">
              {nivel >= 2 ? "Clique numa célula para corrigir. " : ""}Página {f.pagina + 1} de {paginas}
            </span>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" disabled={f.pagina === 0} onClick={() => setF({ ...f, pagina: f.pagina - 1 })} aria-label="Página anterior">
                <ChevronLeft />
              </Button>
              <Button size="sm" variant="ghost" disabled={f.pagina + 1 >= paginas} onClick={() => setF({ ...f, pagina: f.pagina + 1 })} aria-label="Próxima página">
                <ChevronRight />
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

/** Célula com edição direta: mesmas regras do formulário; erro impede salvar. */
function Celula({ campo, e, editavel, regras }: { campo: Campo; e: Edital; editavel: boolean; regras: Regra[] }) {
  const qc = useQueryClient();
  const { data: listas } = useListas();
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState<unknown>(null);
  const ref = useRef<HTMLTableCellElement>(null);
  const somenteLeitura = campo.chave === "trt_maior_valor";

  function abrir() {
    if (!editavel || somenteLeitura || editando) return;
    setRascunho(e[campo.chave]);
    setEditando(true);
  }

  async function salvar(v: unknown = rascunho) {
    setEditando(false);
    const igual = JSON.stringify(v ?? null) === JSON.stringify(e[campo.chave] ?? null);
    if (igual) return;
    const mudanca: Partial<Edital> = { [campo.chave]: v } as Partial<Edital>;
    if (campo.chave === "deadline" && v) mudanca.prazo_continuo = false;
    const { problemas } = avaliarRegras({ ...e, ...mudanca }, regras);
    const erros = problemas.filter((p) => p.severidade === "erro" && p.campo === campo.chave);
    if (erros.length) {
      toast.error(erros.map((p) => p.mensagem).join("; "));
      return;
    }
    const { error } = await supabase.from("editais").update(prepararEdital(mudanca)).eq("id", e.id);
    if (error) {
      toast.error(mensagemErro(error));
      return;
    }
    problemas
      .filter((p) => p.severidade === "aviso" && p.campo === campo.chave)
      .forEach((p) => toast.warning(p.mensagem));
    await qc.invalidateQueries({ queryKey: chavesPlanilha.editais });
  }

  const largura = { minWidth: campo.largura, maxWidth: campo.largura };
  if (editando) {
    const imediato = campo.tipo === "lista" || campo.tipo === "simnao";
    return (
      <td
        ref={ref}
        style={largura}
        className="border-b border-border bg-surface px-1.5 py-1 align-top"
        onKeyDown={(ev) => {
          if (ev.key === "Escape") setEditando(false);
          if (ev.key === "Enter" && !ev.shiftKey && campo.tipo !== "multi") {
            ev.preventDefault();
            void salvar();
          }
        }}
        onBlur={(ev) => {
          if (campo.tipo === "multi") return;
          if (!ref.current?.contains(ev.relatedTarget as Node)) void salvar();
        }}
      >
        <EditorCampo
          campo={campo}
          valor={rascunho}
          listas={listas}
          autoFocus
          onChange={(v) => {
            setRascunho(v);
            if (imediato) void salvar(v);
          }}
          onFechar={() => void salvar()}
        />
      </td>
    );
  }
  return (
    <td
      style={largura}
      tabIndex={editavel && !somenteLeitura ? 0 : undefined}
      onClick={abrir}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" || ev.key === "F2") {
          ev.preventDefault();
          abrir();
        }
      }}
      className={cn(
        "truncate border-b border-border px-3 py-2 align-middle group-hover:bg-surface-2/60",
        campo.chave === "titulo" && "font-semibold",
        editavel && !somenteLeitura && "cursor-text focus:outline focus:outline-2 focus:outline-primary",
      )}
      title={typeof e[campo.chave] === "string" ? (e[campo.chave] as string) : undefined}
    >
      <ValorCampo campo={campo} e={e} />
    </td>
  );
}
