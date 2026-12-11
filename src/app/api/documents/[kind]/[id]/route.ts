import { NextResponse } from "next/server";

import { DOC_LANGUAGES, type DocLang, type DocumentKind } from "~/lib/documents/types";
import { renderDocument } from "~/lib/documents/render";
import { buildDocumentContext } from "~/lib/documents/view-model";
import { getCurrentUser } from "~/server/auth";
import { db } from "~/server/db";
import { loadBusiness, loadDocument, resolveTemplate } from "~/server/services/documents/load";
import { htmlToPdf, inlineFonts } from "~/server/services/documents/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS: Record<string, DocumentKind> = {
  quotation: "QUOTATION",
  invoice: "INVOICE",
  contract: "CONTRACT",
};

/**
 * GET /api/documents/{quotation|invoice|contract}/{id}?lang=AR&format=pdf|html&download=1
 *
 * Prints a document with its template in the requested language (default:
 * the document's own). `format=html` returns the self-contained page, which
 * also works as a print-from-browser fallback.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { kind: kindParam, id } = await params;
  const kind = KINDS[kindParam];
  if (!kind || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const langParam = url.searchParams.get("lang")?.toUpperCase();
  const format = url.searchParams.get("format") === "html" ? "html" : "pdf";
  const download = url.searchParams.get("download") === "1";

  let doc;
  try {
    doc = await loadDocument(db, kind, id);
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const lang: DocLang = DOC_LANGUAGES.includes(langParam as DocLang)
    ? (langParam as DocLang)
    : doc.language;

  const [business, template, fontCss] = await Promise.all([
    loadBusiness(db, { inlineLogo: true }),
    resolveTemplate(db, kind, url.searchParams.get("templateId") ?? doc.templateId),
    inlineFonts(),
  ]);
  const context = buildDocumentContext(doc.input, business, lang);
  const { html } = renderDocument(template, context, { fontCss });

  const baseName = `${doc.input.number}-${lang.toLowerCase()}`.replace(/[^\w.\-]+/g, "_");

  if (format === "html") {
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        // The page is ours, but never let a template run script.
        "Content-Security-Policy": "script-src 'none'; object-src 'none'; base-uri 'none'",
      },
    });
  }

  try {
    const pdf = await htmlToPdf(html);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.length),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${baseName}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[documents] PDF printing failed", error);
    return NextResponse.json(
      {
        error:
          "PDF printing is not available on this server. Use the print view (Ctrl+P → Save as PDF) instead.",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 503 },
    );
  }
}
