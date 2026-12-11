"use client";

import {
  Check,
  Copy,
  FileSignature,
  MoreHorizontal,
  RotateCcw,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { DocWorkspace } from "~/components/documents/doc-workspace";
import { QUOTATION_BADGE } from "~/components/documents/status";
import {
  editorText,
  editorToDocInput,
  editorToSections,
  parseBranchCount,
  SalesDocEditor,
  type SalesEditorState,
} from "~/components/documents/sales-doc-editor";
import { useClientProfile, usePreview, useSalesDocState } from "~/components/documents/use-sales-doc";
import { Field } from "~/components/shared/field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter } from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { toast } from "~/components/ui/toast";
import { computeLine } from "~/lib/documents/calc";
import { type DocLang } from "~/lib/documents/types";
import { minorUnitFactor } from "~/lib/money";
import { api, type RouterOutputs } from "~/trpc/react";

export function QuotationView({ id, companyId }: { id: string | null; companyId: string | null }) {
  const router = useRouter();
  const utils = api.useUtils();
  const isNew = id === null;
  const { data: saved, isLoading } = api.quotation.byId.useQuery(id ?? "", { enabled: !isNew });
  const { state, setState, dirty, markSaved } = useSalesDocState("QUOTATION", saved, isNew, companyId);
  const [previewLang, setPreviewLang] = useState<DocLang | null>(null);
  const lang = previewLang ?? state?.language ?? "EN";
  const client = useClientProfile(state?.companyId ?? "", state?.contactId ?? null);

  const input = useMemo(
    () =>
      state
        ? editorToDocInput("QUOTATION", state, {
            number: saved?.number ?? "—",
            status: saved?.status,
            client,
          })
        : null,
    [state, saved?.number, saved?.status, client],
  );
  const preview = usePreview("QUOTATION", state?.templateId ?? null, input, lang);

  const create = api.quotation.create.useMutation();
  const update = api.quotation.update.useMutation();
  const onDone = async () => {
    await utils.quotation.invalidate();
  };
  const markSent = api.quotation.markSent.useMutation({ onSuccess: onDone, onError: (e) => toast.error(e.message) });
  const reopen = api.quotation.reopen.useMutation({ onSuccess: onDone, onError: (e) => toast.error(e.message) });
  const duplicate = api.quotation.duplicate.useMutation({ onError: (e) => toast.error(e.message) });
  const remove = api.quotation.delete.useMutation({ onError: (e) => toast.error(e.message) });

  const [acceptOpen, setAcceptOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);

  if ((!isNew && isLoading) || !state) return <Skeleton className="h-[70dvh]" />;
  if (!isNew && !saved) return <p className="text-ink-secondary">Quotation not found.</p>;

  const status = saved?.status ?? "DRAFT";
  const editable = isNew || ["DRAFT", "SENT", "EXPIRED"].includes(status);

  async function save(next: SalesEditorState = state!) {
    if (!next.companyId) return toast.error("Pick the client company first.");
    const sections = editorToSections(next.sections);
    if (!sections.length) return toast.error("Add at least one line with a description.");
    const payload = {
      companyId: next.companyId,
      contactId: next.contactId,
      projectId: next.projectId,
      issueDate: new Date(`${next.issueDate}T00:00:00Z`),
      validUntil: next.validUntil ? new Date(`${next.validUntil}T00:00:00Z`) : null,
      currencyCode: next.currencyCode,
      language: next.language,
      taxEnabled: next.taxEnabled,
      branchCount: parseBranchCount(next.branchCount),
      templateId: next.templateId,
      ...editorText(next),
      sections,
    };
    try {
      if (isNew) {
        const created = await create.mutateAsync(payload);
        markSaved(next);
        toast.success(`Quotation ${created.number} created`);
        await onDone();
        router.replace(`/accounting/quotations/${created.id}`);
      } else {
        await update.mutateAsync({ id: id!, data: payload });
        markSaved(next);
        toast.success("Quotation saved");
        await onDone();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  }

  const actions = (
    <>
      {editable ? (
        <Button onClick={() => void save()} loading={create.isPending || update.isPending} disabled={!isNew && !dirty}>
          <Save aria-hidden />
          {isNew ? "Create quotation" : dirty ? "Save" : "Saved"}
        </Button>
      ) : null}
      {!isNew && (status === "DRAFT" || status === "EXPIRED") ? (
        <Button variant="secondary" onClick={() => markSent.mutate(id!)} loading={markSent.isPending} disabled={dirty}>
          <Send aria-hidden />
          Mark as sent
        </Button>
      ) : null}
      {!isNew && status !== "ACCEPTED" && status !== "REJECTED" ? (
        <>
          <Button variant="secondary" onClick={() => setAcceptOpen(true)} disabled={dirty}>
            <Check aria-hidden />
            Accept
          </Button>
          <Button variant="ghost" onClick={() => setRejectOpen(true)} disabled={dirty}>
            <X aria-hidden />
            Reject
          </Button>
        </>
      ) : null}
      {!isNew ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More actions">
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={async () => {
                const copy = await duplicate.mutateAsync(id!);
                toast.success(`Created ${copy.number}`);
                await onDone();
                router.push(`/accounting/quotations/${copy.id}`);
              }}
            >
              <Copy aria-hidden />
              Duplicate as new quotation
            </DropdownMenuItem>
            {status === "ACCEPTED" || status === "REJECTED" ? (
              <DropdownMenuItem onSelect={() => reopen.mutate(id!)}>
                <RotateCcw aria-hidden />
                Reopen as draft
              </DropdownMenuItem>
            ) : null}
            {!saved?.invoices.length ? (
              <DropdownMenuItem
                onSelect={async () => {
                  if (!confirm(`Delete quotation ${saved?.number}? This cannot be undone.`)) return;
                  await remove.mutateAsync(id!);
                  toast.success("Quotation deleted");
                  await onDone();
                  router.push("/accounting?tab=quotations");
                }}
              >
                <Trash2 aria-hidden />
                Delete
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </>
  );

  return (
    <>
      <DocWorkspace
        backHref="/accounting?tab=quotations"
        backLabel="Quotations"
        title={isNew ? "New quotation" : `Quotation ${saved!.number}`}
        badges={
          <>
            <Badge variant={QUOTATION_BADGE[status] ?? "neutral"}>{status.toLowerCase()}</Badge>
            {dirty ? <Badge variant="warning">unsaved</Badge> : null}
          </>
        }
        actions={actions}
        previewHtml={preview.html}
        previewError={preview.error}
        previewLang={lang}
        onPreviewLang={setPreviewLang}
        saved={!isNew ? { kind: "quotation", id: id!, number: saved!.number, dirty } : null}
      >
        {saved && (saved.invoices.length || saved.contracts.length || saved.decisionNote) ? (
          <div className="glass-card mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-md">
            {saved.invoices.map((inv) => (
              <Link key={inv.id} href={`/accounting/invoices/${inv.id}`} className="text-ink-link hover:underline">
                Invoice {inv.invoiceNumber} ({inv.status.toLowerCase()})
              </Link>
            ))}
            {saved.contracts.map((c) => (
              <Link key={c.id} href={`/accounting/contracts/${c.id}`} className="inline-flex items-center gap-1 text-ink-link hover:underline">
                <FileSignature aria-hidden className="size-4" />
                Contract {c.number ?? c.title}
              </Link>
            ))}
            {saved.decisionNote ? <span className="text-ink-secondary">Note: {saved.decisionNote}</span> : null}
          </div>
        ) : null}
        {!editable ? (
          <p className="mb-3 text-sm text-ink-subtle">
            This quotation was {status.toLowerCase()} — reopen it (if no invoice was created) or duplicate it to make changes.
          </p>
        ) : null}
        <SalesDocEditor kind="QUOTATION" state={state} onChange={setState} readOnly={!editable} />
      </DocWorkspace>

      {saved ? (
        <>
          <AcceptDialog
            open={acceptOpen}
            onOpenChange={setAcceptOpen}
            quotation={saved}
            onAccepted={async (result) => {
              await Promise.all([onDone(), utils.accounting.invalidate(), utils.contract.invalidate()]);
              if (result.invoice) router.push(`/accounting/invoices/${result.invoice.id}`);
              else if (result.contract) router.push(`/accounting/contracts/${result.contract.id}`);
            }}
          />
          <RejectDialog open={rejectOpen} onOpenChange={setRejectOpen} id={saved.id} onDone={onDone} />
        </>
      ) : null}
    </>
  );
}

type SavedQuotation = RouterOutputs["quotation"]["byId"];

function AcceptDialog({
  open,
  onOpenChange,
  quotation,
  onAccepted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quotation: SavedQuotation;
  onAccepted: (result: {
    invoice: { id: string } | null;
    contract: { id: string } | null;
  }) => Promise<void>;
}) {
  const accept = api.quotation.accept.useMutation();
  const factor = minorUnitFactor(quotation.currencyCode);
  const defaultKeys = useMemo(
    () =>
      new Set(
        quotation.sections.flatMap((s, i) =>
          s.kind === "STANDARD" ? s.lines.map((_, j) => `${i}.${j}`) : [],
        ),
      ),
    [quotation.sections],
  );
  const [chosen, setChosen] = useState<Set<string>>(defaultKeys);
  const [createInvoice, setCreateInvoice] = useState(true);
  const [createContract, setCreateContract] = useState(false);
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [branches, setBranches] = useState(quotation.branchCount ? String(quotation.branchCount) : "");
  const [scheduleRecurring, setScheduleRecurring] = useState(true);
  const [activateContract, setActivateContract] = useState(true);
  const branchCount = parseBranchCount(branches);
  const hasPerBranch = quotation.sections.some((s) => s.lines.some((l) => l.perBranch));
  const isRecurring = (cycle: string) => !["ONE_TIME", "ON_DEMAND", "DAILY"].includes(cycle);
  const recurringChosen = quotation.sections.some((s, i) =>
    s.lines.some((l, j) => chosen.has(`${i}.${j}`) && isRecurring(l.cycle)),
  );
  const scheduling = createContract && scheduleRecurring && recurringChosen;

  function toggle(si: number, li: number, on: boolean) {
    const section = quotation.sections[si]!;
    setChosen((prev) => {
      const next = new Set(prev);
      if (on && section.kind === "OPTIONAL" && section.optionRule === "ONE") {
        section.lines.forEach((_, j) => next.delete(`${si}.${j}`));
      }
      if (on) next.add(`${si}.${li}`);
      else next.delete(`${si}.${li}`);
      return next;
    });
  }

  let total = 0;
  quotation.sections.forEach((s, i) =>
    s.lines.forEach((l, j) => {
      if (!chosen.has(`${i}.${j}`)) return;
      if (scheduling && isRecurring(l.cycle)) return;
      total += computeLine(l, quotation.taxEnabled, branchCount).totalMinor;
    }),
  );

  async function submit() {
    try {
      const result = await accept.mutateAsync({
        id: quotation.id,
        lineKeys: [...chosen],
        createInvoice,
        createContract,
        issueDate: new Date(`${issueDate}T00:00:00Z`),
        note: note || null,
        branchCount,
        scheduleRecurring,
        activateContract,
      });
      toast.success(
        `Accepted${result.invoice ? ` · draft invoice ${result.invoice.invoiceNumber}` : ""}${result.contract ? ` · contract ${result.contract.number}` : ""}${result.scheduled ? ` · ${result.scheduled} recurring line(s) on the contract's billing schedule` : ""}`,
      );
      onOpenChange(false);
      await onAccepted(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not accept");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={`Accept ${quotation.number}`}
        description="Tick what the client took. Recurring and optional lines are billed only if ticked."
      >
        <div className="space-y-4">
          {quotation.sections.map((s, si) => (
            <fieldset key={s.id ?? si}>
              <legend className="mb-1.5 text-sm font-semibold text-ink-secondary">
                {s.title || (s.kind === "STANDARD" ? "Items" : s.kind === "RECURRING" ? "Recurring charges" : "Optional services")}
                {s.kind === "OPTIONAL" && s.optionRule === "ONE" ? (
                  <span className="ms-2 font-normal text-ink-subtle">(one at most)</span>
                ) : null}
              </legend>
              <ul className="space-y-1">
                {s.lines.map((l, li) => {
                  const key = `${si}.${li}`;
                  const amount = computeLine(l, quotation.taxEnabled, branchCount);
                  return (
                    <li key={key}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 hover:bg-surface-hover">
                        <Checkbox checked={chosen.has(key)} onCheckedChange={(v) => toggle(si, li, v === true)} />
                        <span className="flex-1 text-md text-ink">
                          {l.description}
                          {l.perBranch ? (
                            <span className="ms-2 text-sm text-ink-subtle">
                              {branchCount ? `× ${branchCount} branches` : "per branch"}
                            </span>
                          ) : null}
                        </span>
                        <span className="text-sm tabular-nums text-ink-secondary">
                          {l.isIncluded ? "Included" : (amount.totalMinor / factor).toLocaleString()}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}

          <p className="text-end text-md font-semibold text-ink">
            First invoice: {(total / factor).toLocaleString()} {quotation.currencyCode}
            {hasPerBranch && !branchCount ? (
              <span className="ms-1 font-normal text-ink-subtle">(per-branch lines for 1 branch)</span>
            ) : null}
          </p>
          {scheduling ? (
            <p className="text-end text-sm text-ink-subtle">
              Recurring lines are billed by the contract on their own dates, at the contract&apos;s branch count.
            </p>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2.5 text-md text-ink">
              <Switch checked={createInvoice} onCheckedChange={setCreateInvoice} />
              Create a draft invoice
            </label>
            <label className="flex items-center gap-2.5 text-md text-ink">
              <Switch checked={createContract} onCheckedChange={setCreateContract} />
              Create a contract
            </label>
            {hasPerBranch || createContract ? (
              <Field
                id="acceptBranches"
                label="Branches"
                hint={
                  createContract
                    ? "Starts the contract's branch count; change it later on the contract."
                    : "Per-branch lines are charged for this many branches."
                }
              >
                <Input
                  id="acceptBranches"
                  type="number"
                  min={1}
                  step={1}
                  placeholder={hasPerBranch ? "Required to bill per branch" : "Optional"}
                  value={branches}
                  onChange={(e) => setBranches(e.target.value)}
                />
              </Field>
            ) : null}
            {createContract && recurringChosen ? (
              <>
                <label className="flex items-center gap-2.5 text-md text-ink">
                  <Switch checked={scheduleRecurring} onCheckedChange={setScheduleRecurring} />
                  Bill recurring lines from the contract
                </label>
                <label className="flex items-center gap-2.5 text-md text-ink">
                  <Switch
                    checked={activateContract}
                    disabled={!scheduleRecurring}
                    onCheckedChange={setActivateContract}
                  />
                  Activate the contract (start billing)
                </label>
              </>
            ) : null}
            <Field id="acceptDate" label="Invoice / contract date">
              <Input id="acceptDate" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
            </Field>
            <Field id="acceptNote" label="Note (internal)">
              <Textarea id="acceptNote" rows={1} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="subtle" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} loading={accept.isPending} disabled={!chosen.size}>
            <Check aria-hidden />
            Accept quotation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({
  open,
  onOpenChange,
  id,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  id: string;
  onDone: () => Promise<void>;
}) {
  const reject = api.quotation.reject.useMutation();
  const [note, setNote] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Reject quotation" description="Record why, for later.">
        <Field id="rejectNote" label="Reason">
          <Textarea id="rejectNote" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="subtle" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={reject.isPending}
            onClick={async () => {
              try {
                await reject.mutateAsync({ id, note: note || null });
                toast.success("Quotation rejected");
                onOpenChange(false);
                await onDone();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not reject");
              }
            }}
          >
            Reject
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
