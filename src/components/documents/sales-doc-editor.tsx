"use client";

import {
  ArrowDown,
  ArrowUp,
  Building2,
  ChevronDown,
  ChevronUp,
  Copy,
  Languages,
  Package,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Field } from "~/components/shared/field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { computeLine, computeTotals } from "~/lib/documents/calc";
import { cycleLabel, LANGUAGE_NAMES } from "~/lib/documents/i18n";
import {
  type BillingCycle,
  BILLING_CYCLES,
  type DocLang,
  type DocLine,
  type DocSection,
  type DocTextField,
  type SalesDocInput,
  type SectionKind,
  type Translations,
} from "~/lib/documents/types";
import { minorUnitFactor } from "~/lib/money";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

import { LanguageSwitch } from "./doc-preview";

// ── state ────────────────────────────────────────────────────────────────────

export interface EditorLine extends Omit<DocLine, "startDate" | "endDate"> {
  key: string;
  startDate: string;
  endDate: string;
}

export interface EditorSection extends Omit<DocSection, "lines"> {
  key: string;
  lines: EditorLine[];
}

export interface SalesEditorState {
  companyId: string;
  contactId: string | null;
  projectId: string | null;
  contractId: string | null;
  issueDate: string;
  validUntil: string;
  dueDate: string;
  currencyCode: string;
  language: DocLang;
  taxEnabled: boolean;
  /** Number of branches; "" = not specified (per-branch prices print "/ branch"). */
  branchCount: string;
  /** Invoices: how payments are split ("" = contract's / default). */
  splitTemplateId: string | null;
  templateId: string | null;
  title: string;
  subtitle: string;
  subject: string;
  notes: string;
  terms: string;
  footerNote: string;
  internalNotes: string;
  translations: Translations<DocTextField>;
  sections: EditorSection[];
}

let keySeq = 0;
export const newKey = () => `k${Date.now().toString(36)}${(keySeq++).toString(36)}`;

export function blankLine(defaults: { taxEnabled: boolean; taxRatePct: number }): EditorLine {
  return {
    key: newKey(),
    productId: null,
    description: "",
    details: "",
    unit: "",
    quantity: 1,
    unitPriceMinor: 0,
    discountPct: 0,
    cycle: "ONE_TIME",
    intervalCount: 1,
    startDate: "",
    endDate: "",
    periodText: "",
    isIncluded: false,
    taxEnabled: defaults.taxEnabled,
    taxRatePct: defaults.taxRatePct,
    perBranch: false,
    translations: {},
  };
}

/** "" → null, else a whole number ≥ 1. */
export function parseBranchCount(value: string): number | null {
  const n = Math.round(Number(value));
  return value.trim() && Number.isFinite(n) && n >= 1 ? n : null;
}

export function blankSection(
  kind: SectionKind,
  defaults: { taxEnabled: boolean; taxRatePct: number },
): EditorSection {
  const line = blankLine(defaults);
  if (kind === "RECURRING") line.cycle = "MONTHLY";
  return {
    key: newKey(),
    kind,
    title: kind === "STANDARD" ? "" : null,
    description: "",
    optionRule: kind === "OPTIONAL" ? "ONE" : "ANY",
    translations: {},
    lines: [line],
  };
}

const toInput = (v: unknown) =>
  !v ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

/** Saved sections (from the API) → editor sections. */
export function sectionsToEditor(sections: DocSection[]): EditorSection[] {
  return sections.map((s) => ({
    ...s,
    key: newKey(),
    title: s.title,
    description: s.description ?? "",
    translations: s.translations ?? {},
    lines: s.lines.map((l) => ({
      ...l,
      key: newKey(),
      details: l.details ?? "",
      unit: l.unit ?? "",
      periodText: l.periodText ?? "",
      startDate: toInput(l.startDate),
      endDate: toInput(l.endDate),
      perBranch: l.perBranch ?? false,
      translations: l.translations ?? {},
    })),
  }));
}

const orNull = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

/** Editor sections → the API payload (drops empty lines). */
export function editorToSections(sections: EditorSection[]) {
  return sections
    .map((s) => ({
      kind: s.kind,
      title: s.title === null ? null : orNull(s.title) ?? "",
      description: orNull(s.description),
      optionRule: s.optionRule,
      translations: s.translations ?? {},
      lines: s.lines
        .filter((l) => l.description.trim())
        .map((l) => ({
          productId: l.productId ?? null,
          description: l.description.trim(),
          details: orNull(l.details),
          unit: orNull(l.unit),
          quantity: l.quantity,
          unitPriceMinor: l.unitPriceMinor,
          discountPct: l.discountPct,
          cycle: l.cycle,
          intervalCount: l.intervalCount,
          startDate: l.startDate ? new Date(`${l.startDate}T00:00:00Z`) : null,
          endDate: l.endDate ? new Date(`${l.endDate}T00:00:00Z`) : null,
          periodText: orNull(l.periodText),
          isIncluded: l.isIncluded,
          taxEnabled: l.taxEnabled,
          taxRatePct: l.taxRatePct,
          perBranch: l.perBranch ?? false,
          translations: l.translations ?? {},
        })),
    }))
    .filter((s) => s.lines.length > 0);
}

