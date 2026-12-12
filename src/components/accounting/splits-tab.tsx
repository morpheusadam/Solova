"use client";

import { Banknote, Pencil, Plus, Star, Trash2, Users, X } from "lucide-react";
import { useMemo, useState } from "react";

import { ConfirmDialog } from "~/components/shared/confirm-dialog";
import { Field } from "~/components/shared/field";
import { MoneyText, useMoney } from "~/components/shared/money";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "~/components/ui/dialog";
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
import { toast } from "~/components/ui/toast";
import { minorUnitFactor } from "~/lib/money";
import { payoutTax, type ShareInput, sharesTotalPct } from "~/lib/split";
import { cn } from "~/lib/utils";
import { paymentMethods } from "~/schemas/accounting";
import { api, type RouterOutputs } from "~/trpc/react";

type Party = RouterOutputs["split"]["parties"][number];
type Template = RouterOutputs["split"]["templates"][number];

const PERIODS = {
  month: "This month",
  year: "This year",
  all: "All time",
} as const;

function periodRange(p: keyof typeof PERIODS) {
  const now = new Date();
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (p === "month") return { from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), to };
  if (p === "year") return { from: new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), to };
  return { from: new Date(Date.UTC(2000, 0, 1)), to };
}

/**
 * Partners who share in incoming payments, the rules that split them, what
 * each partner is owed and the payouts that settle it.
 */
