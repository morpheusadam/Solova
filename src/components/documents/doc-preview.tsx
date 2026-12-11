"use client";

import { Download, ExternalLink, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { toast } from "~/components/ui/toast";
import { LANGUAGE_NAMES } from "~/lib/documents/i18n";
import { DOC_LANGUAGES, type DocLang } from "~/lib/documents/types";
import { cn } from "~/lib/utils";

/** A4 at 96 dpi. */
const PAGE_WIDTH = 794;

/**
 * Shows a rendered document page scaled to the available width. The iframe
 * is sandboxed without scripts; same-origin is allowed only so the uploaded
 * logo (an authenticated URL) loads.
 */
export function DocPreview({ html, className }: { html: string; className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0.6);
  const [height, setHeight] = useState(1123);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? PAGE_WIDTH;
      setScale(Math.min(1, width / (PAGE_WIDTH + 48)));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  function measure() {
    const doc = frameRef.current?.contentDocument;
    if (doc?.documentElement) setHeight(Math.max(doc.documentElement.scrollHeight, 1123));
  }

  useEffect(() => {
    const t = setTimeout(measure, 120);
    return () => clearTimeout(t);
  }, [html]);

  return (
    <div ref={boxRef} className={cn("w-full overflow-hidden rounded-md", className)}>
      <div style={{ height: height * scale }} className="relative">
        <iframe
          ref={frameRef}
          title="Document preview"
          sandbox="allow-same-origin"
          srcDoc={html}
          onLoad={measure}
          className="absolute top-0 border-0 bg-transparent"
          style={{
            width: PAGE_WIDTH + 48,
            height,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            insetInlineStart: 0,
            left: 0,
          }}
        />
      </div>
    </div>
  );
}

export function LanguageSwitch({
  value,
  onChange,
  label = "Language",
  size = "sm",
}: {
  value: DocLang;
  onChange: (lang: DocLang) => void;
  label?: string;
  size?: "sm" | "xs";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="glass-chip inline-flex gap-0.5 !rounded-sm p-0.5">
      {DOC_LANGUAGES.map((lang) => (
        <button
          key={lang}
          type="button"
          role="radio"
          aria-checked={value === lang}
          title={LANGUAGE_NAMES[lang]}
          onClick={() => onChange(lang)}
          className={cn(
            "cursor-pointer rounded-xs font-medium transition-[background-color,color]",
            size === "sm" ? "h-7 px-2.5 text-sm" : "h-6 px-2 text-xs",
            value === lang
              ? "bg-surface-raised text-ink shadow-card"
              : "text-ink-subtle hover:text-ink",
          )}
        >
          {lang}
        </button>
      ))}
    </div>
  );
}

/** PDF download / print-view links for a saved document. */
export function DocumentActions({
  kind,
  id,
  lang,
  number,
}: {
  kind: "quotation" | "invoice" | "contract";
  id: string;
  lang: DocLang;
  number: string;
}) {
  const [busy, setBusy] = useState(false);
  const base = `/api/documents/${kind}/${id}?lang=${lang}`;

  async function download() {
    setBusy(true);
    try {
      const res = await fetch(`${base}&download=1`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Could not create the PDF");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${number}-${lang.toLowerCase()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the PDF");
      window.open(`${base}&format=html`, "_blank", "noopener");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={download} loading={busy}>
        <Download aria-hidden />
        PDF ({LANGUAGE_NAMES[lang]})
      </Button>
      <Button variant="secondary" size="sm" asChild>
        <a href={`${base}`} target="_blank" rel="noopener">
          <FileText aria-hidden />
          Open PDF
        </a>
      </Button>
      <Button variant="ghost" size="sm" asChild>
        <a href={`${base}&format=html`} target="_blank" rel="noopener" title="Printable page (Ctrl+P → Save as PDF)">
          <ExternalLink aria-hidden />
          Print view
        </a>
      </Button>
    </div>
  );
}
