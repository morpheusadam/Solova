"use client";

import {
  Ban,
  CalendarClock,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";

import { ConfirmDialog } from "~/components/shared/confirm-dialog";
import { Field } from "~/components/shared/field";
import { MoneyText, useMoney } from "~/components/shared/money";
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
import { EmptyState } from "~/components/ui/empty-state";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { toast } from "~/components/ui/toast";
import { minorUnitFactor } from "~/lib/money";
import { cn } from "~/lib/utils";
import { paymentMethods, recurringCycles } from "~/schemas/accounting";
import { api, type RouterOutputs } from "~/trpc/react";

type Expense = RouterOutputs["accounting"]["expenses"][number];
type Plan = RouterOutputs["accounting"]["recurringExpenses"][number];
type Method = (typeof paymentMethods)[number];
type Cycle = (typeof recurringCycles)[number];

const CYCLE_LABEL: Record<Cycle, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  SEMI_ANNUAL: "Every 6 months",
  YEARLY: "Yearly",
  EVERY_N_MONTHS: "Every N months",
};

const dateInput = (d: Date | string | null | undefined) =>
  !d ? "" : (d instanceof Date ? d.toISOString() : d).slice(0, 10);
const utcDate = (s: string) => new Date(`${s}T00:00:00Z`);
const fmtDate = (d: Date | string) =>
  new Date(d).toLocaleDateString(undefined, { timeZone: "UTC" });

function cycleText(plan: Pick<Plan, "cycle" | "intervalCount">) {
  if (plan.cycle === "EVERY_N_MONTHS") return `Every ${plan.intervalCount} months`;
  return CYCLE_LABEL[plan.cycle as Cycle] ?? plan.cycle;
}

// ── shared pickers ───────────────────────────────────────────────────────────

function useExpenseLists() {
  const { data: accounts } = api.accounting.accountOptions.useQuery();
  const { data: companies } = api.company.list.useQuery({});
  const { data: settings } = api.settings.get.useQuery();
  return {
    expenseAccounts: accounts?.filter((a) => a.type === "EXPENSE" && a.parentId) ?? [],
    companies: companies ?? [],
    defaultRate: settings?.defaultTaxRatePct ?? 20,
  };
}

function CategorySelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const { expenseAccounts } = useExpenseLists();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id}>
        <SelectValue placeholder="Select…" />
      </SelectTrigger>
      <SelectContent>
        {expenseAccounts.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.code} {a.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function CompanySelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const { companies } = useExpenseLists();
  return (
    <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? "" : v)}>
      <SelectTrigger id={id}>
        <SelectValue placeholder="General expense" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">General expense</SelectItem>
        {companies.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MethodSelect({ id, value, onChange }: { id: string; value: Method; onChange: (v: Method) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Method)}>
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {paymentMethods.map((m) => (
          <SelectItem key={m} value={m}>
            {m.charAt(0) + m.slice(1).toLowerCase()}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Amount + KDV fields. The amount can be typed net or KDV-inclusive (what a
 * receipt usually shows); the net amount is what gets stored.
 */
function AmountWithTax({
  idPrefix,
  currency,
  amount,
  onAmount,
  inclusive,
  onInclusive,
  taxEnabled,
  onTaxEnabled,
  rate,
  onRate,
  amountLabel = "Amount",
}: {
  idPrefix: string;
  currency: string;
  amount: string;
  onAmount: (v: string) => void;
  inclusive: boolean;
  onInclusive: (v: boolean) => void;
  taxEnabled: boolean;
  onTaxEnabled: (v: boolean) => void;
  rate: string;
  onRate: (v: string) => void;
  amountLabel?: string;
}) {
  const factor = minorUnitFactor(currency);
  const { netMinor, taxMinor } = splitAmount(amount, inclusive, taxEnabled, rate, factor);
  return (
    <>
      <Field id={`${idPrefix}Amount`} label={`${amountLabel} (${currency})`} required>
        <Input
          id={`${idPrefix}Amount`}
          type="number"
          min={0}
          step={factor === 1 ? 1 : 0.01}
          value={amount}
          onChange={(e) => onAmount(e.target.value)}
        />
      </Field>
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-md font-medium text-ink">
            <Switch checked={taxEnabled} onCheckedChange={onTaxEnabled} aria-label="KDV applies" />
            KDV
          </label>
          {taxEnabled ? (
            <label className="flex items-center gap-1.5 text-sm text-ink-secondary">
              <Checkbox checked={inclusive} onCheckedChange={(v) => onInclusive(v === true)} />
              Amount includes KDV
            </label>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Input
            aria-label="KDV rate %"
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={rate}
            disabled={!taxEnabled}
            onChange={(e) => onRate(e.target.value)}
            className="w-24"
          />
          <span className="text-sm text-ink-subtle">%</span>
          {taxEnabled && netMinor > 0 ? (
            <span className="ms-auto text-sm text-ink-secondary">
              net <MoneyText minor={netMinor} currency={currency} /> + KDV{" "}
              <MoneyText minor={taxMinor} currency={currency} />
            </span>
          ) : null}
        </div>
      </div>
    </>
  );
}

function splitAmount(amount: string, inclusive: boolean, taxEnabled: boolean, rate: string, factor: number) {
  const typed = Math.round((parseFloat(amount) || 0) * factor);
  const pct = taxEnabled ? Math.max(0, parseFloat(rate) || 0) : 0;
  const netMinor = inclusive && pct > 0 ? Math.round(typed / (1 + pct / 100)) : typed;
  const taxMinor = Math.round((netMinor * pct) / 100);
  return { netMinor, taxMinor };
}

// ── expense dialog (create + edit) ───────────────────────────────────────────

function ExpenseDialog({
  open,
  onOpenChange,
  expense,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expense: Expense | null;
}) {
  const utils = api.useUtils();
  const money = useMoney();
  const factor = minorUnitFactor(money.currency);
  const { defaultRate } = useExpenseLists();

  const [description, setDescription] = useState("");
  const [vendor, setVendor] = useState("");
  const [categoryAccountId, setCategoryAccountId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [amount, setAmount] = useState("");
  const [inclusive, setInclusive] = useState(false);
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [rate, setRate] = useState(String(defaultRate));
  const [method, setMethod] = useState<Method>("BANK");
  const [spentAt, setSpentAt] = useState(dateInput(new Date()));
  const [billable, setBillable] = useState(false);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setDescription(expense?.description ?? "");
    setVendor(expense?.vendor ?? "");
    setCategoryAccountId(expense?.categoryAccountId ?? "");
    setCompanyId(expense?.companyId ?? "");
    setAmount(expense ? String(expense.amountMinor / factor) : "");
    setInclusive(false);
    setTaxEnabled(expense?.taxEnabled ?? false);
    setRate(String(expense?.taxEnabled ? expense.taxRatePct : defaultRate));
    setMethod((expense?.method as Method | undefined) ?? "BANK");
    setSpentAt(dateInput(expense?.spentAt ?? new Date()));
    setBillable(expense?.billable ?? false);
    setNotes(expense?.notes ?? "");
  }, [open, expense, factor, defaultRate]);

  const create = api.accounting.createExpense.useMutation();
  const update = api.accounting.updateExpense.useMutation();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { netMinor } = splitAmount(amount, inclusive, taxEnabled, rate, factor);
    if (!description.trim()) return toast.error("Describe the expense.");
    if (!categoryAccountId) return toast.error("Pick a category.");
    if (netMinor <= 0) return toast.error("Enter a positive amount.");
    const data = {
      description: description.trim(),
      vendor: vendor.trim() || null,
      categoryAccountId,
      companyId: companyId || null,
      amountMinor: netMinor,
      taxEnabled,
      taxRatePct: taxEnabled ? parseFloat(rate) || 0 : 0,
      method,
      spentAt: utcDate(spentAt),
      billable,
      notes: notes.trim() || null,
    };
    try {
      if (expense) {
        await update.mutateAsync({ id: expense.id, data });
        toast.success("Expense updated — the old entry was reversed and the corrected one posted");
      } else {
        await create.mutateAsync(data);
        toast.success("Expense recorded and posted to the ledger");
      }
      await Promise.all([utils.accounting.invalidate(), utils.dashboard.invalidate()]);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the expense");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={expense ? "Edit expense" : "New expense"}
        description={
          expense?.recurringExpense
            ? `Generated by the “${expense.recurringExpense.name}” subscription. Editing this one billing does not change the plan's price.`
            : "Posts DR category (+ KDV receivable) / CR bank or cash."
        }
      >
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <Field id="expDesc" label="Description" required>
            <Input id="expDesc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="VPS hosting…" />
          </Field>
          <Field id="expVendor" label="Vendor">
            <Input id="expVendor" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Hetzner…" />
          </Field>
          <Field id="expCategory" label="Category" required>
            <CategorySelect id="expCategory" value={categoryAccountId} onChange={setCategoryAccountId} />
          </Field>
          <Field id="expCompany" label="Company (if billable / related)">
            <CompanySelect id="expCompany" value={companyId} onChange={setCompanyId} />
          </Field>
          <AmountWithTax
            idPrefix="exp"
            currency={money.currency}
            amount={amount}
            onAmount={setAmount}
            inclusive={inclusive}
            onInclusive={setInclusive}
            taxEnabled={taxEnabled}
            onTaxEnabled={setTaxEnabled}
            rate={rate}
            onRate={setRate}
          />
          <Field id="expDate" label="Spent on" required>
            <Input id="expDate" type="date" value={spentAt} onChange={(e) => setSpentAt(e.target.value)} />
          </Field>
          <Field id="expMethod" label="Paid from">
            <MethodSelect id="expMethod" value={method} onChange={setMethod} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="expNotes" label="Notes">
              <Textarea id="expNotes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-md text-ink sm:col-span-2">
            <Checkbox checked={billable} onCheckedChange={(v) => setBillable(v === true)} />
            Billable to the client
          </label>
          <DialogFooter className="sm:col-span-2">
            <Button variant="subtle" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending || update.isPending}>
              {expense ? "Save changes" : "Record expense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── subscription plan dialog ─────────────────────────────────────────────────

function PlanDialog({
  open,
  onOpenChange,
  plan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: Plan | null;
}) {
  const utils = api.useUtils();
  const money = useMoney();
  const factor = minorUnitFactor(money.currency);
  const { defaultRate } = useExpenseLists();

  const [name, setName] = useState("");
  const [vendor, setVendor] = useState("");
  const [categoryAccountId, setCategoryAccountId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [cycle, setCycle] = useState<Cycle>("MONTHLY");
  const [intervalCount, setIntervalCount] = useState("1");
  const [startDate, setStartDate] = useState(dateInput(new Date()));
  const [endDate, setEndDate] = useState("");
  const [amount, setAmount] = useState("");
  const [inclusive, setInclusive] = useState(false);
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [rate, setRate] = useState(String(defaultRate));
  const [method, setMethod] = useState<Method>("CARD");
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(plan?.name ?? "");
    setVendor(plan?.vendor ?? "");
    setCategoryAccountId(plan?.categoryAccountId ?? "");
    setCompanyId(plan?.companyId ?? "");
    setCycle((plan?.cycle as Cycle | undefined) ?? "MONTHLY");
    setIntervalCount(String(plan?.intervalCount ?? 1));
    setStartDate(dateInput(plan?.startDate ?? new Date()));
    setEndDate(dateInput(plan?.endDate));
    setAmount("");
    setInclusive(false);
    setTaxEnabled(plan?.taxEnabled ?? false);
    setRate(String(plan?.taxEnabled ? plan.taxRatePct : defaultRate));
    setMethod((plan?.method as Method | undefined) ?? "CARD");
    setIsActive(plan?.isActive ?? true);
    setNotes(plan?.notes ?? "");
  }, [open, plan, defaultRate]);

  const create = api.accounting.createRecurringExpense.useMutation();
  const update = api.accounting.updateRecurringExpense.useMutation();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast.error("Name the subscription.");
    if (!categoryAccountId) return toast.error("Pick a category.");
    const fields = {
      name: name.trim(),
      vendor: vendor.trim() || null,
      categoryAccountId,
      companyId: companyId || null,
      cycle,
      intervalCount: cycle === "EVERY_N_MONTHS" ? Math.max(1, parseInt(intervalCount) || 1) : 1,
      startDate: utcDate(startDate),
      endDate: endDate ? utcDate(endDate) : null,
      method,
      taxEnabled,
      taxRatePct: taxEnabled ? parseFloat(rate) || 0 : 0,
      isActive,
      notes: notes.trim() || null,
    };
    try {
      if (plan) {
        await update.mutateAsync({ id: plan.id, ...fields });
        toast.success("Subscription updated");
      } else {
        const { netMinor } = splitAmount(amount, inclusive, taxEnabled, rate, factor);
        if (netMinor <= 0) return toast.error("Enter the price per billing.");
        await create.mutateAsync({ ...fields, amountMinor: netMinor });
        toast.success("Subscription added — past-due billings were generated");
      }
      await Promise.all([utils.accounting.invalidate(), utils.dashboard.invalidate()]);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the subscription");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        wide
        title={plan ? `Edit ${plan.name}` : "New subscription"}
        description={
          plan
            ? "Plan details. To change the price, use “Change price” so past billings keep their old amount."
            : "An expense is recorded automatically on every billing date."
        }
      >
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <Field id="planName" label="Name" required>
            <Input id="planName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Figma Professional" />
          </Field>
          <Field id="planVendor" label="Vendor">
            <Input id="planVendor" value={vendor} onChange={(e) => setVendor(e.target.value)} />
          </Field>
          <Field id="planCategory" label="Category" required>
            <CategorySelect id="planCategory" value={categoryAccountId} onChange={setCategoryAccountId} />
          </Field>
          <Field id="planCompany" label="Company (if for a client)">
            <CompanySelect id="planCompany" value={companyId} onChange={setCompanyId} />
          </Field>
          <Field id="planCycle" label="Billed">
            <div className="flex gap-2">
              <Select value={cycle} onValueChange={(v) => setCycle(v as Cycle)}>
                <SelectTrigger id="planCycle">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {recurringCycles.map((c) => (
                    <SelectItem key={c} value={c}>
                      {CYCLE_LABEL[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {cycle === "EVERY_N_MONTHS" ? (
                <Input
                  aria-label="Months between billings"
                  type="number"
                  min={1}
                  max={60}
                  value={intervalCount}
                  onChange={(e) => setIntervalCount(e.target.value)}
                  className="w-20"
                />
              ) : null}
            </div>
          </Field>
          <Field id="planMethod" label="Paid from">
            <MethodSelect id="planMethod" value={method} onChange={setMethod} />
          </Field>
          <Field id="planStart" label="First billing date" required hint="Billings repeat on this day of the month.">
            <Input id="planStart" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field id="planEnd" label="Ends (optional)">
            <Input id="planEnd" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
          {!plan ? (
            <AmountWithTax
              idPrefix="plan"
              currency={money.currency}
              amount={amount}
              onAmount={setAmount}
              inclusive={inclusive}
              onInclusive={setInclusive}
              taxEnabled={taxEnabled}
              onTaxEnabled={setTaxEnabled}
              rate={rate}
              onRate={setRate}
              amountLabel="Price per billing"
            />
          ) : (
            <div className="sm:col-span-2">
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-md font-medium text-ink">
                  <Switch checked={taxEnabled} onCheckedChange={setTaxEnabled} aria-label="KDV applies" />
                  KDV
                </label>
                <Input
                  aria-label="KDV rate %"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={rate}
                  disabled={!taxEnabled}
                  onChange={(e) => setRate(e.target.value)}
                  className="w-24"
                />
                <span className="text-sm text-ink-subtle">% — applies to billings generated from now on</span>
              </div>
            </div>
          )}
          <div className="sm:col-span-2">
            <Field id="planNotes" label="Notes">
              <Textarea id="planNotes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-md text-ink sm:col-span-2">
            <Switch checked={isActive} onCheckedChange={setIsActive} />
            Active — generate billings automatically
          </label>
          <DialogFooter className="sm:col-span-2">
            <Button variant="subtle" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending || update.isPending}>
              {plan ? "Save plan" : "Add subscription"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── price change + history ───────────────────────────────────────────────────

function PriceDialog({
  open,
  onOpenChange,
  plan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: Plan | null;
}) {
  const utils = api.useUtils();
  const money = useMoney();
  const factor = minorUnitFactor(money.currency);
  const [amount, setAmount] = useState("");
  const [inclusive, setInclusive] = useState(false);
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [applyToGenerated, setApplyToGenerated] = useState(true);

  useEffect(() => {
    if (!open || !plan) return;
    setAmount("");
    setInclusive(false);
    setNote("");
    setApplyToGenerated(true);
    // Default to the most recent billing date, the usual "it already went up" case.
    setFrom(dateInput(plan.nextDate ?? new Date()));
  }, [open, plan]);

  const setRate = api.accounting.setRecurringRate.useMutation();
  const deleteRate = api.accounting.deleteRecurringRate.useMutation();
  const { data: billings } = api.accounting.expenses.useQuery(
    { recurringExpenseId: plan?.id, includeVoided: false },
    { enabled: open && !!plan },
  );
  if (!plan) return null;

  const pct = plan.taxEnabled ? plan.taxRatePct : 0;
  const affected = billings?.filter((b) => from && dateInput(b.occurrenceDate ?? b.spentAt) >= from).length ?? 0;

  async function refresh() {
    await Promise.all([utils.accounting.invalidate(), utils.dashboard.invalidate()]);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { netMinor } = splitAmount(amount, inclusive, pct > 0, String(pct), factor);
    if (netMinor <= 0) return toast.error("Enter the new price.");
    if (!from) return toast.error("Pick the date the new price applies from.");
    try {
      const result = await setRate.mutateAsync({
        recurringExpenseId: plan!.id,
        effectiveFrom: utcDate(from),
        amountMinor: netMinor,
        note: note.trim() || null,
        applyToGenerated,
      });
      toast.success(
        result.corrected
          ? `Price updated — ${result.corrected} existing billing${result.corrected === 1 ? "" : "s"} corrected`
          : "Price updated",
      );
      await refresh();
      setAmount("");
      setNote("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change the price");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide title={`Price of ${plan.name}`} description="Each price applies from its date until the next one.">
        <div className="space-y-5">
          <div className="glass-card overflow-x-auto">
            <table className="w-full text-md">
              <thead>
                <tr className="border-b border-line text-sm text-ink-subtle">
                  <th scope="col" className="px-3 py-2 text-start font-medium">From</th>
                  <th scope="col" className="px-3 py-2 text-end font-medium">Net price</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">Note</th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...plan.rates].reverse().map((r) => (
                  <tr key={r.id} className="border-b border-line-glass-subtle">
                    <td className="px-3 py-2 text-ink">{fmtDate(r.effectiveFrom)}</td>
                    <td className="px-3 py-2 text-end font-medium text-ink">
                      <MoneyText minor={r.amountMinor} />
                    </td>
                    <td className="px-3 py-2 text-ink-secondary">{r.note ?? "—"}</td>
                    <td className="px-3 py-2 text-end">
                      {plan.rates.length > 1 ? (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label={`Remove the price from ${fmtDate(r.effectiveFrom)}`}
                          loading={deleteRate.isPending}
                          onClick={async () => {
                            if (!confirm("Remove this price? Billings it covered are re-priced from the previous price.")) return;
                            try {
                              const res = await deleteRate.mutateAsync({ id: r.id, applyToGenerated: true });
                              toast.success(res.corrected ? `Removed — ${res.corrected} billing(s) corrected` : "Removed");
                              await refresh();
                            } catch (error) {
                              toast.error(error instanceof Error ? error.message : "Could not remove");
                            }
                          }}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
            <h3 className="text-md font-semibold text-ink sm:col-span-2">Change price</h3>
            <Field id="rateAmount" label={`New price per billing (${money.currency})`} required>
              <Input
                id="rateAmount"
                type="number"
                min={0}
                step={factor === 1 ? 1 : 0.01}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
            <Field id="rateFrom" label="Applies from" required>
              <Input id="rateFrom" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            {pct > 0 ? (
              <label className="flex items-center gap-2 text-sm text-ink-secondary sm:col-span-2">
                <Checkbox checked={inclusive} onCheckedChange={(v) => setInclusive(v === true)} />
                The price I typed includes KDV ({pct}%)
              </label>
            ) : null}
            <div className="sm:col-span-2">
              <Field id="rateNote" label="Note">
                <Input id="rateNote" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Price increase…" />
              </Field>
            </div>
            <label className="flex items-start gap-2 text-md text-ink sm:col-span-2">
              <Checkbox
                className="mt-0.5"
                checked={applyToGenerated}
                onCheckedChange={(v) => setApplyToGenerated(v === true)}
              />
              <span>
                Also correct billings already recorded from this date
                <span className="block text-sm text-ink-subtle">
                  {affected
                    ? `${affected} existing billing${affected === 1 ? "" : "s"} will be re-posted at the new price (reversal + corrected entry).`
                    : "No billings recorded from this date yet."}
                </span>
              </span>
            </label>
            <DialogFooter className="sm:col-span-2">
              <Button variant="subtle" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button type="submit" loading={setRate.isPending}>
                Save new price
              </Button>
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── views ────────────────────────────────────────────────────────────────────

function ExpensesList({
  planFilter,
  onClearPlan,
  onEdit,
}: {
  planFilter: Plan | null;
  onClearPlan: () => void;
  onEdit: (e: Expense) => void;
}) {
  const utils = api.useUtils();
  const [showVoided, setShowVoided] = useState(false);
  const { data: expenses, isLoading } = api.accounting.expenses.useQuery({
    includeVoided: showVoided,
    recurringExpenseId: planFilter?.id,
  });
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const voidExpense = api.accounting.voidExpense.useMutation();

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {planFilter ? (
          <Badge variant="info">
            Billings of {planFilter.name}
            <button type="button" className="ms-1.5 underline" onClick={onClearPlan}>
              show all
            </button>
          </Badge>
        ) : null}
        <label className="ms-auto flex items-center gap-2 text-sm text-ink-secondary">
          <Switch checked={showVoided} onCheckedChange={setShowVoided} />
          Show voided
        </label>
      </div>
      {isLoading ? (
        <Skeleton className="h-96" />
      ) : !expenses?.length ? (
        <EmptyState
          icon={Wallet}
          title="No expenses"
          description="Track software, hosting and fees; each posts a balanced ledger entry. Add a subscription for anything billed on a schedule."
        />
      ) : (
        <div className="glass-card overflow-x-auto">
          <table className="w-full min-w-[760px] text-md">
            <thead>
              <tr className="border-b border-line text-sm text-ink-subtle">
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Date</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Description</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Category</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Company</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">Net</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">KDV</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">Total</th>
                <th scope="col" className="px-4 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((e) => {
                const voided = Boolean(e.voidedAt);
                return (
                  <tr key={e.id} className={cn("border-b border-line-glass-subtle", voided && "opacity-50")}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-ink-secondary">{fmtDate(e.spentAt)}</td>
                    <td className="px-4 py-2.5">
                      <span className={cn("font-medium text-ink", voided && "line-through")}>{e.description}</span>
                      <span className="flex flex-wrap gap-1.5 text-sm text-ink-subtle">
                        {e.vendor ? <span>{e.vendor}</span> : null}
                        {e.recurringExpense ? (
                          <span className="inline-flex items-center gap-0.5">
                            <Repeat aria-hidden className="size-3" />
                            {e.recurringExpense.name}
                          </span>
                        ) : null}
                        {voided ? <span>voided</span> : null}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {e.categoryAccount.code} {e.categoryAccount.name}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">{e.company?.name ?? "—"}</td>
                    <td className="px-4 py-2.5 text-end text-ink-secondary">
                      <MoneyText minor={e.amountMinor} />
                    </td>
                    <td className="px-4 py-2.5 text-end text-ink-secondary">
                      {e.taxMinor ? <MoneyText minor={e.taxMinor} /> : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-end font-semibold text-ink-danger">
                      <MoneyText minor={e.totalMinor} />
                    </td>
                    <td className="px-2 py-2.5 text-end">
                      {!voided ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="iconSm" aria-label={`Actions for ${e.description}`}>
                              <MoreHorizontal aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => onEdit(e)}>
                              <Pencil aria-hidden />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setVoiding(e)}>
                              <Ban aria-hidden />
                              Void
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={voiding !== null}
        onOpenChange={(o) => !o && setVoiding(null)}
        title="Void expense?"
        description={
          voiding?.recurringExpense
            ? "Its ledger entry is reversed. The subscription will not record this billing date again."
            : "Its ledger entry is reversed; the expense stays listed as voided."
        }
        confirmLabel="Void"
        onConfirm={async () => {
          if (!voiding) return;
          await voidExpense.mutateAsync(voiding.id);
          toast.success("Expense voided");
          await Promise.all([utils.accounting.invalidate(), utils.dashboard.invalidate()]);
          setVoiding(null);
        }}
      />
    </>
  );
}

function SubscriptionsList({
  onEdit,
  onPrice,
  onShowBillings,
  onNew,
}: {
  onEdit: (p: Plan) => void;
  onPrice: (p: Plan) => void;
  onShowBillings: (p: Plan) => void;
  onNew: () => void;
}) {
  const utils = api.useUtils();
  const { data: plans, isLoading } = api.accounting.recurringExpenses.useQuery();
  const [deleting, setDeleting] = useState<Plan | null>(null);
  const remove = api.accounting.deleteRecurringExpense.useMutation();
  const update = api.accounting.updateRecurringExpense.useMutation();

  if (isLoading) return <Skeleton className="h-72" />;
  if (!plans?.length) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No subscriptions"
        description="Add hosting, software and other plans billed monthly or yearly. Each billing date records an expense by itself, and price changes can be applied from any date."
        action={
          <Button onClick={onNew}>
            <Plus aria-hidden />
            New subscription
          </Button>
        }
      />
    );
  }

  const monthly = plans
    .filter((p) => p.isActive)
    .reduce((sum, p) => {
      const months =
        p.cycle === "WEEKLY" ? 12 / 52 : p.cycle === "MONTHLY" ? 1 : p.cycle === "QUARTERLY" ? 3 : p.cycle === "SEMI_ANNUAL" ? 6 : p.cycle === "YEARLY" ? 12 : p.intervalCount;
      return sum + p.currentAmountMinor / months;
    }, 0);

  return (
    <>
      <p className="mb-3 text-md text-ink-secondary">
        Active subscriptions cost about{" "}
        <strong className="text-ink">
          <MoneyText minor={Math.round(monthly)} />
        </strong>{" "}
        a month (net of KDV).
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((p) => (
          <article key={p.id} className={cn("glass-card flex flex-col gap-3 p-4", !p.isActive && "opacity-60")}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-ink">{p.name}</h3>
                <p className="truncate text-sm text-ink-subtle">
                  {[p.vendor, p.categoryAccount.name, p.company?.name].filter(Boolean).join(" · ")}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="iconSm" aria-label={`Actions for ${p.name}`}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => onEdit(p)}>
                    <Pencil aria-hidden />
                    Edit plan
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onPrice(p)}>
                    <History aria-hidden />
                    Change price / history
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onShowBillings(p)}>
                    <Wallet aria-hidden />
                    Show billings
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={async () => {
                      await update.mutateAsync({
                        id: p.id,
                        name: p.name,
                        vendor: p.vendor,
                        categoryAccountId: p.categoryAccountId,
                        companyId: p.companyId,
                        cycle: p.cycle as Cycle,
                        intervalCount: p.intervalCount,
                        startDate: new Date(p.startDate),
                        endDate: p.endDate ? new Date(p.endDate) : null,
                        method: p.method as Method,
                        taxEnabled: p.taxEnabled,
                        taxRatePct: p.taxRatePct,
                        isActive: !p.isActive,
                        notes: p.notes,
                      });
                      await utils.accounting.invalidate();
                    }}
                  >
                    <RefreshCw aria-hidden />
                    {p.isActive ? "Pause" : "Resume"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDeleting(p)}>
                    <Trash2 aria-hidden />
                    Delete plan
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-semibold text-ink">
                <MoneyText minor={p.currentAmountMinor} />
              </span>
              <span className="text-sm text-ink-subtle">
                / {cycleText(p).toLowerCase()}
                {p.taxEnabled ? ` + KDV ${p.taxRatePct}%` : ""}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-1 text-sm">
              <dt className="text-ink-subtle">Next billing</dt>
              <dd className="text-end text-ink">
                {p.isActive && p.nextDate ? (
                  <>
                    {fmtDate(p.nextDate)}
                    {p.nextAmountMinor !== null && p.nextAmountMinor !== p.currentAmountMinor ? (
                      <span className="block text-ink-warning">
                        new price <MoneyText minor={p.nextAmountMinor} />
                      </span>
                    ) : null}
                  </>
                ) : p.isActive ? (
                  "ended"
                ) : (
                  "paused"
                )}
              </dd>
              <dt className="text-ink-subtle">Recorded</dt>
              <dd className="text-end text-ink">
                <button type="button" className="text-ink-link hover:underline" onClick={() => onShowBillings(p)}>
                  {p.generatedCount} billing{p.generatedCount === 1 ? "" : "s"}
                </button>
              </dd>
              <dt className="text-ink-subtle">Since</dt>
              <dd className="text-end text-ink">{fmtDate(p.startDate)}</dd>
            </dl>
            <Button variant="secondary" size="sm" className="mt-auto self-start" onClick={() => onPrice(p)}>
              <History aria-hidden />
              Change price
            </Button>
          </article>
        ))}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "plan"}?`}
        description="No new billings are recorded. Expenses it already recorded stay in the books."
        onConfirm={async () => {
          if (!deleting) return;
          await remove.mutateAsync(deleting.id);
          toast.success("Subscription deleted");
          await utils.accounting.invalidate();
          setDeleting(null);
        }}
      />
    </>
  );
}

export function ExpensesTab() {
  const utils = api.useUtils();
  const [view, setView] = useState<"expenses" | "subscriptions">("expenses");
  const [expenseDialog, setExpenseDialog] = useState<{ open: boolean; expense: Expense | null }>({
    open: false,
    expense: null,
  });
  const [planDialog, setPlanDialog] = useState<{ open: boolean; plan: Plan | null }>({ open: false, plan: null });
  const [pricePlanId, setPricePlanId] = useState<string | null>(null);
  const [planFilter, setPlanFilter] = useState<Plan | null>(null);
  const { data: plans } = api.accounting.recurringExpenses.useQuery();
  const pricePlan = plans?.find((p) => p.id === pricePlanId) ?? null;
  const generate = api.accounting.generateRecurringExpenses.useMutation({
    onSuccess: async (r) => {
      toast.success(r.created ? `${r.created} billing(s) recorded` : "Everything is up to date");
      await utils.accounting.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Expenses view" className="glass-chip inline-flex rounded-full p-0.5">
          {(["expenses", "subscriptions"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                "rounded-full px-3.5 py-1 text-sm font-medium transition-colors",
                view === v ? "bg-primary text-ink-onprimary" : "text-ink-secondary hover:text-ink",
              )}
            >
              {v === "expenses" ? "All expenses" : `Subscriptions${plans?.length ? ` (${plans.length})` : ""}`}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {view === "subscriptions" ? (
            <Button variant="ghost" onClick={() => generate.mutate()} loading={generate.isPending}>
              <RefreshCw aria-hidden />
              Record due billings
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => setPlanDialog({ open: true, plan: null })}>
            <Repeat aria-hidden />
            New subscription
          </Button>
          <Button onClick={() => setExpenseDialog({ open: true, expense: null })}>
            <Plus aria-hidden />
            New expense
          </Button>
        </div>
      </div>

      {view === "expenses" ? (
        <ExpensesList
          planFilter={planFilter}
          onClearPlan={() => setPlanFilter(null)}
          onEdit={(expense) => setExpenseDialog({ open: true, expense })}
        />
      ) : (
        <SubscriptionsList
          onNew={() => setPlanDialog({ open: true, plan: null })}
          onEdit={(plan) => setPlanDialog({ open: true, plan })}
          onPrice={(plan) => setPricePlanId(plan.id)}
          onShowBillings={(plan) => {
            setPlanFilter(plan);
            setView("expenses");
          }}
        />
      )}

      <ExpenseDialog
        open={expenseDialog.open}
        onOpenChange={(open) => setExpenseDialog((s) => ({ ...s, open }))}
        expense={expenseDialog.expense}
      />
      <PlanDialog
        open={planDialog.open}
        onOpenChange={(open) => setPlanDialog((s) => ({ ...s, open }))}
        plan={planDialog.plan}
      />
      <PriceDialog open={pricePlanId !== null} onOpenChange={(o) => !o && setPricePlanId(null)} plan={pricePlan} />
    </>
  );
}
