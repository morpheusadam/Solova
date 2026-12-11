import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { type Browser, chromium } from "playwright-core";

import { FONT_FILES, fontFaceCss } from "~/lib/documents/render";

/**
 * PDF printing with headless Chromium (playwright-core — no bundled browser).
 *
 * Browser lookup: CHROMIUM_PATH, then the usual Linux locations (the Docker
 * image installs Debian's `chromium`), then an installed Chrome or Edge.
 * Pages print with JavaScript disabled and with every network request
 * blocked: fonts and the logo are inlined as data: URIs beforehand.
 */

const LINUX_PATHS = [
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
];

let browserPromise: Promise<Browser> | null = null;

async function launch(): Promise<Browser> {
  const args = ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"];
  const explicit = process.env.CHROMIUM_PATH;
  if (explicit) return chromium.launch({ executablePath: explicit, args });
  const found = LINUX_PATHS.find((p) => existsSync(p));
  if (found) return chromium.launch({ executablePath: found, args });
  const errors: string[] = [];
  for (const channel of ["chrome", "msedge"]) {
    try {
      return await chromium.launch({ channel, args });
    } catch (e) {
      errors.push(e instanceof Error ? e.message.split("\n")[0]! : String(e));
    }
  }
  throw new Error(
    `No Chromium found for PDF printing. Install chromium or set CHROMIUM_PATH. (${errors.join("; ")})`,
  );
}

async function getBrowser(): Promise<Browser> {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    if (b?.isConnected()) return b;
  }
  browserPromise = launch();
  const browser = await browserPromise;
  browser.on("disconnected", () => {
    browserPromise = null;
  });
  return browser;
}

let inlineFontCss: string | null = null;

/** @font-face rules with the font files embedded (read once). */
export async function inlineFonts(): Promise<string> {
  if (inlineFontCss) return inlineFontCss;
  const dir = path.join(process.cwd(), "public", "fonts", "plex-arabic");
  const data = new Map<string, string>();
  await Promise.all(
    FONT_FILES.map(async (file) => {
      try {
        data.set(file, (await readFile(path.join(dir, file))).toString("base64"));
      } catch {
        // A missing subset just falls back to a system font.
      }
    }),
  );
  inlineFontCss = fontFaceCss((file) =>
    data.has(file) ? `data:font/woff2;base64,${data.get(file)}` : `"missing-${file}"`,
  );
  return inlineFontCss;
}

export async function htmlToPdf(html: string): Promise<Buffer> {
  const browser = await getBrowser();
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    await context.route("**/*", (route) =>
      route.request().url().startsWith("data:") ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
    await page.evaluate(() => document.fonts.ready).catch(() => undefined);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await context.close();
  }
}