export function SplitsTab() {
  const utils = api.useUtils();
  const { data: parties, isLoading } = api.split.parties.useQuery();
  const { data: templates } = api.split.templates.useQuery();
  const { data: payouts } = api.split.payouts.useQuery();
  const [period, setPeriod] = useState<keyof typeof PERIODS>("month");
  const range = useMemo(() => periodRange(period), [period]);
  const { data: overview } = api.split.overview.useQuery(range);

  const deleteTemplate = api.split.deleteTemplate.useMutation();
  const deleteParty = api.split.deleteParty.useMutation();
  const deletePayout = api.split.deletePayout.useMutation();

  const [partyDialog, setPartyDialog] = useState<Party | "new" | null>(null);
  const [payoutFor, setPayoutFor] = useState<Party | null>(null);
  const [templateDialog, setTemplateDialog] = useState<Template | "new" | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; description: string; run: () => Promise<unknown> } | null>(null);

  const refresh = () => Promise.all([utils.split.invalidate(), utils.accounting.invalidate()]);

  if (isLoading) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-4">
      {/* ── where the money went ── */}
      <section className="glass-card space-y-3 p-4" aria-labelledby="splitOverview">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="splitOverview" className="text-lg font-semibold text-ink">
              Income split
            </h2>
            <p className="text-sm text-ink-subtle">
              Payments received, less the KDV in them, less partners&apos; shares = company income.
            </p>
          </div>
          <Select value={period} onValueChange={(v) => setPeriod(v as keyof typeof PERIODS)}>
            <SelectTrigger aria-label="Period" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(PERIODS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Received" minor={overview?.receivedMinor} />
          <Stat label="KDV collected" minor={overview?.taxMinor} muted />
          <Stat label="Partners' shares" minor={overview?.partnersMinor} muted />
          <Stat label="Company income" minor={overview?.companyMinor} strong />
        </dl>
        {overview?.byParty.length ? (
          <p className="text-sm text-ink-secondary">
            {overview.byParty.map((p, i) => (
              <span key={p.id}>
                {i ? " · " : ""}
                {p.name} <MoneyText minor={p.amountMinor} />
              </span>
            ))}
          </p>
        ) : null}
      </section>

      {/* ── partners ── */}
      <section className="glass-card space-y-3 p-4" aria-labelledby="splitPartners">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="splitPartners" className="text-lg font-semibold text-ink">
              Partners
            </h2>
            <p className="text-sm text-ink-subtle">
              Each has a payable account: their shares go in, payouts come out; the balance is what you owe them.
            </p>
          </div>
          <Button size="sm" onClick={() => setPartyDialog("new")}>
            <Plus aria-hidden />
            Add partner
          </Button>
        </div>
        {!parties?.length ? (
          <EmptyState
            icon={Users}
            title="No partners yet"
            description="Add the people who share in incoming payments, then a split rule like 70% / 15% / company 15%."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-md">
              <thead>
                <tr className="border-b border-line text-sm text-ink-subtle">
                  <th className="px-3 py-2 text-start font-medium">Partner</th>
                  <th className="px-3 py-2 text-start font-medium">Account</th>
                  <th className="px-3 py-2 text-end font-medium">Earned</th>
                  <th className="px-3 py-2 text-end font-medium">Paid out</th>
                  <th className="px-3 py-2 text-end font-medium">Owed now</th>
                  <th className="w-40" />
                </tr>
              </thead>
              <tbody>
                {parties.map((p) => (
                  <tr key={p.id} className={cn("border-b border-line-glass-subtle", !p.isActive && "opacity-60")}>
                    <td className="px-3 py-2 font-medium text-ink">
                      {p.name}
                      {p.user ? (
                        <span className="ms-2 text-sm font-normal text-ink-subtle">· {p.user.displayName} (sees My earnings)</span>
                      ) : null}
                      {!p.isActive ? <Badge className="ms-2">inactive</Badge> : null}
                    </td>
                    <td className="px-3 py-2 text-sm text-ink-secondary">{p.accountCode}</td>
                    <td className="px-3 py-2 text-end tabular-nums">
                      <MoneyText minor={p.earnedMinor} />
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums text-ink-secondary">
                      <MoneyText minor={p.paidOutMinor} />
                    </td>
                    <td className="px-3 py-2 text-end font-semibold tabular-nums text-ink">
                      <MoneyText minor={p.balanceMinor} />
                    </td>
                    <td className="px-2 py-2 text-end">
                      <Button size="sm" variant="secondary" onClick={() => setPayoutFor(p)}>
                        <Banknote aria-hidden />
                        Pay out
                      </Button>
                      <Button variant="ghost" size="iconSm" aria-label={`Edit ${p.name}`} onClick={() => setPartyDialog(p)}>
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Remove ${p.name}`}
                        onClick={() =>
                          setConfirm({
                            title: `Remove ${p.name}?`,
                            description: "Only possible if they never received a share or payout — otherwise deactivate them.",
                            run: () => deleteParty.mutateAsync(p.id),
                          })
                        }
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── split rules ── */}
      <section className="glass-card space-y-3 p-4" aria-labelledby="splitRules">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="splitRules" className="text-lg font-semibold text-ink">
              Split rules
            </h2>
            <p className="text-sm text-ink-subtle">
              A payment uses its invoice&apos;s rule, else its contract&apos;s, else the default. Whatever the partners
              don&apos;t get is company income.
            </p>
          </div>
          <Button size="sm" variant="secondary" disabled={!parties?.length} onClick={() => setTemplateDialog("new")}>
            <Plus aria-hidden />
            New rule
          </Button>
        </div>
        {templates?.length ? (
          <ul className="divide-y divide-line-glass-subtle rounded-md border border-line-glass-subtle">
            {templates.map((t) => {
              const total = sharesTotalPct(t.shares);
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <span className="font-medium text-ink">{t.name}</span>
                  {t.isDefault ? (
                    <Badge variant="success">
                      <Star aria-hidden className="size-3" />
                      default
                    </Badge>
                  ) : null}
                  <span className="flex-1 text-sm text-ink-secondary">
                    {t.shares.map((s) => `${s.name} ${s.pct}%`).join(" · ")}
                    {total < 100 ? `${t.shares.length ? " · " : ""}Company ${Math.round((100 - total) * 1000) / 1000}%` : ""}
                  </span>
                  {t.usedBy ? <span className="text-xs text-ink-subtle">used by {t.usedBy}</span> : null}
                  <Button variant="ghost" size="iconSm" aria-label={`Edit ${t.name}`} onClick={() => setTemplateDialog(t)}>
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="iconSm"
                    aria-label={`Delete ${t.name}`}
                    onClick={() =>
                      setConfirm({
                        title: `Delete the rule “${t.name}”?`,
                        description:
                          "Invoices and contracts using it fall back to the default. Payments already split keep their shares.",
                        run: () => deleteTemplate.mutateAsync(t.id),
                      })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-ink-subtle">No rules yet — every payment is all company income.</p>
        )}
      </section>

      {/* ── payouts ── */}
      {payouts?.length ? (
        <section className="glass-card space-y-3 p-4" aria-labelledby="splitPayouts">
          <h2 id="splitPayouts" className="text-lg font-semibold text-ink">
            Payouts
          </h2>
          <ul className="divide-y divide-line-glass-subtle rounded-md border border-line-glass-subtle">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-md">
                <span className="w-28 text-sm text-ink-secondary">{new Date(p.paidAt).toLocaleDateString()}</span>
                <span className="font-medium text-ink">{p.party.name}</span>
                <span className="text-sm text-ink-subtle">
                  {p.method.toLowerCase()}
                  {p.reference ? ` · ${p.reference}` : ""}
                </span>
                <span className="ms-auto text-end tabular-nums">
                  <span className="font-semibold text-ink">
                    <MoneyText minor={p.amountMinor} />
                  </span>
                  {p.taxMinor ? (
                    <span className="block text-xs text-ink-subtle">
                      <MoneyText minor={p.netMinor} /> paid · <MoneyText minor={p.taxMinor} /> tax ({p.taxRatePct}%)
                    </span>
                  ) : null}
                </span>
                <Button
                  variant="ghost"
                  size="iconSm"
                  aria-label="Undo payout"
                  onClick={() =>
                    setConfirm({
                      title: "Undo this payout?",
                      description: "Its ledger entry is reversed and the amount is owed to the partner again.",
                      run: () => deletePayout.mutateAsync(p.id),
                    })
                  }
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {partyDialog ? (
        <PartyDialog party={partyDialog === "new" ? null : partyDialog} onClose={() => setPartyDialog(null)} onSaved={refresh} />
      ) : null}
      {payoutFor ? <PayoutDialog party={payoutFor} onClose={() => setPayoutFor(null)} onSaved={refresh} /> : null}
      {templateDialog ? (
        <TemplateDialog
          template={templateDialog === "new" ? null : templateDialog}
          parties={(parties ?? []).filter((p) => p.isActive)}
          onClose={() => setTemplateDialog(null)}
          onSaved={refresh}
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel="Confirm"
        onConfirm={async () => {
          if (!confirm) return;
          try {
            await confirm.run();
            await refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not do that");
          }
          setConfirm(null);
        }}
      />
    </div>
  );
}

function Stat({ label, minor, muted, strong }: { label: string; minor?: number; muted?: boolean; strong?: boolean }) {
  return (
    <div className="rounded-md border border-line-glass-subtle p-3">
      <dt className="text-sm text-ink-subtle">{label}</dt>
      <dd
        className={cn(
          "mt-1 text-xl tabular-nums",
          strong ? "font-semibold text-ink-success" : muted ? "text-ink-secondary" : "font-semibold text-ink",
        )}
      >
        <MoneyText minor={minor ?? 0} />
      </dd>
    </div>
  );
}

function PartyDialog({ party, onClose, onSaved }: { party: Party | null; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const { data: people } = api.user.directory.useQuery();
  const create = api.split.createParty.useMutation();
  const update = api.split.updateParty.useMutation();
  const [name, setName] = useState(party?.name ?? "");
  const [userId, setUserId] = useState<string | null>(party?.user?.id ?? null);
  const [isActive, setActive] = useState(party?.isActive ?? true);

  async function submit() {
    try {
      if (party) await update.mutateAsync({ id: party.id, name, isActive, userId });
      else await create.mutateAsync({ name, userId });
      toast.success(party ? "Partner updated" : "Partner added");
      onClose();
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={party ? `Edit ${party.name}` : "Add a partner"}
        description={party ? undefined : "A team member or anyone outside the app. They get their own payable account (23xx)."}
      >
        <div className="grid gap-4">
          <Field
            id="ptUser"
            label="Team member (optional)"
            hint="They see their own shares and payouts under My earnings — nobody else's."
          >
              <Select
                value={userId ?? "none"}
                onValueChange={(v) => {
                  const id = v === "none" ? null : v;
                  setUserId(id);
                  const person = people?.find((p) => p.id === id);
                  if (person && !name.trim()) setName(person.displayName);
                }}
              >
                <SelectTrigger id="ptUser">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not in the app</SelectItem>
                  {people?.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          <Field id="ptName" label="Name" required>
            <Input id="ptName" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {party ? (
            <label className="flex items-center gap-2.5 text-md text-ink">
              <Switch checked={isActive} onCheckedChange={setActive} />
              Active (can be picked in new splits)
            </label>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={create.isPending || update.isPending} disabled={!name.trim()} onClick={submit}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayoutDialog({ party, onClose, onSaved }: { party: Party; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const money = useMoney();
  const factor = minorUnitFactor(money.currency);
  const create = api.split.createPayout.useMutation();
  const [amount, setAmount] = useState(party.balanceMinor > 0 ? String(party.balanceMinor / factor) : "");
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<(typeof paymentMethods)[number]>("BANK");
  const [reference, setReference] = useState("");
  const amountMinor = Math.round((parseFloat(amount) || 0) * factor);
  // Withholding tax: remembered per browser, so the usual rate is pre-filled.
  const [taxApplies, setTaxApplies] = useState(false);
  const [taxRate, setTaxRate] = useState(() =>
    typeof window === "undefined" ? "20" : (window.localStorage.getItem("payoutTaxRate") ?? "20"),
  );
  const rate = taxApplies ? Math.min(Math.max(parseFloat(taxRate) || 0, 0), 100) : 0;
  const taxMinor = payoutTax(amountMinor, rate);

  async function submit() {
    try {
      await create.mutateAsync({
        partyId: party.id,
        amountMinor,
        paidAt: new Date(`${paidAt}T00:00:00Z`),
        method,
        reference: reference || null,
        taxRatePct: rate || null,
      });
      if (rate) window.localStorage.setItem("payoutTaxRate", String(rate));
      toast.success(
        taxMinor
          ? `Payout recorded · ${money.format(amountMinor - taxMinor)} to ${party.name}, ${money.format(taxMinor)} tax withheld`
          : `Payout to ${party.name} recorded`,
      );
      onClose();
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record the payout");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Pay out ${party.name}`}
        description="Lowers what you owe them by the amount, not your income. With tax, part of it goes to the tax office instead of the partner."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="poAmount"
            label={`Amount (${money.currency})`}
            required
            hint={`Owed now: ${(party.balanceMinor / factor).toLocaleString()}`}
          >
            <Input id="poAmount" type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field id="poDate" label="Paid on" required>
            <Input id="poDate" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </Field>
          <Field id="poMethod" label="From">
            <Select value={method} onValueChange={(v) => setMethod(v as typeof method)}>
              <SelectTrigger id="poMethod">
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
          <Field id="poRef" label="Reference">
            <Input id="poRef" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <label className="flex items-center gap-2.5 text-md text-ink">
              <Switch checked={taxApplies} onCheckedChange={setTaxApplies} />
              Tax applies (withheld)
            </label>
            {taxApplies ? (
              <div className="flex items-center gap-1.5">
                <Input
                  aria-label="Tax rate"
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  className="h-8 w-20 text-end"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                />
                <span className="text-sm text-ink-subtle">%</span>
              </div>
            ) : null}
          </div>
          {taxApplies && amountMinor > 0 ? (
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 rounded-md border border-line-glass-subtle p-3 text-md sm:col-span-2">
              <dt className="text-ink-secondary">Off {party.name}&apos;s balance</dt>
              <dd className="text-end tabular-nums text-ink">{money.format(amountMinor)}</dd>
              <dt className="text-ink-secondary">Tax withheld ({rate}%) → owed to the tax office</dt>
              <dd className="text-end tabular-nums text-ink">{money.format(taxMinor)}</dd>
              <dt className="border-t border-line-glass-subtle pt-1 font-medium text-ink">Paid to {party.name}</dt>
              <dd className="border-t border-line-glass-subtle pt-1 text-end font-semibold tabular-nums text-ink">
                {money.format(amountMinor - taxMinor)}
              </dd>
            </dl>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={create.isPending} disabled={amountMinor <= 0 || (taxApplies && !rate)} onClick={submit}>
            Record payout
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TemplateDialog({
  template,
  parties,
  onClose,
  onSaved,
}: {
  template: Template | null;
  parties: Party[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const save = api.split.saveTemplate.useMutation();
  const [name, setName] = useState(template?.name ?? "");
  const [isDefault, setDefault] = useState(template?.isDefault ?? false);
  const [shares, setShares] = useState<ShareInput[]>(
    template?.shares.map((s) => ({ partyId: s.partyId, pct: s.pct })) ?? [],
  );
  const total = sharesTotalPct(shares);
  const unused = parties.filter((p) => !shares.some((s) => s.partyId === p.id));
  const nameOf = (id: string) => parties.find((p) => p.id === id)?.name ?? template?.shares.find((s) => s.partyId === id)?.name ?? "—";

  async function submit() {
    try {
      await save.mutateAsync({ id: template?.id, name, isDefault, shares });
      toast.success("Split rule saved");
      onClose();
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={template ? `Edit “${template.name}”` : "New split rule"}
        description="Percentages of each payment (net of KDV). The company keeps the rest."
      >
        <div className="space-y-4">
          <Field id="stName" label="Name" required>
            <Input id="stName" value={name} placeholder="e.g. Standard 70 / 15 / 15" onChange={(e) => setName(e.target.value)} />
          </Field>
          <ul className="space-y-2">
            {shares.map((s, i) => (
              <li key={s.partyId} className="grid grid-cols-[minmax(0,1fr)_6rem_2rem] items-center gap-2">
                <Select
                  value={s.partyId}
                  onValueChange={(v) => setShares(shares.map((x, j) => (j === i ? { ...x, partyId: v } : x)))}
                >
                  <SelectTrigger aria-label="Partner">
                    <SelectValue>{nameOf(s.partyId)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {parties
                      .filter((p) => p.id === s.partyId || unused.includes(p))
                      .map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-1">
                  <Input
                    aria-label={`${nameOf(s.partyId)} %`}
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    className="text-end"
                    value={Number.isFinite(s.pct) ? s.pct : ""}
                    onChange={(e) =>
                      setShares(shares.map((x, j) => (j === i ? { ...x, pct: Number(e.target.value) } : x)))
                    }
                  />
                  <span className="text-sm text-ink-subtle">%</span>
                </div>
                <Button
                  variant="ghost"
                  size="iconSm"
                  aria-label={`Remove ${nameOf(s.partyId)}`}
                  onClick={() => setShares(shares.filter((_, j) => j !== i))}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
            <li className="grid grid-cols-[minmax(0,1fr)_6rem_2rem] items-center gap-2 border-t border-line-glass-subtle pt-2">
              <span className="font-medium text-ink">Company income</span>
              <span className={cn("text-end tabular-nums", total > 100 ? "text-danger" : "text-ink")}>
                {total > 100 ? "over 100%" : `${Math.round((100 - total) * 1000) / 1000}%`}
              </span>
            </li>
          </ul>
          {unused.length ? (
            <Button variant="ghost" size="sm" onClick={() => setShares([...shares, { partyId: unused[0]!.id, pct: 0 }])}>
              <Plus aria-hidden />
              Add partner
            </Button>
          ) : null}
          <label className="flex items-center gap-2.5 text-md text-ink">
            <Switch checked={isDefault} onCheckedChange={setDefault} />
            Default for payments without an invoice or contract rule
          </label>
        </div>
        <DialogFooter>
          <Button variant="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!name.trim() || total > 100} onClick={submit}>
            Save rule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
