"use client";

import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { type DocLang } from "~/lib/documents/types";
import { cn } from "~/lib/utils";

import { DocPreview, DocumentActions, LanguageSwitch } from "./doc-preview";

/**
 * Editor page frame: a header (back link, title, status, actions) above the
 * form, with the live A4 preview beside it on wide screens and below it on
 * narrow ones.
 */
export function DocWorkspace({
  backHref,
  backLabel,
  title,
  badges,
  actions,
  children,
  previewHtml,
  previewError,
  previewLang,
  onPreviewLang,
  saved,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  previewHtml: string;
  previewError?: string | null;
  previewLang: DocLang;
  onPreviewLang: (lang: DocLang) => void;
  /** When the document is saved: enables PDF download in the preview header. */
  saved?: { kind: "quotation" | "invoice" | "contract"; id: string; number: string; dirty: boolean } | null;
}) {
  const [showPreview, setShowPreview] = useState(true);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={backHref}
            className="mb-1 inline-flex items-center gap-1 text-sm text-ink-subtle hover:text-ink"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {backLabel}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-[-0.01em] text-ink">{title}</h1>
            {badges}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowPreview((v) => !v)}
            aria-pressed={showPreview}
          >
            {showPreview ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {showPreview ? "Hide preview" : "Show preview"}
          </Button>
        </div>
      </div>

      <div
        className={cn(
          "grid gap-5",
          showPreview && "2xl:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)]",
        )}
      >
        <div className="min-w-0">{children}</div>
        {showPreview ? (
          <aside className="min-w-0 2xl:sticky 2xl:top-16 2xl:max-h-[calc(100dvh-5rem)] 2xl:self-start 2xl:overflow-y-auto">
            <div className="glass-card p-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <LanguageSwitch value={previewLang} onChange={onPreviewLang} label="Preview language" />
                {saved ? (
                  saved.dirty ? (
                    <span className="text-sm text-ink-subtle">Save to download the PDF</span>
                  ) : (
                    <DocumentActions kind={saved.kind} id={saved.id} lang={previewLang} number={saved.number} />
                  )
                ) : (
                  <span className="text-sm text-ink-subtle">Live preview</span>
                )}
              </div>
              {previewError ? (
                <p role="alert" className="mb-2 text-sm text-ink-danger">
                  {previewError}
                </p>
              ) : null}
              {previewHtml ? <DocPreview html={previewHtml} /> : null}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
