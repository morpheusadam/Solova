"use client";

import { Ban, Copy, HandCoins, MoreHorizontal, Save, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { BranchChargeHint } from "~/components/accounting/branch-charge-hint";
import { SplitEditor, splitIsValid } from "~/components/accounting/split-editor";
import { DocWorkspace } from "~/components/documents/doc-workspace";
import { INVOICE_BADGE } from "~/components/documents/status";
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
import { MoneyText } from "~/components/shared/money";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "~/components/ui/dialog";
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
import { minorUnitFactor } from "~/lib/money";
import { type ShareInput } from "~/lib/split";
import { paymentMethods } from "~/schemas/accounting";
import { api } from "~/trpc/react";

export function InvoiceView({ id, companyId }: { id: string | null; companyId: string | null }) {
  const router = useRouter();
  const utils = api.useUtils();
  const isNew = id === null;
  const { data: saved, isLoading } = api.accounting.invoiceById.useQuery(id ?? "", { enabled: !isNew });
  const { state, setState, dirty, markSaved } = useSalesDocState("INVOICE", saved, isNew, companyId);
  const [previewLang, setPreviewLang] = useState<DocLang | null>(null);
  const lang = previewLang ?? state?.language ?? "EN";
  const client = useClientProfile(state?.companyId ?? "", state?.contactId ?? null);

  const input = useMemo(
    () =>
      state
        ? editorToDocInput("INVOICE", state, {
            number: saved?.invoiceNumber ?? "—",
            status: saved?.status,
            client,
            paidMinor: saved?.paidMinor,
            quotationNumber: saved?.quotation?.number ?? null,
          })
        : null,
    [state, saved?.invoiceNumber, saved?.status, saved?.paidMinor, saved?.quotation?.number, client],
  );
  const preview = usePreview("INVOICE", state?.templateId ?? null, input, lang);

  const create = api.accounting.createInvoice.useMutation();
  const update = api.accounting.updateInvoice.useMutation();
  const onDone = async () => {
    await Promise.all([utils.accounting.invalidate(), utils.quotation.invalidate(), utils.dashboard.invalidate()]);
  };
  const fail = (e: { message: string }) => toast.error(e.message);
  const post = api.accounting.postInvoice.useMutation({
    onSuccess: async () => {
      toast.success("Invoice issued — posted to the ledger");
      await onDone();
    },
    onError: fail,
  });
  const voidInvoice = api.accounting.voidInvoice.useMutation({
    onSuccess: async () => {
      toast.success("Invoice voided — reversing entry posted");
      await onDone();
    },
    onError: fail,
  });
  const duplicate = api.accounting.duplicateInvoice.useMutation({ onError: fail });
  const remove = api.accounting.deleteDraftInvoice.useMutation({ onError: fail });
  const [payOpen, setPayOpen] = useState(false);

  if ((!isNew && isLoading) || !state) return <Skeleton className="h-[70dvh]" />;
  if (!isNew && !saved) return <p className="text-ink-secondary">Invoice not found.</p>;

  const status = saved?.status ?? "DRAFT";
  const editable = isNew || status === "DRAFT";
  const balance = saved ? saved.totalMinor - saved.paidMinor : 0;

  async function save(next: SalesEditorState = state!) {
    if (!next.companyId) return false;
    const sections = editorToSections(next.sections);
    if (!sections.length) {
      toast.error("Add at least one line with a description.");
      return false;
    }
    const payload = {
      companyId: next.companyId,
      contactId: next.contactId,
      projectId: next.projectId,
      contractId: next.contractId,
      issueDate: new Date(`${next.issueDate}T00:00:00Z`),
      dueDate: next.dueDate ? new Date(`${next.dueDate}T00:00:00Z`) : null,
      currencyCode: next.currencyCode,
      language: next.language,
      taxEnabled: next.taxEnabled,
      branchCount: parseBranchCount(next.branchCount),
      splitTemplateId: next.splitTemplateId,
      templateId: next.templateId,
      ...editorText(next),
      sections,
    };
    try {
      if (isNew) {
        const created = await create.mutateAsync(payload);
        markSaved(next);
        toast.success(`Invoice ${created.invoiceNumber} created as draft`);
        await onDone();
        router.replace(`/accounting/invoices/${created.id}`);
      } else {
        await update.mutateAsync({ id: id!, data: payload });
        markSaved(next);
        toast.success("Invoice saved");
        await onDone();
      }
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
      return false;
    }
  }

  const actions = (
    <>
      {editable ? (
        <Button
          onClick={() => (state.companyId ? void save() : toast.error("Pick the client company first."))}
          loading={create.isPending || update.isPending}
          disabled={!isNew && !dirty}
        >
          <Save aria-hidden />
          {isNew ? "Create draft" : dirty ? "Save" : "Saved"}
        </Button>
      ) : null}
      {!isNew && status === "DRAFT" ? (
        <Button
          variant="secondary"
          loading={post.isPending}
          onClick={async () => {
            if (dirty && !(await save())) return;
            if (!confirm(`Issue ${saved!.invoiceNumber}? It is posted to the ledger and can no longer be edited (only voided).`)) return;
            post.mutate(id!);
          }}
        >
          <Send aria-hidden />
          Issue invoice
        </Button>
      ) : null}
      {!isNew && ["SENT", "PARTIAL", "OVERDUE"].includes(status) ? (
        <Button variant="secondary" onClick={() => setPayOpen(true)}>
          <HandCoins aria-hidden />
          Record payment
        </Button>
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
                toast.success(`Created draft ${copy.invoiceNumber}`);
                await onDone();
                router.push(`/accounting/invoices/${copy.id}`);
              }}
            >
              <Copy aria-hidden />
              Duplicate as new draft
            </DropdownMenuItem>
            {status !== "DRAFT" && status !== "VOID" && saved!.paidMinor === 0 ? (
              <DropdownMenuItem
                onSelect={() => {
                  if (!confirm(`Void ${saved!.invoiceNumber}? A reversing journal entry is posted.`)) return;
                  voidInvoice.mutate(id!);
                }}
              >
                <Ban aria-hidden />
                Void invoice
              </DropdownMenuItem>
            ) : null}
            {status === "DRAFT" ? (
              <DropdownMenuItem
                onSelect={async () => {
                  if (!confirm(`Delete draft ${saved!.invoiceNumber}?`)) return;
                  await remove.mutateAsync(id!);
                  toast.success("Draft deleted");
                  await onDone();
                  router.push("/accounting?tab=invoices");
                }}
              >
                <Trash2 aria-hidden />
                Delete draft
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
        backHref="/accounting?tab=invoices"
        backLabel="Invoices"
        title={isNew ? "New invoice" : `Invoice ${saved!.invoiceNumber}`}
        badges={
          <>
            <Badge variant={INVOICE_BADGE[status] ?? "neutral"}>{status.toLowerCase()}</Badge>
            {dirty ? <Badge variant="warning">unsaved</Badge> : null}
          </>
        }
        actions={actions}
        previewHtml={preview.html}
        previewError={preview.error}
        previewLang={lang}
        onPreviewLang={setPreviewLang}
        saved={!isNew ? { kind: "invoice", id: id!, number: saved!.invoiceNumber, dirty } : null}
      >
        {saved && (saved.quotation || saved.contract || saved.payments.length || status !== "DRAFT") ? (
          <div className="glass-card mb-4 space-y-2 px-4 py-3 text-md">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              {saved.quotation ? (
                <Link href={`/accounting/quotations/${saved.quotation.id}`} className="text-ink-link hover:underline">
                  From quotation {saved.quotation.number}
                </Link>
              ) : null}
              {saved.contract ? (
                <Link href={`/accounting/contracts/${saved.contract.id}`} className="text-ink-link hover:underline">
                  Contract: {saved.contract.title}
                </Link>
              ) : null}
              {status !== "DRAFT" ? (
                <span className="text-ink-secondary">
                  Total <MoneyText minor={saved.totalMinor} currency={saved.currencyCode} /> · paid{" "}
                  <MoneyText minor={saved.paidMinor} currency={saved.currencyCode} /> · balance{" "}
                  <strong className="text-ink">
                    <MoneyText minor={balance} currency={saved.currencyCode} />
                  </strong>
                </span>
              ) : null}
            </div>
            {saved.payments.length ? (
              <ul className="text-sm text-ink-secondary">
                {saved.payments.map((p) => (
                  <li key={p.id}>
                    {new Date(p.paidAt).toLocaleDateString()} · <MoneyText minor={p.amountMinor} currency={saved.currencyCode} />{" "}
                    · {p.method.toLowerCase()}
                    {p.reference ? ` · ${p.reference}` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {!editable ? (
          <p className="mb-3 text-sm text-ink-subtle">
            Issued invoices are in the ledger and read-only. Void it and duplicate it to issue a corrected one.
          </p>
        ) : null}
        {editable && state.companyId ? <BranchChargeHint state={state} onChange={setState} /> : null}
        <SalesDocEditor kind="INVOICE" state={state} onChange={setState} readOnly={!editable} />
      </DocWorkspace>

      {saved ? (
        <PaymentDialog
          open={payOpen}
          onOpenChange={setPayOpen}
          invoice={{ id: saved.id, companyId: saved.companyId, currencyCode: saved.currencyCode, balance }}
          onDone={onDone}
        />
      ) : null}
    </>
  );
}

function PaymentDialog({
  open,
  onOpenChange,
  invoice,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: { id: string; companyId: string; currencyCode: string; balance: number };
  onDone: () => Promise<void>;
}) {
  const factor = minorUnitFactor(invoice.currencyCode);
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<(typeof paymentMethods)[number]>("BANK");
  const [reference, setReference] = useState("");
  const [shares, setShares] = useState<ShareInput[] | null>(null);
  const create = api.accounting.createPayment.useMutation();
  const shown = amount || String(invoice.balance / factor);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = Math.round(parseFloat(shown) * factor);
    if (!amountMinor || amountMinor <= 0) return toast.error("Enter a positive amount.");
    if (!splitIsValid(shares)) return toast.error("The split adds up to more than 100%.");
    try {
      await create.mutateAsync({
        companyId: invoice.companyId,
        invoiceId: invoice.id,
        amountMinor,
        paidAt: new Date(paidAt),
        method,
        reference: reference || null,
        shares: shares ?? undefined,
      });
      toast.success("Payment recorded");
      setShares(null);
      await onDone();
      setAmount("");
      setReference("");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record payment");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Record payment" description="Money received against this invoice.">
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <Field id="ipAmount" label={`Amount (${invoice.currencyCode})`} required>
            <Input
              id="ipAmount"
              type="number"
              min={0}
              step={factor === 1 ? 1 : 0.01}
              value={shown}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field id="ipDate" label="Paid on" required>
            <Input id="ipDate" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </Field>
          <Field id="ipMethod" label="Method">
            <Select value={method} onValueChange={(v) => setMethod(v as typeof method)}>
              <SelectTrigger id="ipMethod">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {paymentMethods.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m.toLowerCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="ipRef" label="Reference">
            <Input id="ipRef" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <SplitEditor
              invoiceId={invoice.id}
              amountMinor={Math.round((parseFloat(shown) || 0) * factor)}
              currency={invoice.currencyCode}
              value={shares}
              onChange={setShares}
            />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button variant="subtle" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Record payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