/** Header text fields for the API (empty → null). */
export function editorText(state: SalesEditorState) {
  return {
    title: orNull(state.title),
    subtitle: orNull(state.subtitle),
    subject: orNull(state.subject),
    notes: orNull(state.notes),
    terms: orNull(state.terms),
    footerNote: orNull(state.footerNote),
    internalNotes: orNull(state.internalNotes),
    translations: state.translations,
  };
}

/** Editor state → printable input for the live preview. */
export function editorToDocInput(
  kind: "QUOTATION" | "INVOICE",
  state: SalesEditorState,
  extra: {
    number: string;
    status?: string;
    client: SalesDocInput["client"];
    paidMinor?: number;
    quotationNumber?: string | null;
  },
): SalesDocInput {
  return {
    kind,
    number: extra.number,
    status: extra.status,
    issueDate: state.issueDate,
    validUntil: kind === "QUOTATION" ? state.validUntil || null : null,
    dueDate: kind === "INVOICE" ? state.dueDate || null : null,
    currencyCode: state.currencyCode || "USD",
    taxEnabled: state.taxEnabled,
    branchCount: parseBranchCount(state.branchCount),
    title: state.title,
    subtitle: state.subtitle,
    subject: state.subject,
    notes: state.notes,
    terms: state.terms,
    footerNote: state.footerNote,
    translations: state.translations,
    sections: state.sections as unknown as DocSection[],
    client: extra.client,
    paidMinor: extra.paidMinor,
    quotationNumber: extra.quotationNumber,
  };
}

// ── small inputs ─────────────────────────────────────────────────────────────

/** Number input that keeps what is typed ("12.", "") until it parses. */
function NumberInput({
  value,
  onValueChange,
  step = 0.01,
  min = 0,
  max,
  className,
  ...rest
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: number;
  onValueChange: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((t) => (Number(t) === value ? t : String(value)));
  }, [value]);
  return (
    <Input
      type="number"
      inputMode="decimal"
      step={step}
      min={min}
      max={max}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n)) onValueChange(n);
        else if (e.target.value === "") onValueChange(0);
      }}
      className={cn("tabular-nums", className)}
      {...rest}
    />
  );
}

type LowerLang = "en" | "tr" | "ar";

function useTranslatable(baseLang: DocLang, editLang: DocLang) {
  const translating = baseLang !== editLang;
  const key = editLang.toLowerCase() as LowerLang;
  function read<F extends string>(
    base: string | null | undefined,
    translations: Translations<F> | null | undefined,
    field: F,
  ) {
    return translating ? (translations?.[key]?.[field] ?? "") : (base ?? "");
  }
  function write<F extends string, T extends { translations?: Translations<F> | null }>(
    obj: T,
    field: F,
    value: string,
    baseKey?: keyof T,
  ): T {
    if (!translating) return { ...obj, [baseKey ?? field]: value };
    const tr = { ...(obj.translations ?? {}) } as Translations<F>;
    tr[key] = { ...(tr[key] ?? {}), [field]: value } as Partial<Record<F, string>>;
    return { ...obj, translations: tr };
  }
  return { translating, read, write };
}

const CYCLE_OPTIONS: BillingCycle[] = [...BILLING_CYCLES];

const SECTION_KIND_LABEL: Record<SectionKind, string> = {
  STANDARD: "Priced items (count in total)",
  RECURRING: "Recurring charges (listed, not totalled)",
  OPTIONAL: "Optional extras",
};

// ── the editor ───────────────────────────────────────────────────────────────

