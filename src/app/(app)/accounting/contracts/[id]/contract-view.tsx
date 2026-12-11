"use client";

import { MoreHorizontal, Save, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { ContractBillingPanel } from "~/components/accounting/contract-billing";
import { DocWorkspace } from "~/components/documents/doc-workspace";
import { LanguageSwitch } from "~/components/documents/doc-preview";
import { CONTRACT_BADGE } from "~/components/documents/status";
import { useRenderedDocument } from "~/components/documents/use-rendered-document";
import { Field } from "~/components/shared/field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Textarea } from "~/components/ui/textarea";
import { toast } from "~/components/ui/toast";
import { DEFAULT_CLAUSES } from "~/lib/documents/contract-clauses";
import { LANGUAGE_NAMES } from "~/lib/documents/i18n";
import { type ContractDocInput, type DocLang, type Translations } from "~/lib/documents/types";
import { contractStatuses } from "~/schemas/contract";
import { api } from "~/trpc/react";

type Status = (typeof contractStatuses)[number];

interface ContractState {
  title: string;
  number: string;
  status: Status;
  language: DocLang;
  startDate: string;
  endDate: string;
  signedAt: string;
  quotationId: string | null;
  templateId: string | null;
  body: string;
  translations: Translations<"title" | "body">;
}

const dateInput = (d: Date | string | null | undefined) =>
  !d ? "" : (d instanceof Date ? d.toISOString() : d).slice(0, 10);
const utcDate = (s: string) => (s ? new Date(`${s}T00:00:00Z`) : null);
const langKey = (l: DocLang) => l.toLowerCase() as "en" | "tr" | "ar";

export function ContractView({ id }: { id: string }) {
  const router = useRouter();
  const utils = api.useUtils();
  const { data: saved, isLoading } = api.contract.byId.useQuery(id);
  const { data: kit } = api.document.kit.useQuery({ kind: "CONTRACT", id }, { staleTime: 30_000 });
  const { data: quotations } = api.quotation.list.useQuery(
    { companyId: saved?.companyId },
    { enabled: Boolean(saved?.companyId) },
  );
  const { data: templates } = api.document.templates.useQuery({ kind: "CONTRACT" });

  const [state, setState] = useState<ContractState | null>(null);
  const baseline = useRef("");
  const [writing, setWriting] = useState<DocLang>("EN");
  const [previewLang, setPreviewLang] = useState<DocLang | null>(null);

  useEffect(() => {
    if (!saved) return;
    const s: ContractState = {
      title: saved.title,
      number: saved.number ?? "",
      status: saved.status as Status,
      language: (saved.language ?? "EN") as DocLang,
      startDate: dateInput(saved.startDate),
      endDate: dateInput(saved.endDate),
      signedAt: dateInput(saved.signedAt),
      quotationId: saved.quotationId,
      templateId: saved.templateId,
      body: saved.body ?? "",
      translations: (saved.translations ?? {}) as Translations<"title" | "body">,
    };
    setState(s);
    setWriting(s.language);
    baseline.current = JSON.stringify(s);
  }, [saved]);

  const dirty = state ? JSON.stringify(state) !== baseline.current : false;
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const lang = previewLang ?? state?.language ?? "EN";
  const input = useMemo<ContractDocInput | null>(() => {
    if (!state || !kit || kit.input.kind !== "CONTRACT") return null;
    return {
      ...kit.input,
      title: state.title,
      number: state.number || kit.input.number,
      status: state.status,
      startDate: state.startDate || null,
      endDate: state.endDate || null,
      signedAt: state.signedAt || null,
      body: state.body,
      translations: state.translations,
    };
  }, [state, kit]);
  const template = useTemplate(state?.templateId ?? null, kit?.template);
  const preview = useRenderedDocument(input, kit?.business, template, lang);

  const update = api.contract.update.useMutation();
  const updateDocument = api.contract.updateDocument.useMutation();
  const remove = api.contract.delete.useMutation();

  if (isLoading || (saved && !state)) return <Skeleton className="h-[70dvh]" />;
  if (!saved || !state) return <p className="text-ink-secondary">Contract not found.</p>;

  const set = (patch: Partial<ContractState>) => setState((s) => (s ? { ...s, ...patch } : s));
  const isBase = writing === state.language;
  const k = langKey(writing);
  const bodyValue = isBase ? state.body : (state.translations[k]?.body ?? "");
  const titleValue = isBase ? state.title : (state.translations[k]?.title ?? "");
  const setText = (field: "title" | "body", value: string) => {
    if (isBase) return set({ [field]: value } as Partial<ContractState>);
    set({ translations: { ...state.translations, [k]: { ...state.translations[k], [field]: value } } });
  };

  async function save() {
    if (!state) return;
    if (!state.title.trim()) return toast.error("Give the contract a title.");
    try {
      await update.mutateAsync({
        id,
        data: {
          title: state.title.trim(),
          status: state.status,
          startDate: utcDate(state.startDate),
          endDate: utcDate(state.endDate),
        },
      });
      await updateDocument.mutateAsync({
        id,
        number: state.number.trim() || null,
        title: state.title.trim(),
        language: state.language,
        body: state.body,
        translations: state.translations,
        quotationId: state.quotationId,
        templateId: state.templateId,
        signedAt: utcDate(state.signedAt),
      });
      baseline.current = JSON.stringify(state);
      toast.success("Contract saved");
      await Promise.all([utils.contract.invalidate(), utils.document.kit.invalidate()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  }

  return (
    <DocWorkspace
      backHref="/accounting?tab=contracts"
      backLabel="Contracts"
      title={`Contract ${saved.number ?? ""}`.trim()}
      badges={
        <>
          <Badge variant={CONTRACT_BADGE[state.status] ?? "neutral"}>{state.status.toLowerCase()}</Badge>
          {dirty ? <Badge variant="warning">unsaved</Badge> : null}
        </>
      }
      actions={
        <>
          <Button onClick={save} loading={update.isPending || updateDocument.isPending} disabled={!dirty}>
            <Save aria-hidden />
            {dirty ? "Save" : "Saved"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More actions">
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={async () => {
                  if (!confirm(`Delete contract ${saved.number ?? saved.title}? This cannot be undone.`)) return;
                  await remove.mutateAsync(id);
                  await utils.contract.invalidate();
                  toast.success("Contract deleted");
                  router.push("/accounting?tab=contracts");
                }}
              >
                <Trash2 aria-hidden />
                Delete contract
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
      previewHtml={preview.html}
      previewError={preview.error}
      previewLang={lang}
      onPreviewLang={setPreviewLang}
      saved={{ kind: "contract", id, number: saved.number ?? saved.title, dirty }}
    >
      <div className="space-y-4">
        <section className="glass-card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field id="ctTitle" label="Title" required>
            <Input id="ctTitle" value={state.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field id="ctNumber" label="Number" hint="Leave empty to number it automatically.">
            <Input id="ctNumber" value={state.number} onChange={(e) => set({ number: e.target.value })} />
          </Field>
          <Field id="ctStatus" label="Status">
            <Select value={state.status} onValueChange={(v) => set({ status: v as Status })}>
              <SelectTrigger id="ctStatus">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {contractStatuses.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s.charAt(0) + s.slice(1).toLowerCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="ctCompany" label="Client">
            <Link href={`/companies/${saved.company.id}`} className="block py-2 text-md text-ink-link hover:underline">
              {saved.company.name}
            </Link>
          </Field>
          <Field id="ctStart" label="Effective from">
            <Input id="ctStart" type="date" value={state.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </Field>
          <Field id="ctEnd" label="Ends">
            <Input id="ctEnd" type="date" value={state.endDate} onChange={(e) => set({ endDate: e.target.value })} />
          </Field>
          <Field id="ctSigned" label="Signed on">
            <Input id="ctSigned" type="date" value={state.signedAt} onChange={(e) => set({ signedAt: e.target.value })} />
          </Field>
          <Field
            id="ctQuotation"
            label="Scope & fees from quotation"
            hint={dirty && state.quotationId !== saved.quotationId ? "Save to refresh the preview." : undefined}
          >
            <Select
              value={state.quotationId ?? "none"}
              onValueChange={(v) => set({ quotationId: v === "none" ? null : v })}
            >
              <SelectTrigger id="ctQuotation">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No quotation</SelectItem>
                {quotations?.map((q) => (
                  <SelectItem key={q.id} value={q.id}>
                    {q.number}
                    {q.subject ? ` · ${q.subject}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="ctLang" label="Document language">
            <Select
              value={state.language}
              onValueChange={(v) => {
                set({ language: v as DocLang });
                setWriting(v as DocLang);
              }}
            >
              <SelectTrigger id="ctLang">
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
          <Field id="ctTemplate" label="Layout">
            <Select
              value={state.templateId ?? "default"}
              onValueChange={(v) => set({ templateId: v === "default" ? null : v })}
            >
              <SelectTrigger id="ctTemplate">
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
        </section>

        <ContractBillingPanel contractId={id} />

        <section className="glass-card space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">Clauses</h2>
              <p className="text-sm text-ink-subtle">
                Markdown: <code>## Heading</code>, numbered lists, <code>**bold**</code>.{" "}
                {isBase
                  ? `This is the ${LANGUAGE_NAMES[state.language]} base text.`
                  : `${LANGUAGE_NAMES[writing]} version — empty fields fall back to the ${LANGUAGE_NAMES[state.language]} text.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <LanguageSwitch
                value={writing}
                onChange={(l) => {
                  setWriting(l);
                  setPreviewLang(l);
                }}
                label="Writing in"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (bodyValue.trim() && !confirm("Replace the clauses in this language with the standard ones?")) return;
                  setText("body", DEFAULT_CLAUSES[writing]);
                }}
              >
                <Wand2 aria-hidden />
                Standard clauses
              </Button>
            </div>
          </div>
          {!isBase ? (
            <Field id="ctTitleTr" label={`Title (${LANGUAGE_NAMES[writing]})`}>
              <Input
                id="ctTitleTr"
                value={titleValue}
                placeholder={state.title}
                onChange={(e) => setText("title", e.target.value)}
                dir={writing === "AR" ? "rtl" : "ltr"}
              />
            </Field>
          ) : null}
          <Textarea
            aria-label={`Clauses (${LANGUAGE_NAMES[writing]})`}
            value={bodyValue}
            onChange={(e) => setText("body", e.target.value)}
            rows={24}
            dir={writing === "AR" ? "rtl" : "ltr"}
            className="font-mono text-sm leading-relaxed"
            placeholder={isBase ? "" : "Leave empty to print the base-language clauses."}
          />
        </section>
      </div>
    </DocWorkspace>
  );
}

/** The chosen layout's source, or the kit's (document's / default) one. */
function useTemplate(
  templateId: string | null,
  fallback: { html: string; css: string } | undefined,
) {
  const { data } = api.document.template.useQuery(templateId ?? "", { enabled: Boolean(templateId) });
  return templateId && data ? data : fallback;
}
