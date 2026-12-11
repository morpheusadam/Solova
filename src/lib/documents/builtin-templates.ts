import { type DocumentKind } from "./types";

/**
 * The built-in document layouts, modelled on the MexCode quotation: logo and
 * contact block, an accent rule, a large heading with the number/date block
 * opposite, the client and subject rows, ruled line tables, a bold total with
 * a double rule, and a light footer. Everything mirrors for Arabic (dir=rtl)
 * because the CSS uses logical properties (start/end) only.
 *
 * These strings are copied into the database as editable templates on first
 * boot; "Reset to built-in" in the designer copies them again.
 */

export const BASE_CSS = `@page { size: A4; margin: 14mm 15mm 12mm; }

html { background: #fff; }
body {
  margin: 0;
  font-family: var(--doc-font);
  font-size: 12.5px;
  line-height: 1.55;
  color: #111827;
}
@media screen {
  html { background: #e9ebef; }
  body { padding: 24px 0; }
  .page {
    width: 210mm;
    min-height: 297mm;
    margin: 0 auto;
    padding: 14mm 15mm 12mm;
    background: #fff;
    box-shadow: 0 1px 3px rgba(15, 23, 42, .12), 0 8px 24px rgba(15, 23, 42, .08);
  }
}
.page { display: flex; flex-direction: column; }
@media print { .page { min-height: calc(297mm - 27mm); } }

.muted { color: #6b7280; }
.ltr { direction: ltr; unicode-bidi: isolate; }

/* ── masthead ── */
.masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding-bottom: 14px;
  border-bottom: 2px solid var(--accent);
}
.logo { max-height: 46px; max-width: 220px; object-fit: contain; display: block; }
.wordmark { font-size: 24px; font-weight: 700; color: var(--accent); letter-spacing: -.01em; }
.contact { text-align: end; font-size: 12px; color: #4b5563; line-height: 1.7; }

/* ── heading ── */
.intro {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 32px;
  margin: 24px 0 20px;
}
h1 { margin: 0; font-size: 30px; line-height: 1.2; font-weight: 700; letter-spacing: -.01em; }
.subtitle { margin: 6px 0 0; color: #4b5563; font-size: 13px; }
.meta { border-collapse: collapse; font-size: 12.5px; }
.meta th { text-align: start; font-weight: 400; color: #6b7280; padding: 2px 0; padding-inline-end: 22px; white-space: nowrap; }
.meta td { text-align: end; font-weight: 700; padding: 2px 0; white-space: nowrap; }

/* ── parties ── */
.rows { margin-bottom: 18px; }
.row { display: grid; grid-template-columns: 64px 1fr; gap: 16px; margin-bottom: 10px; }
.row > .label { color: #6b7280; }
.party-name { font-weight: 700; font-size: 13.5px; }
.party-line { color: #374151; }
.subject { font-weight: 700; }

/* ── tables ── */
h2 { margin: 22px 0 4px; font-size: 15px; font-weight: 700; }
.section-desc, .section-note { margin: 0 0 8px; color: #6b7280; font-size: 12px; }
table.lines { width: 100%; border-collapse: collapse; margin-top: 10px; page-break-inside: auto; }
table.lines tr { page-break-inside: avoid; }
table.lines thead th {
  text-align: start;
  font-weight: 700;
  font-size: 12.5px;
  padding: 9px 10px;
  border-top: 1px solid #111827;
  border-bottom: 1px solid #111827;
}
table.lines tbody td { padding: 10px 10px; vertical-align: top; border-bottom: 1px solid #e5e7eb; }
table.lines tbody tr:last-child td { border-bottom: 1px solid #111827; }
.c-no { width: 34px; }
.c-desc { width: 44%; }
.c-num { text-align: end !important; white-space: nowrap; }
.c-amount { text-align: end !important; white-space: nowrap; width: 18%; }
.line-title { font-weight: 500; }
.line-details { color: #6b7280; font-size: 12px; margin-top: 3px; }
.included { color: #374151; }

/* ── totals ── */
table.lines tfoot td { padding: 8px 10px; }
table.lines tfoot .sum td { color: #374151; }
table.lines tfoot .grand td {
  font-size: 15px;
  font-weight: 700;
  padding: 12px 10px;
  border-bottom: 3px double #111827;
}
.recurring-summary { margin-top: 10px; font-size: 12px; color: #4b5563; }

/* ── closing blocks ── */
.blocks { margin-top: 26px; display: grid; gap: 14px; }
.block h3 { margin: 0 0 4px; font-size: 12.5px; font-weight: 700; }
.block p { margin: 0; color: #374151; white-space: pre-line; }

.footer {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid #d1d5db;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  font-size: 11.5px;
  color: #4b5563;
}
.spacer { flex: 1; min-height: 14px; }
`;

