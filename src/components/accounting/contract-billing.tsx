"use client";

import { Building2, CalendarClock, Pencil, Plus, Receipt, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { INVOICE_BADGE } from "~/components/documents/status";
import { ConfirmDialog } from "~/components/shared/confirm-dialog";
import { Field } from "~/components/shared/field";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "~/components/ui/dialog";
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
import { toast } from "~/components/ui/toast";
import { cycleLabel } from "~/lib/documents/i18n";
import { formatMinor, minorUnitFactor } from "~/lib/money";
import { contractBillingCycles } from "~/schemas/contract";
import { api, type RouterOutputs } from "~/trpc/react";

type Billing = RouterOutputs["contract"]["billing"];
type Item = Billing["items"][number];
type Cycle = (typeof contractBillingCycles)[number];
type Repriced = RouterOutputs["contract"]["setBranchCount"];

const day = (d: Date | string | null | undefined) =>
  !d ? "" : (d instanceof Date ? d.toISOString() : d).slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d: Date | string) =>
  new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * A contract's billing: its branch count over time, the recurring charges it
 * bills, which split its payments get, and the invoices it produced.
 */
export function ContractBillingPanel({ contractId }: { contractId: string }) {
  const utils = api.useUtils();
  const { data } = api.contract.billing.useQuery(contractId);
  const { data: splitTemplates } = api.split.templates.useQuery();
  const updateSettings = api.contract.updateBillingSettings.useMutation();
  const generate = api.contract.generateInvoices.useMutation();
  const setBranches = api.contract.setBranchCount.useMutation();
  const deleteBranches = api.contract.deleteBranchCount.useMutation();
  const deleteItem = api.contract.deleteBillingItem.useMutation();

  const [branchDialog, setBranchDialog] = useState(false);
  const [itemDialog, setItemDialog] = useState<Item | "new" | null>(null);
  const [removeItem, setRemoveItem] = useState<Item | null>(null);
  const [result, setResult] = useState<Repriced | null>(null);

  if (!data) return <section className="glass-card h-40 animate-pulse p-4" aria-busy />;
  const fmt = (minor: number) => formatMinor(minor, data.currencyCode);

  async function refresh() {
    await Promise.all([
      utils.contract.billing.invalidate(contractId),
      utils.accounting.invoices.invalidate(),
      utils.document.kit.invalidate(),
    ]);
  }

  async function saveSettings(next: { autoInvoice?: boolean; splitTemplateId?: string | null }) {
    try {
      await updateSettings.mutateAsync({
        id: contractId,
        autoInvoice: next.autoInvoice ?? data!.autoInvoice,
        splitTemplateId: next.splitTemplateId !== undefined ? next.splitTemplateId : data!.splitTemplateId,
      });
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  }

  const perBranchItems = data.items.filter((i) => i.isActive && i.perBranch).length;

  return (
    <section className="glass-card space-y-5 p-4" aria-labelledby="billingHeading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="billingHeading" className="text-lg font-semibold text-ink">
            Billing
          </h2>
          <p className="text-sm text-ink-subtle">
            Recurring charges are invoiced as drafts on each billing date, priced at the branch count in force that day.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={generate.isPending}
          onClick={async () => {
            try {
              const r = await generate.mutateAsync(contractId);
              toast.success(r.created.length ? `Drafted ${r.created.length} invoice(s)` : "Nothing due yet");
              await refresh();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not invoice");
            }
          }}
        >
          <Receipt aria-hidden />
          Invoice due periods now
        </Button>
      </div>

      {data.status !== "ACTIVE" && data.items.length ? (
        <p className="flex items-center gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm text-ink">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          Only active contracts bill automatically. Set the status to Active to start the schedule.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-line-glass-subtle p-3">
          <div className="text-sm text-ink-subtle">Branches now</div>
          <div className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular-nums text-ink">
            <Building2 aria-hidden className="size-5 text-icon-subtle" />
            {data.branchCount ?? "—"}
          </div>
        </div>
        <div className="rounded-md border border-line-glass-subtle p-3">
          <div className="text-sm text-ink-subtle">Next billing</div>
          <div className="mt-1 flex items-center gap-2 text-lg font-semibold text-ink">
            <CalendarClock aria-hidden className="size-5 text-icon-subtle" />
            {data.nextBillingDate ? fmtDate(data.nextBillingDate) : "—"}
          </div>
        </div>
        <label className="flex items-center gap-2.5 rounded-md border border-line-glass-subtle p-3 text-md text-ink">
          <Switch checked={data.autoInvoice} onCheckedChange={(v) => saveSettings({ autoInvoice: v })} />
          Draft invoices automatically
        </label>
        <Field id="ctSplit" label="Payment split">
          <Select
            value={data.splitTemplateId ?? "default"}
            onValueChange={(v) => saveSettings({ splitTemplateId: v === "default" ? null : v })}
          >
            <SelectTrigger id="ctSplit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Workspace default</SelectItem>
              {splitTemplates?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {result ? (
        <div className="space-y-1.5 rounded-md border border-line-glass-subtle bg-surface-raised/50 p-3 text-sm" role="status">
          <p className="text-ink">
            {result.repriced
              ? `${result.repriced} draft invoice(s) re-priced to the new branch count.`
              : "No draft invoices needed re-pricing."}
          </p>
          {result.issued.length ? (
            <>
              <p className="font-medium text-ink">
                Already issued for that period, billed at the old count — correct them with a new invoice or credit:
              </p>
              <ul className="space-y-0.5">
                {result.issued.map((i) => (
                  <li key={i.id}>
                    <Link href={`/accounting/invoices/${i.id}`} className="text-ink-link hover:underline">
                      {i.invoiceNumber}
                    </Link>{" "}
                    <span className="text-ink-subtle">
                      billed for {i.billed ?? "unspecified"} → now {i.now ?? "unspecified"} branch(es)
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => setResult(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      {/* ── branch history ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-md font-semibold text-ink">Branch count history</h3>
          <Button size="sm" variant="secondary" onClick={() => setBranchDialog(true)}>
            <Plus aria-hidden />
            Change branches
          </Button>
        </div>
        {data.branchCounts.length ? (
          <ul className="divide-y divide-line-glass-subtle rounded-md border border-line-glass-subtle">
            {data.branchCounts.map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-3 py-2 text-md">
                <span className="w-32 text-ink-secondary">from {fmtDate(b.effectiveFrom)}</span>
                <span className="font-semibold tabular-nums text-ink">{b.count}</span>
                <span className="flex-1 truncate text-sm text-ink-subtle">{b.note}</span>
                <Button
                  variant="ghost"
                  size="iconSm"
                  aria-label={`Remove the change from ${fmtDate(b.effectiveFrom)}`}
                  onClick={async () => {
                    try {
                      const r = await deleteBranches.mutateAsync(b.id);
                      setResult(r);
                      await refresh();
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not remove");
                    }
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-subtle">
            {perBranchItems
              ? "No branch count yet — per-branch charges are drafted for 1 branch until you set one."
              : "No branch count recorded."}
          </p>
        )}
      </div>

      {/* ── billing items ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-md font-semibold text-ink">Recurring charges</h3>
          <Button size="sm" variant="secondary" onClick={() => setItemDialog("new")}>
            <Plus aria-hidden />
            Add charge
          </Button>
        </div>
        {data.items.length ? (
          <div className="overflow-x-auto rounded-md border border-line-glass-subtle">
            <table className="w-full text-md">
              <thead className="text-start text-sm text-ink-subtle">
                <tr className="border-b border-line-glass-subtle">
                  <th className="px-3 py-2 text-start font-medium">Charge</th>
                  <th className="px-3 py-2 text-end font-medium">Price</th>
                  <th className="px-3 py-2 text-start font-medium">Every</th>
                  <th className="px-3 py-2 text-start font-medium">From – to</th>
                  <th className="px-3 py-2 text-end font-medium">Next bill</th>
                  <th className="w-20" />
                </tr>
              </thead>
              <tbody>
                {data.items.map((i) => {
                  const net = Math.round(i.quantity * i.unitPriceMinor * (1 - i.discountPct / 100));
                  const branches = i.perBranch ? (data.branchCount ?? 1) : 1;
                  return (
                    <tr key={i.id} className={i.isActive ? "" : "opacity-50"}>
                      <td className="px-3 py-2 text-ink">
                        {i.description}
                        {i.perBranch ? <Badge className="ms-2">per branch</Badge> : null}
                        {!i.isActive ? <Badge className="ms-2">paused</Badge> : null}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        {fmt(net)}
                        {i.perBranch ? <span className="text-sm text-ink-subtle"> / branch</span> : null}
                        {i.taxEnabled && i.taxRatePct ? (
                          <div className="text-xs text-ink-subtle">+{i.taxRatePct}% KDV</div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-ink-secondary">{cycleLabel(i.cycle, i.intervalCount, "EN")}</td>
                      <td className="px-3 py-2 text-sm text-ink-secondary">
                        {fmtDate(i.startDate)} – {i.endDate ? fmtDate(i.endDate) : "open"}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums text-ink">
                        {i.isActive ? fmt(net * branches) : "—"}
                      </td>
                      <td className="px-2 py-2 text-end">
                        <Button variant="ghost" size="iconSm" aria-label={`Edit ${i.description}`} onClick={() => setItemDialog(i)}>
                          <Pencil aria-hidden />
                        </Button>
                        <Button variant="ghost" size="iconSm" aria-label={`Remove ${i.description}`} onClick={() => setRemoveItem(i)}>
                          <Trash2 aria-hidden />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-ink-subtle">
            No recurring charges. Accepting a quotation with a contract moves its recurring lines here, or add one.
          </p>
        )}
      </div>

      {/* ── invoices ── */}
      {data.invoices.length ? (
        <div className="space-y-2">
          <h3 className="text-md font-semibold text-ink">Invoices from this contract</h3>
          <ul className="divide-y divide-line-glass-subtle rounded-md border border-line-glass-subtle">
            {data.invoices.map((inv) => (
              <li key={inv.id} className="flex items-center gap-3 px-3 py-2 text-md">
                <Link href={`/accounting/invoices/${inv.id}`} className="font-medium text-ink-link hover:underline">
                  {inv.invoiceNumber}
                </Link>
                <span className="text-sm text-ink-subtle">{fmtDate(inv.issueDate)}</span>
                <Badge variant={INVOICE_BADGE[inv.status] ?? "neutral"}>{inv.status.toLowerCase().replace("_", " ")}</Badge>
                {inv.branchCount ? <span className="text-sm text-ink-subtle">{inv.branchCount} branch(es)</span> : null}
                <span className="ms-auto tabular-nums text-ink">{formatMinor(inv.totalMinor, inv.currencyCode)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <BranchDialog
        open={branchDialog}
        onOpenChange={setBranchDialog}
        current={data.branchCount}
        pending={setBranches.isPending}
        onSubmit={async (v) => {
          try {
            const r = await setBranches.mutateAsync({ contractId, ...v });
            setBranchDialog(false);
            setResult(r);
            toast.success(`Branches set to ${v.count} from ${fmtDate(v.effectiveFrom)}`);
            await refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save");
          }
        }}
      />
      {itemDialog ? (
        <ItemDialog
          contractId={contractId}
          currency={data.currencyCode}
          item={itemDialog === "new" ? null : itemDialog}
          onClose={() => setItemDialog(null)}
          onSaved={refresh}
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(removeItem)}
        onOpenChange={(o) => !o && setRemoveItem(null)}
        title={`Remove “${removeItem?.description ?? ""}”?`}
        description="It stops billing. Invoices already drafted or issued from it keep their lines."
        confirmLabel="Remove"
        onConfirm={async () => {
          if (!removeItem) return;
          await deleteItem.mutateAsync(removeItem.id);
          setRemoveItem(null);
          await refresh();
        }}
      />
    </section>
  );
}

function BranchDialog({
  open,
  onOpenChange,
  current,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: number | null;
  pending: boolean;
  onSubmit: (v: { effectiveFrom: Date; count: number; note: string | null }) => Promise<void>;
}) {
  const [from, setFrom] = useState(today());
  const [count, setCount] = useState(current ? String(current) : "");
  const [note, setNote] = useState("");
  const n = Math.round(Number(count));
  const valid = count.trim() !== "" && Number.isFinite(n) && n >= 0 && Boolean(from);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Change the number of branches"
        description="Applies to every billing date on or after the date you pick. Draft invoices from then on are re-priced; issued ones are listed for correction."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="brFrom" label="Effective from" required>
            <Input id="brFrom" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field id="brCount" label="Branches" required hint={current !== null ? `Currently ${current}.` : undefined}>
            <Input
              id="brCount"
              type="number"
              min={0}
              step={1}
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field id="brNote" label="Note">
              <Input
                id="brNote"
                value={note}
                placeholder="e.g. Opened the Ankara branch"
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="subtle" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            loading={pending}
            disabled={!valid}
            onClick={() => onSubmit({ effectiveFrom: utc(from), count: n, note: note.trim() || null })}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemDialog({
  contractId,
  currency,
  item,
  onClose,
  onSaved,
}: {
  contractId: string;
  currency: string;
  item: Item | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const save = api.contract.saveBillingItem.useMutation();
  const factor = minorUnitFactor(currency);
  const [f, setF] = useState({
    description: item?.description ?? "",
    details: item?.details ?? "",
    unit: item?.unit ?? "",
    quantity: String(item?.quantity ?? 1),
    price: item ? String(item.unitPriceMinor / factor) : "",
    discountPct: String(item?.discountPct ?? 0),
    perBranch: item?.perBranch ?? false,
    cycle: (item?.cycle ?? "MONTHLY") as Cycle,
    intervalCount: String(item?.intervalCount ?? 1),
    startDate: day(item?.startDate) || today(),
    endDate: day(item?.endDate),
    taxEnabled: item?.taxEnabled ?? true,
    taxRatePct: String(item?.taxRatePct ?? 20),
    isActive: item?.isActive ?? true,
  });
  const set = (patch: Partial<typeof f>) => setF((prev) => ({ ...prev, ...patch }));

  async function submit() {
    try {
      await save.mutateAsync({
        id: item?.id,
        contractId,
        description: f.description,
        details: f.details.trim() || null,
        unit: f.unit.trim() || null,
        quantity: Number(f.quantity) || 0,
        unitPriceMinor: Math.round((Number(f.price) || 0) * factor),
        discountPct: Number(f.discountPct) || 0,
        perBranch: f.perBranch,
        cycle: f.cycle,
        intervalCount: f.cycle === "EVERY_N_MONTHS" ? Math.max(1, Math.round(Number(f.intervalCount) || 1)) : 1,
        startDate: utc(f.startDate),
        endDate: f.endDate ? utc(f.endDate) : null,
        taxEnabled: f.taxEnabled,
        taxRatePct: Number(f.taxRatePct) || 0,
        isActive: f.isActive,
      });
      toast.success(item ? "Charge updated" : "Charge added");
      onClose();
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title={item ? "Edit recurring charge" : "Add a recurring charge"}
        description="A price change applies to invoices drafted from now on; existing invoices keep theirs."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-4">
            <Field id="biDesc" label="Description" required>
              <Input id="biDesc" dir="auto" value={f.description} onChange={(e) => set({ description: e.target.value })} />
            </Field>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <Field id="biDetails" label="Details">
              <Textarea id="biDetails" dir="auto" rows={2} value={f.details} onChange={(e) => set({ details: e.target.value })} />
            </Field>
          </div>
          <Field id="biPrice" label={`Unit price (${currency})`} required>
            <Input id="biPrice" type="number" step="any" value={f.price} onChange={(e) => set({ price: e.target.value })} />
          </Field>
          <Field id="biQty" label="Quantity">
            <Input id="biQty" type="number" step="any" value={f.quantity} onChange={(e) => set({ quantity: e.target.value })} />
          </Field>
          <Field id="biDisc" label="Discount %">
            <Input id="biDisc" type="number" min={0} max={100} value={f.discountPct} onChange={(e) => set({ discountPct: e.target.value })} />
          </Field>
          <Field id="biUnit" label="Unit">
            <Input id="biUnit" dir="auto" value={f.unit} onChange={(e) => set({ unit: e.target.value })} />
          </Field>
          <Field id="biCycle" label="Billed">
            <Select value={f.cycle} onValueChange={(v) => set({ cycle: v as Cycle })}>
              <SelectTrigger id="biCycle">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {contractBillingCycles.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c === "EVERY_N_MONTHS" ? "Every N months" : cycleLabel(c, 1, "EN")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {f.cycle === "EVERY_N_MONTHS" ? (
            <Field id="biInt" label="Every … months">
              <Input id="biInt" type="number" min={1} value={f.intervalCount} onChange={(e) => set({ intervalCount: e.target.value })} />
            </Field>
          ) : null}
          <Field id="biStart" label="First billing date" required>
            <Input id="biStart" type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </Field>
          <Field id="biEnd" label="Ends">
            <Input id="biEnd" type="date" value={f.endDate} onChange={(e) => set({ endDate: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2.5 text-md text-ink">
            <Switch checked={f.perBranch} onCheckedChange={(v) => set({ perBranch: v })} />
            Price per branch
          </label>
          <div className="flex items-center gap-2.5 text-md text-ink">
            <Switch aria-label="Charge KDV" checked={f.taxEnabled} onCheckedChange={(v) => set({ taxEnabled: v })} />
            KDV
            <Input
              aria-label="KDV rate"
              type="number"
              min={0}
              max={100}
              className="h-8 w-16"
              disabled={!f.taxEnabled}
              value={f.taxRatePct}
              onChange={(e) => set({ taxRatePct: e.target.value })}
            />
            %
          </div>
          <label className="flex items-center gap-2.5 text-md text-ink">
            <Switch checked={f.isActive} onCheckedChange={(v) => set({ isActive: v })} />
            Billing
          </label>
        </div>
        <DialogFooter>
          <Button variant="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!f.description.trim() || !f.startDate} onClick={submit}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
