"use client";

import {
  ArrowLeft,
  Copy,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Save,
  Star,
  Trash2,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { DocPreview, LanguageSwitch } from "~/components/documents/doc-preview";
import { useRenderedDocument } from "~/components/documents/use-rendered-document";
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
import { toast } from "~/components/ui/toast";
import { type DocLang } from "~/lib/documents/types";
import { buildDocumentContext } from "~/lib/documents/view-model";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

const CodeEditor = dynamic(() => import("~/components/documents/code-editor"), {
  ssr: false,
  loading: () => <Skeleton className="h-[68dvh]" />,
});

type Kind = "QUOTATION" | "INVOICE" | "CONTRACT";
const KINDS: { value: Kind; label: string }[] = [
  { value: "QUOTATION", label: "Quotation" },
  { value: "INVOICE", label: "Invoice" },
  { value: "CONTRACT", label: "Contract" },
];
type Pane = "html" | "css" | "data";

const HELPERS = [
  ["{{doc.number}}", "Insert a value (HTML-escaped)"],
  ["{{{bodyHtml}}}", "Insert HTML as-is (contract clauses)"],
  ["{{#if doc.subject}}…{{/if}}", "Only when present"],
  ["{{#each sections}}…{{/each}}", "Loop; {{@index}}, {{@first}}, {{@last}}"],
  ["{{#if (eq kind \"OPTIONAL\")}}", "Helpers: eq, ne, not, and, or"],
  ["{{nl2br doc.notes}}", "Line breaks → <br>"],
  ["{{t.total}}", "Label in the document language"],
  ["var(--accent), var(--doc-font)", "Brand color and font in CSS"],
] as const;

export function DesignerView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const utils = api.useUtils();
  const kind = (KINDS.find((k) => k.value === params.get("kind"))?.value ?? "QUOTATION") as Kind;
  const selectedId = params.get("id");

  const setParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const { data: templates, isLoading } = api.document.templates.useQuery({ kind });
  const activeId = selectedId && templates?.some((t) => t.id === selectedId)
    ? selectedId
    : (templates?.find((t) => t.isDefault)?.id ?? templates?.[0]?.id ?? null);
  const { data: template } = api.document.template.useQuery(activeId ?? "", { enabled: Boolean(activeId) });

  // Editable copy of the selected template.
  const [name, setName] = useState("");
  const [htmlSrc, setHtmlSrc] = useState("");
  const [cssSrc, setCssSrc] = useState("");
  const baseline = useRef("");
  useEffect(() => {
    if (!template) return;
    setName(template.name);
    setHtmlSrc(template.html);
    setCssSrc(template.css);
    baseline.current = JSON.stringify([template.name, template.html, template.css]);
  }, [template]);
  const dirty = template ? JSON.stringify([name, htmlSrc, cssSrc]) !== baseline.current : false;
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Preview data: the built-in sample or a real document.
  const [sourceId, setSourceId] = useState<string>("sample");
  useEffect(() => setSourceId("sample"), [kind]);
  const { data: sources } = api.document.previewSources.useQuery({ kind });
  const { data: kit } = api.document.kit.useQuery({
    kind,
    id: sourceId === "sample" ? null : sourceId,
    templateId: activeId,
  });
  const [lang, setLang] = useState<DocLang | null>(null);
  const previewLang = lang ?? kit?.language ?? "EN";
  const liveTemplate = useMemo(
    () => (template ? { html: htmlSrc, css: cssSrc } : kit?.template),
    [template, htmlSrc, cssSrc, kit?.template],
  );
  const preview = useRenderedDocument(kit?.input, kit?.business, liveTemplate, previewLang);
  const contextJson = useMemo(() => {
    if (!kit) return "";
    try {
      return JSON.stringify(buildDocumentContext(kit.input, kit.business, previewLang), null, 2);
    } catch (error) {
      return String(error);
    }
  }, [kit, previewLang]);

  const [pane, setPane] = useState<Pane>("html");

  const onDone = async () => {
    await utils.document.invalidate();
  };
  const fail = (e: { message: string }) => toast.error(e.message);
  const update = api.document.updateTemplate.useMutation({ onError: fail });
  const create = api.document.createTemplate.useMutation({ onError: fail });
  const setDefault = api.document.setDefaultTemplate.useMutation({ onError: fail });
  const reset = api.document.resetTemplate.useMutation({ onError: fail });
  const remove = api.document.deleteTemplate.useMutation({ onError: fail });

  async function save() {
    if (!activeId) return;
    await update.mutateAsync({ id: activeId, name: name.trim() || "Untitled", html: htmlSrc, css: cssSrc });
    baseline.current = JSON.stringify([name, htmlSrc, cssSrc]);
    toast.success("Layout saved — documents using it print with the new design");
    await onDone();
  }

  async function createFrom(fromId: string | undefined, label: string) {
    if (dirty && !confirm("Discard unsaved changes to this layout?")) return;
    const t = await create.mutateAsync({ kind, name: label, fromId });
    await onDone();
    setParams({ id: t.id });
  }

  // Ctrl/Cmd+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty) void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const current = templates?.find((t) => t.id === activeId);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/accounting?tab=quotations"
            className="mb-1 inline-flex items-center gap-1 text-sm text-ink-subtle hover:text-ink"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Accounting
          </Link>
          <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink">Document designer</h1>
          <p className="text-md text-ink-secondary">
            Layouts are HTML + CSS with{" "}
            <a href="https://handlebarsjs.com/guide/" target="_blank" rel="noreferrer" className="text-ink-link hover:underline">
              Handlebars
            </a>{" "}
            placeholders. The preview and the PDF use the same renderer.
          </p>
        </div>
        <div role="tablist" aria-label="Document type" className="glass-chip inline-flex rounded-full p-0.5">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              role="tab"
              aria-selected={kind === k.value}
              onClick={() => {
                if (dirty && !confirm("Discard unsaved changes to this layout?")) return;
                setParams({ kind: k.value, id: null });
              }}
              className={cn(
                "rounded-full px-3.5 py-1 text-sm font-medium transition-colors",
                kind === k.value ? "bg-primary text-ink-onprimary" : "text-ink-secondary hover:text-ink",
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_minmax(0,0.9fr)]">
        {/* layouts */}
        <aside className="glass-card h-fit p-2">
          <div className="mb-1 flex items-center justify-between px-2 pt-1">
            <h2 className="text-sm font-semibold text-ink-secondary">Layouts</h2>
            <Button
              variant="ghost"
              size="iconSm"
              aria-label="New layout from the built-in design"
              onClick={() => createFrom(undefined, `New ${kind.toLowerCase()} layout`)}
            >
              <Plus aria-hidden />
            </Button>
          </div>
          {isLoading ? (
            <Skeleton className="h-24" />
          ) : (
            <ul className="space-y-0.5">
              {templates?.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (t.id === activeId) return;
                      if (dirty && !confirm("Discard unsaved changes to this layout?")) return;
                      setParams({ id: t.id });
                    }}
                    aria-current={t.id === activeId ? "true" : undefined}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-start text-md",
                      t.id === activeId ? "bg-nav-active font-medium text-ink" : "text-ink-secondary hover:bg-surface-hover",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{t.name}</span>
                    {t.isDefault ? <Star aria-label="Default" className="size-3.5 shrink-0 fill-current text-ink-warning" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* editor */}
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Layout name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="max-w-64"
              disabled={!template}
            />
            {current?.isDefault ? <Badge variant="warning">default</Badge> : null}
            {dirty ? <Badge variant="warning">unsaved</Badge> : null}
            <div className="ms-auto flex gap-2">
              <Button onClick={save} loading={update.isPending} disabled={!dirty}>
                <Save aria-hidden />
                Save
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Layout actions" disabled={!template}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {!current?.isDefault ? (
                    <DropdownMenuItem
                      onSelect={async () => {
                        await setDefault.mutateAsync(activeId!);
                        toast.success(`“${name}” is now the default ${kind.toLowerCase()} layout`);
                        await onDone();
                      }}
                    >
                      <Star aria-hidden />
                      Make default
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onSelect={() => createFrom(activeId!, `${name} (copy)`)}>
                    <Copy aria-hidden />
                    Duplicate
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={async () => {
                      if (!confirm("Replace this layout's HTML and CSS with the built-in design?")) return;
                      await reset.mutateAsync(activeId!);
                      toast.success("Reset to the built-in design");
                      await onDone();
                    }}
                  >
                    <RotateCcw aria-hidden />
                    Reset to built-in
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={async () => {
                      if (!confirm(`Delete “${name}”? Documents using it switch to the default layout.`)) return;
                      await remove.mutateAsync(activeId!);
                      toast.success("Layout deleted");
                      setParams({ id: null });
                      await onDone();
                    }}
                  >
                    <Trash2 aria-hidden />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div role="tablist" aria-label="Source" className="flex gap-1 border-b border-line">
            {(
              [
                ["html", "HTML"],
                ["css", "CSS"],
                ["data", "Data & helpers"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={pane === value}
                onClick={() => setPane(value)}
                className={cn(
                  "-mb-px border-b-2 px-3 py-1.5 text-sm font-medium",
                  pane === value ? "border-primary text-ink" : "border-transparent text-ink-subtle hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {!template ? (
            <Skeleton className="h-[68dvh]" />
          ) : pane === "html" ? (
            <CodeEditor label="Template HTML" language="html" value={htmlSrc} onChange={setHtmlSrc} />
          ) : pane === "css" ? (
            <CodeEditor label="Template CSS" language="css" value={cssSrc} onChange={setCssSrc} />
          ) : (
            <div className="space-y-3">
              <div className="glass-card p-3">
                <h3 className="mb-2 text-sm font-semibold text-ink">Template syntax</h3>
                <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                  {HELPERS.map(([code, text]) => (
                    <div key={code} className="contents">
                      <dt>
                        <code className="text-ink">{code}</code>
                      </dt>
                      <dd className="text-ink-secondary">{text}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-sm text-ink-subtle">
                  Scripts and external files are blocked in the PDF; images must be data URLs or the logo variable
                  <code className="mx-1">{"{{business.logoUrl}}"}</code>.
                </p>
              </div>
              <div>
                <h3 className="mb-1 text-sm font-semibold text-ink">
                  Data for the previewed document ({previewLang})
                </h3>
                <pre className="max-h-[52dvh] overflow-auto rounded-sm border border-line bg-surface-raised p-3 text-xs text-ink-secondary">
                  {contextJson}
                </pre>
              </div>
            </div>
          )}
        </section>

        {/* preview */}
        <aside className="min-w-0 xl:sticky xl:top-16 xl:max-h-[calc(100dvh-5rem)] xl:self-start xl:overflow-y-auto">
          <div className="glass-card p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <LanguageSwitch value={previewLang} onChange={setLang} label="Preview language" />
              <Select value={sourceId} onValueChange={setSourceId}>
                <SelectTrigger aria-label="Preview with" className="h-8 w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sample">Sample {kind.toLowerCase()}</SelectItem>
                  {sources?.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {preview.error ? (
              <p role="alert" className="mb-2 rounded-sm bg-status-danger px-2 py-1.5 font-mono text-sm text-ink">
                {preview.error}
              </p>
            ) : null}
            {preview.html ? <DocPreview html={preview.html} /> : <Skeleton className="aspect-[210/297]" />}
          </div>
        </aside>
      </div>
    </div>
  );
}