const MASTHEAD = `  <header class="masthead">
    <div class="brand">
      {{#if business.logoUrl}}<img class="logo" src="{{business.logoUrl}}" alt="{{business.name}}">{{else}}<div class="wordmark">{{business.name}}</div>{{/if}}
    </div>
    <div class="contact">
      {{#if business.website}}<div class="ltr">{{business.website}}</div>{{/if}}
      {{#if business.email}}<div class="ltr">{{business.email}}</div>{{/if}}
      {{#if business.phone}}<div class="ltr">{{business.phone}}</div>{{/if}}
    </div>
  </header>`;

const SECTIONS = `  {{#each sections}}
  {{#if title}}<h2>{{title}}</h2>{{/if}}
  {{#if description}}<p class="section-desc">{{nl2br description}}</p>{{/if}}
  {{#if note}}<p class="section-note">{{note}}</p>{{/if}}
  <table class="lines">
    <thead>
      <tr>
        <th class="c-no">{{@root.t.no}}</th>
        <th class="c-desc">{{@root.t.description}}</th>
        <th>{{@root.t.period}}</th>
        {{#if showQuantity}}<th class="c-num">{{@root.t.qty}}</th><th class="c-num">{{@root.t.unitPrice}}</th>{{/if}}
        {{#if showDiscount}}<th class="c-num">{{@root.t.discount}}</th>{{/if}}
        {{#if showTax}}<th class="c-num">{{@root.t.taxRate}}</th>{{/if}}
        <th class="c-amount">{{@root.t.amount}} ({{@root.doc.currencyLabel}})</th>
      </tr>
    </thead>
    <tbody>
      {{#each lines}}
      <tr>
        <td>{{marker}}</td>
        <td>
          <div class="line-title">{{description}}</div>
          {{#if details}}<div class="line-details">{{nl2br details}}</div>{{/if}}
          {{#if branchNote}}<div class="line-details">{{branchNote}}</div>{{/if}}
        </td>
        <td>{{period}}</td>
        {{#if ../showQuantity}}<td class="c-num">{{quantity}}{{#if unit}} {{unit}}{{/if}}</td><td class="c-num">{{unitPrice}}</td>{{/if}}
        {{#if ../showDiscount}}<td class="c-num">{{discount}}</td>{{/if}}
        {{#if ../showTax}}<td class="c-num">{{taxRate}}</td>{{/if}}
        <td class="c-amount{{#if isIncluded}} included{{/if}}">{{amount}}</td>
      </tr>
      {{/each}}
    </tbody>
    {{#if showTotalsAfter}}
    <tfoot>
      {{#if (or @root.totals.hasTax @root.totals.hasDiscount)}}
      <tr class="sum"><td></td><td colspan="2">{{@root.t.subtotal}}</td>{{#if showQuantity}}<td></td><td></td>{{/if}}{{#if showDiscount}}<td></td>{{/if}}{{#if showTax}}<td></td>{{/if}}<td class="c-amount">{{@root.totals.subtotal}}</td></tr>
      {{#each @root.totals.taxes}}
      <tr class="sum"><td></td><td colspan="2">{{label}}</td>{{#if ../showQuantity}}<td></td><td></td>{{/if}}{{#if ../showDiscount}}<td></td>{{/if}}{{#if ../showTax}}<td></td>{{/if}}<td class="c-amount">{{amount}}</td></tr>
      {{/each}}
      {{/if}}
      <tr class="grand"><td></td><td colspan="2">{{#if @root.doc.isInvoice}}{{@root.t.totalDue}}{{else}}{{@root.t.total}}{{/if}}</td>{{#if showQuantity}}<td></td><td></td>{{/if}}{{#if showDiscount}}<td></td>{{/if}}{{#if showTax}}<td></td>{{/if}}<td class="c-amount">{{@root.totals.total}}</td></tr>
      {{#if @root.totals.hasPayments}}
      <tr class="sum"><td></td><td colspan="2">{{@root.t.paid}}</td>{{#if showQuantity}}<td></td><td></td>{{/if}}{{#if showDiscount}}<td></td>{{/if}}{{#if showTax}}<td></td>{{/if}}<td class="c-amount">{{@root.totals.paid}}</td></tr>
      <tr class="sum"><td></td><td colspan="2"><strong>{{@root.t.balanceDue}}</strong></td>{{#if showQuantity}}<td></td><td></td>{{/if}}{{#if showDiscount}}<td></td>{{/if}}{{#if showTax}}<td></td>{{/if}}<td class="c-amount"><strong>{{@root.totals.balance}}</strong></td></tr>
      {{/if}}
    </tfoot>
    {{/if}}
  </table>
  {{/each}}
  {{#if totals.branchNote}}<p class="recurring-summary">{{totals.branchNote}}</p>{{/if}}`;

