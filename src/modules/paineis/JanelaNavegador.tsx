import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, Lock, Maximize2, RotateCw } from "lucide-react";

/**
 * Moldura de navegador (estilo portfólio) com o site aberto dentro.
 * As setas são só decoração; recarregar, tela cheia e "abrir em nova aba" funcionam.
 */
export function JanelaNavegador({ url, titulo, abrirFora, extra }: { url: string; titulo: string; abrirFora?: string; extra?: ReactNode }) {
  const [versao, setVersao] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const endereco = url.replace(/^https?:\/\//, "");

  return (
    <div ref={caixa} className="flex flex-col overflow-hidden rounded-card border border-border bg-surface shadow-lg [&:fullscreen]:rounded-none">
      <div className="flex items-center gap-3 border-b border-border bg-surface-2 px-3 py-2">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-3 rounded-full bg-[#ff5f57]" />
          <span className="size-3 rounded-full bg-[#febc2e]" />
          <span className="size-3 rounded-full bg-[#28c840]" />
        </div>
        <div className="hidden gap-1 text-muted-foreground sm:flex" aria-hidden>
          <ArrowLeft className="size-4 opacity-40" />
          <ArrowRight className="size-4 opacity-40" />
        </div>
        <button type="button" aria-label="Recarregar" title="Recarregar" className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-primary" onClick={() => setVersao((v) => v + 1)}>
          <RotateCw className="size-4" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted-foreground">
          <Lock className="size-3 shrink-0 text-ink-success" />
          <span className="truncate" title={url}>
            {endereco}
          </span>
        </div>
        {extra}
        <button
          type="button"
          aria-label="Tela cheia"
          title="Tela cheia"
          className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-primary"
          onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void caixa.current?.requestFullscreen())}
        >
          <Maximize2 className="size-4" />
        </button>
        <a
          href={abrirFora ?? url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Abrir em nova aba"
          title="Abrir em nova aba"
          className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-primary"
        >
          <ExternalLink className="size-4" />
        </a>
      </div>
      <iframe
        key={versao}
        src={url}
        title={titulo}
        className="h-[75vh] w-full flex-1 bg-white [:fullscreen_&]:h-full"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads"
      />
    </div>
  );
}