export function SalesDocEditor({
  kind,
  state,
  onChange,
  readOnly,
  number,
}: {
  kind: "QUOTATION" | "INVOICE";
  state: SalesEditorState;
  onChange: (next: SalesEditorState) => void;
  readOnly?: boolean;
  number?: string;
}) {
  const { data: settings } = api.settings.get.useQuery();
  const { data: companies } = api.company.list.useQuery({});
  const { data: contacts } = api.contact.listByCompany.useQuery(state.companyId, {
    enabled: Boolean(state.companyId),
  });
  const { data: projects } = api.project.list.useQuery(
    { companyId: state.companyId },
    { enabled: Boolean(state.companyId) },
  );
  const { data: products } = api.product.list.useQuery({ activeOnly: true });
  const { data: templates } = api.document.templates.useQuery({ kind });

  const [editLang, setEditLang] = useState<DocLang>(state.language);
  useEffect(() => setEditLang(state.language), [state.language]);
  const tr = useTranslatable(state.language, editLang);

  const factor = minorUnitFactor(state.currencyCode || "USD");
  const lineDefaults = {
    taxEnabled: settings?.taxEnabledByDefault ?? true,
    taxRatePct: settings?.defaultTaxRatePct ?? 20,
  };
  const [bulkRate, setBulkRate] = useState<number | null>(null);

  const branchCount = parseBranchCount(state.branchCount);
  const hasPerBranch = state.sections.some((s) => s.lines.some((l) => l.perBranch));
  const totals = useMemo(
    () => computeTotals(state.sections as unknown as DocSection[], state.taxEnabled, branchCount),
    [state.sections, state.taxEnabled, branchCount],
  );
  // Without a branch count: what one branch adds (priced for 2 minus for 1).
  const perBranchTotal = useMemo(
    () =>
      totals.branchesOpen
        ? computeTotals(state.sections as unknown as DocSection[], state.taxEnabled, 2).totalMinor -
          totals.totalMinor
        : 0,
    [totals, state.sections, state.taxEnabled],
  );
  const { data: splitTemplates } = api.split.templates.useQuery(undefined, {
    enabled: kind === "INVOICE",
  });
  const fmt = (minor: number) =>
    new Intl.NumberFormat(settings?.locale ?? "en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: factor === 1 ? 0 : 2,
    }).format(minor / factor);

  const set = <K extends keyof SalesEditorState>(key: K, value: SalesEditorState[K]) =>
    onChange({ ...state, [key]: value });

  function setSection(index: number, next: EditorSection) {
    onChange({ ...state, sections: state.sections.map((s, i) => (i === index ? next : s)) });
  }
  function moveSection(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= state.sections.length) return;
    const sections = [...state.sections];
    [sections[index], sections[target]] = [sections[target]!, sections[index]!];
    onChange({ ...state, sections });
  }

  const docText = (field: DocTextField) =>
    tr.read(state[field as keyof SalesEditorState] as string, state.translations, field);
  const setDocText = (field: DocTextField, value: string) => {
    if (!tr.translating) return set(field as keyof SalesEditorState, value as never);
    const key = editLang.toLowerCase() as LowerLang;
    onChange({
      ...state,
      translations: {
        ...state.translations,
        [key]: { ...(state.translations[key] ?? {}), [field]: value },
      },
    });
  };
  const basePlaceholder = (base: string | null | undefined, fallback = "") =>
    tr.translating ? (base ? `${LANGUAGE_NAMES[state.language]}: ${base}` : fallback) : fallback;

  return (
    <fieldset disabled={readOnly} className="min-w-0 space-y-4">
      {/* ── client & dates ── */}
      <section className="glass-card p-4 sm:p-5" aria-label="Client and dates">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Field id="docCompany" label="Client company" required>
              <Select
                value={state.companyId}
                onValueChange={(v) => {
                  const company = companies?.find((c) => c.id === v);
                  onChange({
                    ...state,
                    companyId: v,
                    contactId: null,
                    projectId: null,
                    currencyCode: company?.currencyCode ?? state.currencyCode,
                  });
                }}
              >
                <SelectTrigger id="docCompany">
                  <SelectValue placeholder="Select a company…" />
                </SelectTrigger>
                <SelectContent>
                  {companies?.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field id="docContact" label="Attention (contact)">
            <Select
              value={state.contactId ?? "none"}
              onValueChange={(v) => set("contactId", v === "none" ? null : v)}
            >
              <SelectTrigger id="docContact">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No contact</SelectItem>
                {contacts?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="docProject" label="Project">
            <Select
              value={state.projectId ?? "none"}
              onValueChange={(v) => set("projectId", v === "none" ? null : v)}
            >
              <SelectTrigger id="docProject">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No project</SelectItem>
                {projects?.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field id="docIssue" label="Date" required>
            <Input
              id="docIssue"
              type="date"
              value={state.issueDate}
              onChange={(e) => set("issueDate", e.target.value)}
            />
          </Field>
          {kind === "QUOTATION" ? (
            <Field id="docValid" label="Valid until">
              <Input
                id="docValid"
                type="date"
                value={state.validUntil}
                onChange={(e) => set("validUntil", e.target.value)}
              />
            </Field>
          ) : (
            <Field id="docDue" label="Due date">
              <Input
                id="docDue"
                type="date"
                value={state.dueDate}
                onChange={(e) => set("dueDate", e.target.value)}
              />
            </Field>
          )}
          <Field id="docCurrency" label="Currency" hint="ISO code: SAR, TRY, USD…">
            <Input
              id="docCurrency"
              maxLength={3}
              value={state.currencyCode}
              onChange={(e) => set("currencyCode", e.target.value.toUpperCase())}
            />
          </Field>
          <Field id="docLanguage" label="Document language">
            <Select value={state.language} onValueChange={(v) => set("language", v as DocLang)}>
              <SelectTrigger id="docLanguage">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["EN", "TR", "AR"] as const).map((l) => (
                  <SelectItem key={l} value={l}>
                    {LANGUAGE_NAMES[l]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            id="docBranches"
            label="Branches"
            hint={
              hasPerBranch
                ? branchCount
                  ? `Per-branch lines are charged × ${branchCount}.`
                  : "Empty: per-branch lines print as “… / branch”."
                : "Mark a line “per branch” to price it by branch."
            }
          >
            <Input
              id="docBranches"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              placeholder="Not specified"
              value={state.branchCount}
              onChange={(e) => set("branchCount", e.target.value)}
            />
          </Field>
          {kind === "INVOICE" ? (
            <Field id="docSplit" label="Payment split" hint="How money received for this invoice is shared.">
              <Select
                value={state.splitTemplateId ?? "auto"}
                onValueChange={(v) => set("splitTemplateId", v === "auto" ? null : v)}
              >
                <SelectTrigger id="docSplit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Contract&apos;s or default split</SelectItem>
                  {splitTemplates?.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <div className="sm:col-span-2">
            <Field id="docTemplate" label="Layout">
              <Select
                value={state.templateId ?? "default"}
                onValueChange={(v) => set("templateId", v === "default" ? null : v)}
              >
                <SelectTrigger id="docTemplate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Default layout</SelectItem>
                  {templates?.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                      {t.isDefault ? " (default)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </div>
      </section>

      {/* ── writing language ── */}
      <div className="glass-card sticky top-16 z-10 flex flex-wrap items-center gap-3 px-4 py-2.5">
        <Languages aria-hidden className="size-4 text-icon-subtle" />
        <span className="text-sm text-ink-secondary">Writing in</span>
        <LanguageSwitch value={editLang} onChange={setEditLang} label="Writing language" />
        <span className="text-sm text-ink-subtle">
          {tr.translating
            ? `Translating into ${LANGUAGE_NAMES[editLang]} — empty fields print the ${LANGUAGE_NAMES[state.language]} text.`
            : `${LANGUAGE_NAMES[state.language]} is this document's main language. Switch to add translations.`}
        </span>
      </div>

      {/* ── heading ── */}
      <section className="glass-card grid gap-4 p-4 sm:grid-cols-2 sm:p-5" aria-label="Heading">
        <Field id="docTitle" label="Heading" hint={`Empty prints "${kind === "QUOTATION" ? "Quotation" : "Invoice"}" in the document's language.`}>
          <Input
            id="docTitle"
            dir="auto"
            value={docText("title")}
            placeholder={basePlaceholder(state.title)}
            onChange={(e) => setDocText("title", e.target.value)}
          />
        </Field>
        <Field id="docSubtitle" label="Subtitle">
          <Input
            id="docSubtitle"
            dir="auto"
            value={docText("subtitle")}
            placeholder={basePlaceholder(state.subtitle, "Option 1: one-time payment with warranty")}
            onChange={(e) => setDocText("subtitle", e.target.value)}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field id="docSubject" label="Subject">
            <Input
              id="docSubject"
              dir="auto"
              value={docText("subject")}
              placeholder={basePlaceholder(state.subject, "What this is about")}
              onChange={(e) => setDocText("subject", e.target.value)}
            />
          </Field>
        </div>
      </section>

      {/* ── KDV ── */}
      <section className="glass-card flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-5" aria-label="KDV">
        <label className="flex items-center gap-2.5 text-md font-medium text-ink">
          <Switch checked={state.taxEnabled} onCheckedChange={(v) => set("taxEnabled", v)} />
          Charge KDV (VAT)
        </label>
        {state.taxEnabled ? (
          <div className="flex items-center gap-2 text-sm text-ink-secondary">
            Set every line to
            <NumberInput
              aria-label="KDV rate for all lines"
              value={bulkRate ?? lineDefaults.taxRatePct}
              onValueChange={setBulkRate}
              step={1}
              max={100}
              className="h-8 w-20"
            />
            %
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const rate = bulkRate ?? lineDefaults.taxRatePct;
                onChange({
                  ...state,
                  sections: state.sections.map((s) => ({
                    ...s,
                    lines: s.lines.map((l) => ({ ...l, taxEnabled: rate > 0, taxRatePct: rate })),
                  })),
                });
              }}
            >
              Apply
            </Button>
            <span className="text-ink-subtle">Each line can still have its own rate or none.</span>
          </div>
        ) : (
          <span className="text-sm text-ink-subtle">No KDV is charged on this document.</span>
        )}
      </section>

      {/* ── sections ── */}
      {state.sections.map((section, si) => (
        <SectionEditor
          key={section.key}
          section={section}
          index={si}
          count={state.sections.length}
          factor={factor}
          currency={state.currencyCode}
          docTaxEnabled={state.taxEnabled}
          branchCount={branchCount}
          lineDefaults={lineDefaults}
          products={products ?? []}
          lang={editLang}
          baseLang={state.language}
          fmt={fmt}
          onChange={(next) => setSection(si, next)}
          onMove={(d) => moveSection(si, d)}
          onRemove={() =>
            onChange({ ...state, sections: state.sections.filter((_, i) => i !== si) })
          }
          onDuplicate={() => {
            const copy: EditorSection = {
              ...section,
              key: newKey(),
              lines: section.lines.map((l) => ({ ...l, key: newKey() })),
            };
            const sections = [...state.sections];
            sections.splice(si + 1, 0, copy);
            onChange({ ...state, sections });
          }}
        />
      ))}

      <div className="flex flex-wrap gap-2">
        {(["STANDARD", "RECURRING", "OPTIONAL"] as const).map((k) => (
          <Button
            key={k}
            variant="secondary"
            size="sm"
            onClick={() =>
              onChange({ ...state, sections: [...state.sections, blankSection(k, lineDefaults)] })
            }
          >
            <Plus aria-hidden />
            {k === "STANDARD" ? "Priced section" : k === "RECURRING" ? "Recurring section" : "Optional extras"}
          </Button>
        ))}
      </div>

      {/* ── totals ── */}
      <section className="glass-card p-4 sm:p-5" aria-label="Totals">
        <dl className="ms-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-md">
          <dt className="text-ink-secondary">Subtotal</dt>
          <dd className="text-end tabular-nums text-ink">{fmt(totals.subtotalMinor)}</dd>
          {totals.discountMinor > 0 ? (
            <>
              <dt className="text-ink-subtle text-sm">incl. discounts</dt>
              <dd className="text-end text-sm tabular-nums text-ink-subtle">−{fmt(totals.discountMinor)}</dd>
            </>
          ) : null}
          {totals.taxes.map((t) => (
            <FragmentRow key={t.ratePct} label={`KDV ${t.ratePct}% on ${fmt(t.baseMinor)}`} value={fmt(t.taxMinor)} />
          ))}
          <dt className="border-t border-line pt-2 font-semibold text-ink">
            Total ({state.currencyCode})
          </dt>
          <dd className="border-t border-line pt-2 text-end text-lg font-semibold tabular-nums text-ink">
            {totals.branchesOpen ? (
              <>
                {totals.totalMinor - perBranchTotal !== 0 ? `${fmt(totals.totalMinor - perBranchTotal)} + ` : ""}
                {fmt(perBranchTotal)} <span className="text-sm font-normal text-ink-subtle">/ branch</span>
              </>
            ) : (
              fmt(totals.totalMinor)
            )}
          </dd>
          {totals.branchesOpen ? (
            <dd className="col-span-2 text-end text-sm text-ink-subtle">
              Subtotal and KDV above are for one branch. Set the number of branches to total it.
            </dd>
          ) : branchCount && hasPerBranch ? (
            <dd className="col-span-2 text-end text-sm text-ink-subtle">For {branchCount} branches.</dd>
          ) : null}
          {totals.recurring.map((r) => (
            <FragmentRow
              key={`${r.cycle}${r.intervalCount}`}
              label={`Recurring · ${cycleLabel(r.cycle, r.intervalCount, "EN")}${r.perBranch ? " per branch" : ""}`}
              value={fmt(r.totalMinor)}
              muted
            />
          ))}
          {totals.optionalMinor > 0 ? (
            <FragmentRow label="Optional extras (not in total)" value={fmt(totals.optionalMinor)} muted />
          ) : null}
        </dl>
      </section>

      {/* ── closing text ── */}
      <section className="glass-card grid gap-4 p-4 sm:grid-cols-2 sm:p-5" aria-label="Notes and terms">
        <Field id="docNotes" label="Notes (printed)">
          <Textarea
            id="docNotes"
            dir="auto"
            rows={3}
            value={docText("notes")}
            placeholder={basePlaceholder(state.notes)}
            onChange={(e) => setDocText("notes", e.target.value)}
          />
        </Field>
        <Field id="docTerms" label="Terms & conditions (printed)">
          <Textarea
            id="docTerms"
            dir="auto"
            rows={3}
            value={docText("terms")}
            placeholder={basePlaceholder(state.terms)}
            onChange={(e) => setDocText("terms", e.target.value)}
          />
        </Field>
        <Field id="docFooter" label="Footer note" hint='Empty prints "All prices are in …" for the currency.'>
          <Input
            id="docFooter"
            dir="auto"
            value={docText("footerNote")}
            placeholder={basePlaceholder(state.footerNote)}
            onChange={(e) => setDocText("footerNote", e.target.value)}
          />
        </Field>
        <Field id="docInternal" label="Internal notes (never printed)">
          <Textarea
            id="docInternal"
            rows={2}
            value={state.internalNotes}
            onChange={(e) => set("internalNotes", e.target.value)}
          />
        </Field>
      </section>
      {number ? <p className="text-sm text-ink-subtle">Number: {number}</p> : null}
    </fieldset>
  );
}

function FragmentRow({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <>
      <dt className={cn("text-sm", muted ? "text-ink-subtle" : "text-ink-secondary")}>{label}</dt>
      <dd className={cn("text-end text-sm tabular-nums", muted ? "text-ink-subtle" : "text-ink")}>
        {value}
      </dd>
    </>
  );
}

// ── section ──────────────────────────────────────────────────────────────────

type Product = {
  id: string;
  name: string;
  description: string | null;
  unitPriceMinor: number;
  taxRatePct: number;
  currencyCode: string | null;
};

function SectionEditor({
  section,
  index,
  count,
  factor,
  currency,
  docTaxEnabled,
  branchCount,
  lineDefaults,
  products,
  lang,
  baseLang,
  fmt,
  onChange,
  onMove,
  onRemove,
  onDuplicate,
}: {
  section: EditorSection;
  index: number;
  count: number;
  factor: number;
  currency: string;
  docTaxEnabled: boolean;
  branchCount: number | null;
  lineDefaults: { taxEnabled: boolean; taxRatePct: number };
  products: Product[];
  lang: DocLang;
  baseLang: DocLang;
  fmt: (minor: number) => string;
  onChange: (next: EditorSection) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  onDuplicate: () => void;
}) {
  const tr = useTranslatable(baseLang, lang);
  const titleValue = tr.read(section.title, section.translations, "title");
  const setLine = (li: number, next: EditorLine) =>
    onChange({ ...section, lines: section.lines.map((l, i) => (i === li ? next : l)) });
  const moveLine = (li: number, delta: number) => {
    const target = li + delta;
    if (target < 0 || target >= section.lines.length) return;
    const lines = [...section.lines];
    [lines[li], lines[target]] = [lines[target]!, lines[li]!];
    onChange({ ...section, lines });
  };

  return (
    <section
      className={cn(
        "glass-card p-4 sm:p-5",
        section.kind === "RECURRING" && "border-s-4 border-s-[var(--color-status-info,#3b82f6)]",
        section.kind === "OPTIONAL" && "border-s-4 border-s-[var(--color-status-warning,#f59e0b)]",
      )}
      aria-label={`Section ${index + 1}`}
    >
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-64">
          <Field id={`secKind${section.key}`} label={`Section ${index + 1}`}>
            <Select
              value={section.kind}
              onValueChange={(v) =>
                onChange({
                  ...section,
                  kind: v as SectionKind,
                  optionRule: v === "OPTIONAL" ? section.optionRule : "ANY",
                })
              }
            >
              <SelectTrigger id={`secKind${section.key}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["STANDARD", "RECURRING", "OPTIONAL"] as const).map((k) => (
                  <SelectItem key={k} value={k}>
                    {SECTION_KIND_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="min-w-48 flex-1">
          <Field
            id={`secTitle${section.key}`}
            label="Section title"
            hint={
              section.kind !== "STANDARD" && section.title === null
                ? "Empty uses the standard title, e.g. “Optional services”."
                : undefined
            }
          >
            <Input
              id={`secTitle${section.key}`}
              dir="auto"
              value={titleValue}
              placeholder={
                tr.translating && section.title
                  ? section.title
                  : section.kind === "STANDARD"
                    ? "Optional — e.g. Development"
                    : section.kind === "RECURRING"
                      ? "Recurring charges"
                      : "Optional services"
              }
              onChange={(e) => {
                const v = e.target.value;
                onChange(
                  tr.translating
                    ? tr.write(section, "title", v)
                    : { ...section, title: v === "" && section.kind !== "STANDARD" ? null : v },
                );
              }}
            />
          </Field>
        </div>
        {section.kind === "OPTIONAL" ? (
          <div className="w-full sm:w-60">
            <Field id={`secRule${section.key}`} label="Client may choose">
              <Select
                value={section.optionRule}
                onValueChange={(v) => onChange({ ...section, optionRule: v as "ANY" | "ONE" })}
              >
                <SelectTrigger id={`secRule${section.key}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ONE">One option or none</SelectItem>
                  <SelectItem value="ANY">Any combination</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
        ) : null}
        <div className="ms-auto flex gap-1">
          <Button variant="ghost" size="iconSm" aria-label="Move section up" disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp aria-hidden />
          </Button>
          <Button variant="ghost" size="iconSm" aria-label="Move section down" disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown aria-hidden />
          </Button>
          <Button variant="ghost" size="iconSm" aria-label="Duplicate section" onClick={onDuplicate}>
            <Copy aria-hidden />
          </Button>
          <Button variant="ghost" size="iconSm" aria-label="Delete section" disabled={count === 1} onClick={onRemove}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      </div>

      <Textarea
        aria-label="Section description"
        dir="auto"
        rows={1}
        className="mb-3 min-h-9"
        placeholder={
          tr.translating && section.description
            ? section.description
            : "Section description (optional, printed under the title)"
        }
        value={tr.read(section.description, section.translations, "description")}
        onChange={(e) => onChange(tr.write(section, "description", e.target.value))}
      />

      <div className="hidden grid-cols-[1.75rem_minmax(0,1fr)_4.5rem_7rem_10rem_6.5rem_7rem_5.5rem] gap-2 px-1 pb-1.5 text-xs font-medium text-ink-subtle lg:grid">
        <span>#</span>
        <span>Description</span>
        <span className="text-end">Qty</span>
        <span className="text-end">Unit price</span>
        <span>Billing</span>
        <span>KDV</span>
        <span className="text-end">Amount</span>
        <span />
      </div>
      <ol className="space-y-2">
        {section.lines.map((line, li) => (
          <LineEditor
            key={line.key}
            line={line}
            marker={section.kind === "OPTIONAL" ? String.fromCharCode(97 + li) : String(li + 1)}
            factor={factor}
            currency={currency}
            docTaxEnabled={docTaxEnabled}
            branchCount={branchCount}
            lang={lang}
            baseLang={baseLang}
            fmt={fmt}
            first={li === 0}
            last={li === section.lines.length - 1}
            onChange={(next) => setLine(li, next)}
            onMove={(d) => moveLine(li, d)}
            onRemove={() =>
              onChange({ ...section, lines: section.lines.filter((_, i) => i !== li) })
            }
          />
        ))}
      </ol>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const line = blankLine(lineDefaults);
            if (section.kind === "RECURRING") line.cycle = "MONTHLY";
            onChange({ ...section, lines: [...section.lines, line] });
          }}
        >
          <Plus aria-hidden />
          Add line
        </Button>
        {products.length ? (
          <Select
            value=""
            onValueChange={(id) => {
              const p = products.find((x) => x.id === id);
              if (!p) return;
              const line: EditorLine = {
                ...blankLine(lineDefaults),
                productId: p.id,
                description: p.name,
                details: p.description ?? "",
                unitPriceMinor: p.unitPriceMinor,
                taxEnabled: p.taxRatePct > 0,
                taxRatePct: p.taxRatePct > 0 ? p.taxRatePct : lineDefaults.taxRatePct,
              };
              onChange({
                ...section,
                lines: [...section.lines.filter((l) => l.description.trim() || l.unitPriceMinor), line],
              });
            }}
          >
            <SelectTrigger aria-label="Add from product catalog" className="h-8 w-56">
              <Package aria-hidden className="size-4 text-icon-subtle" />
              <SelectValue placeholder="Add from products…" />
            </SelectTrigger>
            <SelectContent>
              {products.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name} · {fmt(p.unitPriceMinor)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>
    </section>
  );
}

// ── line ─────────────────────────────────────────────────────────────────────

const CYCLE_SHORT: Record<BillingCycle, string> = {
  ONE_TIME: "One-time",
  DAILY: "Daily",
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  SEMI_ANNUAL: "Every 6 months",
  YEARLY: "Yearly",
  EVERY_N_MONTHS: "Every N months",
  ON_DEMAND: "On demand / per unit",
};

function LineEditor({
  line,
  marker,
  factor,
  currency,
  docTaxEnabled,
  branchCount,
  lang,
  baseLang,
  fmt,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  line: EditorLine;
  marker: string;
  factor: number;
  currency: string;
  docTaxEnabled: boolean;
  branchCount: number | null;
  lang: DocLang;
  baseLang: DocLang;
  fmt: (minor: number) => string;
  first: boolean;
  last: boolean;
  onChange: (next: EditorLine) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const tr = useTranslatable(baseLang, lang);
  const hasExtras = Boolean(
    line.details || line.unit || line.discountPct || line.startDate || line.endDate || line.periodText || line.isIncluded,
  );
  const [open, setOpen] = useState(hasExtras);
  const amounts = computeLine(line, docTaxEnabled, branchCount);
  const text = (field: "description" | "details" | "unit" | "periodText") =>
    tr.read(line[field], line.translations, field);
  const setText = (field: "description" | "details" | "unit" | "periodText", value: string) =>
    onChange(tr.write(line, field, value));
  const placeholder = (field: "description" | "details" | "unit" | "periodText", fallback: string) =>
    tr.translating && line[field] ? String(line[field]) : fallback;

  return (
    <li className="rounded-md border border-line-glass-subtle bg-surface-raised/40 p-2">
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2 lg:grid-cols-[1.75rem_minmax(0,1fr)_4.5rem_7rem_10rem_6.5rem_7rem_5.5rem] lg:items-center">
        <span className="pt-2 text-center text-sm text-ink-subtle lg:pt-0">{marker}</span>
        <Input
          aria-label={`Line ${marker} description`}
          dir="auto"
          value={text("description")}
          placeholder={placeholder("description", "Description")}
          onChange={(e) => setText("description", e.target.value)}
        />
        <div className="col-span-2 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:contents">
          <NumberInput
            aria-label={`Line ${marker} quantity`}
            value={line.quantity}
            onValueChange={(v) => onChange({ ...line, quantity: v })}
            step={0.5}
            className="text-end"
          />
          <NumberInput
            aria-label={`Line ${marker} unit price (${currency})`}
            value={line.unitPriceMinor / factor}
            onValueChange={(v) => onChange({ ...line, unitPriceMinor: Math.round(v * factor) })}
            step={factor === 1 ? 1 : 0.01}
            className="text-end"
            disabled={line.isIncluded}
          />
          <Select
            value={line.cycle}
            onValueChange={(v) =>
              onChange({
                ...line,
                cycle: v as BillingCycle,
                intervalCount: v === "EVERY_N_MONTHS" ? Math.max(line.intervalCount, 2) : 1,
              })
            }
          >
            <SelectTrigger aria-label={`Line ${marker} billing`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CYCLE_OPTIONS.map((c) => (
                <SelectItem key={c} value={c}>
                  {CYCLE_SHORT[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1.5">
            <Switch
              aria-label={`Line ${marker} charges KDV`}
              checked={line.taxEnabled}
              disabled={!docTaxEnabled || line.isIncluded}
              onCheckedChange={(v) => onChange({ ...line, taxEnabled: v })}
            />
            <NumberInput
              aria-label={`Line ${marker} KDV rate`}
              value={line.taxRatePct}
              onValueChange={(v) => onChange({ ...line, taxRatePct: v })}
              step={1}
              max={100}
              className="h-8 w-14 px-2 text-end"
              disabled={!docTaxEnabled || !line.taxEnabled || line.isIncluded}
            />
          </div>
        </div>
        <div className="col-span-2 flex items-center justify-between gap-1 lg:col-span-2 lg:contents">
          <div className="text-end text-md font-medium tabular-nums text-ink">
            {line.isIncluded ? (
              <Badge variant="success">Included</Badge>
            ) : (
              <>
                {fmt(amounts.netMinor)}
                {line.perBranch ? (
                  <span className="text-xs font-normal text-ink-subtle">
                    {branchCount ? ` ×${branchCount}` : " / branch"}
                  </span>
                ) : null}
                {amounts.taxMinor ? (
                  <div className="text-xs font-normal text-ink-subtle">+{fmt(amounts.taxMinor)} KDV</div>
                ) : null}
              </>
            )}
          </div>
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="iconSm"
              aria-label="Price per branch"
              title={line.perBranch ? "Priced per branch — click for a fixed price" : "Price per branch"}
              aria-pressed={Boolean(line.perBranch)}
              className={cn(line.perBranch && "bg-primary/15 text-ink")}
              onClick={() => onChange({ ...line, perBranch: !line.perBranch })}
            >
              <Building2 aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              aria-label={open ? "Hide line details" : "More line options"}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            </Button>
            <Button variant="ghost" size="iconSm" aria-label="Remove line" onClick={onRemove}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        </div>
      </div>

      {open ? (
        <div className="mt-2 grid gap-3 border-t border-line-glass-subtle pt-3 sm:grid-cols-2 lg:ms-9 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-4">
            <Textarea
              aria-label={`Line ${marker} details`}
              dir="auto"
              rows={2}
              value={text("details") ?? ""}
              placeholder={placeholder("details", "Details printed under the description (optional)")}
              onChange={(e) => setText("details", e.target.value)}
            />
          </div>
          <Field id={`unit${line.key}`} label="Unit" hint='Prints "75 / hour" for on-demand lines'>
            <Input
              id={`unit${line.key}`}
              dir="auto"
              value={text("unit") ?? ""}
              placeholder={placeholder("unit", "hour, license, user…")}
              onChange={(e) => setText("unit", e.target.value)}
            />
          </Field>
          <Field id={`disc${line.key}`} label="Discount %">
            <NumberInput
              id={`disc${line.key}`}
              value={line.discountPct}
              onValueChange={(v) => onChange({ ...line, discountPct: Math.min(100, v) })}
              step={1}
              max={100}
            />
          </Field>
          {line.cycle === "EVERY_N_MONTHS" ? (
            <Field id={`int${line.key}`} label="Every … months">
              <NumberInput
                id={`int${line.key}`}
                value={line.intervalCount}
                onValueChange={(v) => onChange({ ...line, intervalCount: Math.max(1, Math.round(v)) })}
                step={1}
                min={1}
              />
            </Field>
          ) : null}
          <Field id={`start${line.key}`} label={line.cycle === "ONE_TIME" ? "Period from" : "Starting"}>
            <Input
              id={`start${line.key}`}
              type="date"
              value={line.startDate}
              onChange={(e) => onChange({ ...line, startDate: e.target.value })}
            />
          </Field>
          {line.cycle === "ONE_TIME" ? (
            <Field id={`end${line.key}`} label="Period to">
              <Input
                id={`end${line.key}`}
                type="date"
                value={line.endDate}
                onChange={(e) => onChange({ ...line, endDate: e.target.value })}
              />
            </Field>
          ) : null}
          <div className="sm:col-span-2">
            <Field id={`period${line.key}`} label="Period text (overrides the generated one)">
              <Input
                id={`period${line.key}`}
                dir="auto"
                value={text("periodText") ?? ""}
                placeholder={placeholder("periodText", "e.g. 1 January – 31 December 2027")}
                onChange={(e) => setText("periodText", e.target.value)}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2.5 self-end pb-2 text-md text-ink">
            <Switch
              checked={Boolean(line.perBranch)}
              onCheckedChange={(v) => onChange({ ...line, perBranch: v })}
            />
            Price per branch
          </label>
          <label className="flex items-center gap-2.5 self-end pb-2 text-md text-ink">
            <Switch
              checked={line.isIncluded}
              onCheckedChange={(v) => onChange({ ...line, isIncluded: v })}
            />
            Included (no charge)
          </label>
          <div className="flex items-end justify-end gap-1 pb-1 lg:col-span-1">
            <Button variant="ghost" size="iconSm" aria-label="Move line up" disabled={first} onClick={() => onMove(-1)}>
              <ArrowUp aria-hidden />
            </Button>
            <Button variant="ghost" size="iconSm" aria-label="Move line down" disabled={last} onClick={() => onMove(1)}>
              <ArrowDown aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