const CLOSING = `  {{#if (or doc.notes doc.terms business.bankDetails)}}
  <div class="blocks">
    {{#if doc.notes}}<div class="block"><h3>{{t.notes}}</h3><p>{{doc.notes}}</p></div>{{/if}}
    {{#if doc.terms}}<div class="block"><h3>{{t.terms}}</h3><p>{{doc.terms}}</p></div>{{/if}}
    {{#if doc.isInvoice}}{{#if business.bankDetails}}<div class="block"><h3>{{t.paymentDetails}}</h3><p class="ltr" style="text-align:start">{{business.bankDetails}}</p></div>{{/if}}{{/if}}
  </div>
  {{/if}}

  <div class="spacer"></div>
  <footer class="footer">
    <div>{{doc.footerNote}}</div>
    <div class="ltr">{{business.name}}{{#if business.website}} · {{business.website}}{{/if}}</div>
  </footer>`;

export const SALES_HTML = `<div class="page">
${MASTHEAD}

  <section class="intro">
    <div>
      <h1>{{doc.heading}}</h1>
      {{#if doc.subtitle}}<p class="subtitle">{{doc.subtitle}}</p>{{/if}}
    </div>
    <table class="meta">
      <tr><th>{{doc.numberLabel}}</th><td class="ltr">{{doc.number}}</td></tr>
      <tr><th>{{t.date}}</th><td>{{doc.issueDate}}</td></tr>
      {{#if doc.validUntil}}<tr><th>{{t.validUntil}}</th><td>{{doc.validUntil}}</td></tr>{{/if}}
      {{#if doc.dueDate}}<tr><th>{{t.dueDate}}</th><td>{{doc.dueDate}}</td></tr>{{/if}}
      {{#if doc.quotationNumber}}<tr><th>{{t.reference}}</th><td class="ltr">{{doc.quotationNumber}}</td></tr>{{/if}}
      {{#if doc.branches}}<tr><th>{{t.branchesLabel}}</th><td>{{doc.branches}}</td></tr>{{/if}}
    </table>
  </section>

  <section class="rows">
    <div class="row">
      <div class="label">{{#if doc.isInvoice}}{{t.billTo}}{{else}}{{t.to}}{{/if}}</div>
      <div>
        <div class="party-name"><bdi>{{client.displayName}}</bdi></div>
        {{#each client.addressLines}}<div class="party-line"><bdi>{{this}}</bdi></div>{{/each}}
        {{#if client.contactLine}}<div class="party-line muted"><span class="ltr">{{client.contactLine}}</span></div>{{/if}}
        {{#if client.taxId}}<div class="party-line muted">{{#if client.taxOffice}}{{t.taxOffice}}: {{client.taxOffice}} · {{/if}}{{t.taxId}}: <span class="ltr">{{client.taxId}}</span></div>{{/if}}
        {{#if client.contactName}}<div class="party-line muted">{{t.attn}} {{client.contactName}}</div>{{/if}}
      </div>
    </div>
    {{#if doc.subject}}
    <div class="row">
      <div class="label">{{t.subject}}</div>
      <div class="subject">{{doc.subject}}</div>
    </div>
    {{/if}}
  </section>

${SECTIONS}

${CLOSING}
</div>
`;

export const CONTRACT_CSS = `${BASE_CSS}
.parties { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 24px; }
.party { border: 1px solid #e5e7eb; border-radius: 6px; padding: 12px 14px; }
.party .role { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--accent); font-weight: 700; margin-bottom: 4px; }
.facts { display: flex; flex-wrap: wrap; gap: 8px 28px; margin: 0 0 8px; }
.facts div span { color: #6b7280; margin-inline-end: 6px; }
.clauses { margin-top: 26px; counter-reset: clause; }
.clauses h1, .clauses h2, .clauses h3 { font-size: 14px; margin: 20px 0 6px; }
.clauses p { margin: 0 0 8px; text-align: justify; }
.clauses ol, .clauses ul { margin: 0 0 8px; padding-inline-start: 20px; }
.clauses li { margin-bottom: 4px; }
.signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 36px; page-break-inside: avoid; }
.sign-box .role { font-weight: 700; margin-bottom: 2px; }
.sign-line { display: flex; gap: 10px; align-items: flex-end; margin-top: 22px; }
.sign-line span { color: #6b7280; white-space: nowrap; min-width: 64px; }
.sign-line i { flex: 1; border-bottom: 1px solid #9ca3af; height: 1px; }
`;

