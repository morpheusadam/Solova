/**
 * Document numbers from a pattern such as "MXC-Q-{YY}{MM}-{SEQ:2}".
 *
 * Tokens: {YYYY} {YY} {MM} {DD} and {SEQ} / {SEQ:n} (counter padded to n
 * digits). The counter is one more than the highest number already issued
 * with the same surrounding text, so it restarts on its own whenever that
 * text changes — every month for the pattern above, never for "INV-{SEQ:4}".
 */

const SEQ = /\{SEQ(?::(\d+))?\}/;

export function applyDateTokens(format: string, date: Date): string {
  const yyyy = String(date.getUTCFullYear());
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return format
    .replaceAll("{YYYY}", yyyy)
    .replaceAll("{YY}", yyyy.slice(2))
    .replaceAll("{MM}", mm)
    .replaceAll("{DD}", dd);
}

export interface NumberPattern {
  prefix: string;
  suffix: string;
  pad: number;
}

export function numberPattern(format: string, date: Date): NumberPattern {
  const withSeq = SEQ.test(format) ? format : `${format}{SEQ:2}`;
  const resolved = applyDateTokens(withSeq, date);
  const match = SEQ.exec(resolved)!;
  return {
    prefix: resolved.slice(0, match.index),
    suffix: resolved.slice(match.index + match[0].length),
    pad: match[1] ? Number(match[1]) : 1,
  };
}

/** Picks the next number given the numbers already issued with this prefix. */
export function nextFromExisting(pattern: NumberPattern, existing: string[]): string {
  let max = 0;
  for (const n of existing) {
    if (!n.startsWith(pattern.prefix) || !n.endsWith(pattern.suffix)) continue;
    const middle = n.slice(pattern.prefix.length, n.length - pattern.suffix.length);
    if (/^\d+$/.test(middle)) max = Math.max(max, Number(middle));
  }
  return `${pattern.prefix}${String(max + 1).padStart(pattern.pad, "0")}${pattern.suffix}`;
}

/** Example of what a format produces, for the settings form. */
export function previewNumber(format: string, date = new Date()): string {
  return nextFromExisting(numberPattern(format, date), []);
}
