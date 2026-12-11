import Handlebars from "handlebars";

import { type DocumentContext } from "./view-model";

/**
 * Renders a document template (Handlebars HTML + CSS) against a context into
 * a complete, self-contained HTML page — the same string is shown in the
 * in-app preview iframe and printed to PDF by headless Chromium.
 *
 * Templates are written by the workspace's own people in the designer. The
 * output is only ever shown in a sandboxed, script-less iframe or printed
 * with JavaScript disabled, so a template can't run code in the app.
 */

export interface TemplateSource {
  html: string;
  css: string;
}

const hb = Handlebars.create();

hb.registerHelper("eq", (a: unknown, b: unknown) => a === b);
hb.registerHelper("ne", (a: unknown, b: unknown) => a !== b);
hb.registerHelper("not", (a: unknown) => !a);
hb.registerHelper("and", (...args: unknown[]) => args.slice(0, -1).every(Boolean));
hb.registerHelper("or", (...args: unknown[]) => args.slice(0, -1).some(Boolean));
/** Escapes text and keeps its line breaks: {{nl2br details}}. */
hb.registerHelper("nl2br", (value: unknown) => {
  const text = hb.escapeExpression(typeof value === "string" ? value : "");
  return new hb.SafeString(text.replace(/\r?\n/g, "<br>"));
});
hb.registerHelper("upper", (value: unknown) =>
  typeof value === "string" ? value.toLocaleUpperCase() : "",
);
/** {{join (array a b c) " · "}} — builds a list inline. */
hb.registerHelper("array", (...args: unknown[]) => args.slice(0, -1));
hb.registerHelper("join", (list: unknown, sep: unknown) =>
  Array.isArray(list) ? list.filter(Boolean).join(typeof sep === "string" ? sep : ", ") : "",
);

const cache = new Map<string, HandlebarsTemplateDelegate>();

function compile(html: string): HandlebarsTemplateDelegate {
  let fn = cache.get(html);
  if (!fn) {
    fn = hb.compile(html, { strict: false });
    if (cache.size > 50) cache.clear();
    cache.set(html, fn);
  }
  return fn;
}

// ── fonts ────────────────────────────────────────────────────────────────────

export const FONT_FAMILY = "Doc Sans";
const SUBSETS: Record<string, string> = {
  arabic:
    "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC",
  "latin-ext":
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
  latin:
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
};
export const FONT_WEIGHTS = [400, 500, 600, 700] as const;
export const FONT_FILES = Object.keys(SUBSETS).flatMap((subset) =>
  FONT_WEIGHTS.map((w) => `${subset}-${w}.woff2`),
);

/**
 * @font-face rules for IBM Plex Sans Arabic (Arabic + Latin + Turkish).
 * `src(file)` returns a URL — "/fonts/plex-arabic/<file>" in the browser, a
 * data: URI when printing on the server.
 */
export function fontFaceCss(src: (file: string) => string): string {
  return Object.entries(SUBSETS)
    .flatMap(([subset, range]) =>
      FONT_WEIGHTS.map(
        (w) =>
          `@font-face{font-family:"${FONT_FAMILY}";font-style:normal;font-weight:${w};font-display:block;src:url(${src(`${subset}-${w}.woff2`)}) format("woff2");unicode-range:${range};}`,
      ),
    )
    .join("\n");
}

export const browserFontCss = () => fontFaceCss((file) => `/fonts/plex-arabic/${file}`);

// ── page ─────────────────────────────────────────────────────────────────────

function escapeAttr(value: string) {
  return value.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);
}

export interface RenderResult {
  html: string;
  error: string | null;
}

/** Renders a full HTML page. A template error renders an error page instead. */
export function renderDocument(
  template: TemplateSource,
  context: DocumentContext,
  opts: { fontCss: string; title?: string },
): RenderResult {
  let body: string;
  let error: string | null = null;
  try {
    body = compile(template.html)(context);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    body = `<pre style="white-space:pre-wrap;color:#b91c1c;font:13px/1.5 monospace;padding:24px">Template error:\n${hb.escapeExpression(error)}</pre>`;
  }

  const html = `<!doctype html>
<html lang="${escapeAttr(context.lang)}" dir="${context.dir}">
<head>
<meta charset="utf-8">
<title>${hb.escapeExpression(opts.title ?? String(context.doc.number ?? "Document"))}</title>
<style>${opts.fontCss}</style>
<style>:root{--accent:${escapeAttr(context.brand.color)};--doc-font:"${FONT_FAMILY}",system-ui,sans-serif;}*,*::before,*::after{box-sizing:border-box;}html{-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style>
<style>${template.css}</style>
</head>
<body>
${body}
</body>
</html>`;
  return { html, error };
}