export const CONTRACT_HTML = `<div class="page">
${MASTHEAD}

  <section class="intro">
    <div>
      <h1>{{doc.heading}}</h1>
      {{#if doc.quotationNumber}}<p class="subtitle">{{t.basedOnQuotation}} <span class="ltr">{{doc.quotationNumber}}</span></p>{{/if}}
    </div>
    <table class="meta">
      <tr><th>{{doc.numberLabel}}</th><td class="ltr">{{doc.number}}</td></tr>
      <tr><th>{{t.date}}</th><td>{{doc.issueDate}}</td></tr>
      {{#if doc.startDate}}<tr><th>{{t.effectiveDate}}</th><td>{{doc.startDate}}</td></tr>{{/if}}
      {{#if doc.endDate}}<tr><th>{{t.endDate}}</th><td>{{doc.endDate}}</td></tr>{{/if}}
    </table>
  </section>

  <h2>{{t.parties}}</h2>
  <section class="parties">
    <div class="party">
      <div class="role">{{t.provider}}</div>
      <div class="party-name">{{business.displayName}}</div>
      {{#if business.address}}<div class="party-line"><bdi>{{nl2br business.address}}</bdi></div>{{/if}}
      {{#if business.taxId}}<div class="party-line muted">{{#if business.taxOffice}}{{t.taxOffice}}: {{business.taxOffice}} · {{/if}}{{t.taxId}}: <span class="ltr">{{business.taxId}}</span></div>{{/if}}
      <div class="party-line muted ltr">{{join (array business.email business.phone) " · "}}</div>
    </div>
    <div class="party">
      <div class="role">{{t.client}}</div>
      <div class="party-name"><bdi>{{client.displayName}}</bdi></div>
      {{#each client.addressLines}}<div class="party-line"><bdi>{{this}}</bdi></div>{{/each}}
      {{#if client.taxId}}<div class="party-line muted">{{#if client.taxOffice}}{{t.taxOffice}}: {{client.taxOffice}} · {{/if}}{{t.taxId}}: <span class="ltr">{{client.taxId}}</span></div>{{/if}}
      {{#if client.contactLine}}<div class="party-line muted ltr">{{client.contactLine}}</div>{{/if}}
    </div>
  </section>

  {{#if (or hasSections doc.value doc.monthlyAmount)}}
  <h2>{{t.scopeAndFees}}</h2>
  {{#if (or doc.value doc.monthlyAmount doc.billing)}}
  <div class="facts">
    {{#if doc.value}}<div><span>{{t.contractValue}}</span><strong>{{doc.value}} {{doc.currencyLabel}}</strong></div>{{/if}}
    {{#if doc.monthlyAmount}}<div><span>{{t.monthlyFee}}</span><strong>{{doc.monthlyAmount}} {{doc.currencyLabel}}</strong></div>{{/if}}
    {{#if doc.billing}}<div><span>{{t.billing}}</span><strong>{{doc.billing}}</strong></div>{{/if}}
  </div>
  {{/if}}
  {{/if}}

${SECTIONS}

  {{#if bodyHtml}}
  <section class="clauses">
    <h2>{{t.clauses}}</h2>
    {{{bodyHtml}}}
  </section>
  {{/if}}

  <section class="signatures">
    <div class="sign-box">
      <div class="role">{{t.provider}}</div>
      <div class="muted">{{business.displayName}}</div>
      <div class="sign-line"><span>{{t.signName}}</span><i></i></div>
      <div class="sign-line"><span>{{t.signTitle}}</span><i></i></div>
      <div class="sign-line"><span>{{t.signature}}</span><i></i></div>
      <div class="sign-line"><span>{{t.signDate}}</span><i></i></div>
    </div>
    <div class="sign-box">
      <div class="role">{{t.client}}</div>
      <div class="muted">{{client.displayName}}</div>
      <div class="sign-line"><span>{{t.signName}}</span><i></i></div>
      <div class="sign-line"><span>{{t.signTitle}}</span><i></i></div>
      <div class="sign-line"><span>{{t.signature}}</span><i></i></div>
      <div class="sign-line"><span>{{t.signDate}}</span><i></i></div>
    </div>
  </section>

  <div class="spacer"></div>
  <footer class="footer">
    <div>{{doc.footerNote}}</div>
    <div class="ltr">{{business.name}}{{#if business.website}} · {{business.website}}{{/if}}</div>
  </footer>
</div>
`;

export interface BuiltinTemplate {
  key: string;
  kind: DocumentKind;
  name: string;
  html: string;
  css: string;
}

export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  { key: "classic-quotation", kind: "QUOTATION", name: "Classic quotation", html: SALES_HTML, css: BASE_CSS },
  { key: "classic-invoice", kind: "INVOICE", name: "Classic invoice", html: SALES_HTML, css: BASE_CSS },
  { key: "classic-contract", kind: "CONTRACT", name: "Classic contract", html: CONTRACT_HTML, css: CONTRACT_CSS },
];

export function builtinFor(kind: DocumentKind): BuiltinTemplate {
  return BUILTIN_TEMPLATES.find((t) => t.kind === kind)!;
}
