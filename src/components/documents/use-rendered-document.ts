"use client";

import { useDeferredValue, useMemo } from "react";

import { browserFontCss, renderDocument, type TemplateSource } from "~/lib/documents/render";
import { type BusinessProfile, type DocLang, type DocumentInput } from "~/lib/documents/types";
import { buildDocumentContext } from "~/lib/documents/view-model";

let fontCss: string | null = null;

/**
 * Renders a document in the browser exactly as the server prints it (same
 * view-model, same template engine), so the preview follows every keystroke.
 */
export function useRenderedDocument(
  input: DocumentInput | null | undefined,
  business: BusinessProfile | null | undefined,
  template: TemplateSource | null | undefined,
  lang: DocLang,
) {
  const deferredInput = useDeferredValue(input);
  const deferredTemplate = useDeferredValue(template);
  return useMemo(() => {
    if (!deferredInput || !business || !deferredTemplate) return { html: "", error: null };
    fontCss ??= browserFontCss();
    try {
      const context = buildDocumentContext(deferredInput, business, lang);
      return renderDocument(deferredTemplate, context, { fontCss });
    } catch (error) {
      return {
        html: "",
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }, [deferredInput, business, deferredTemplate, lang]);
}
