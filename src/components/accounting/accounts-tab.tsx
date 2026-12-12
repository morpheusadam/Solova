"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Field } from "~/components/shared/field";
import { MoneyText } from "~/components/shared/money";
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
import { Skeleton } from "~/components/ui/skeleton";
import { Switch } from "~/components/ui/switch";
import { toast } from "~/components/ui/toast";
import { accountTypes } from "~/schemas/accounting";
import { api, type RouterOutputs } from "~/trpc/react";

function AccountCreateDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = api.useUtils();
  const { data: accounts } = api.accounting.accounts.useQuery();
  const parents = accounts?.filter((a) => !a.parentId);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<(typeof accountTypes)[number]>("EXPENSE");
  const [parentId, setParentId] = useState("");

  const create = api.accounting.createAccount.useMutation();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return toast.error("Code and name are required.");
    try {
      await create.mutateAsync({
        code: code.trim(),
        name: name.trim(),
        type,
        parentId: parentId || null,
      });
      toast.success("Account created");
      await utils.accounting.accounts.invalidate();
      onOpenChange(false);
      setCode("");
      setName("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create account");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New account" description="Extend the chart of accounts.">
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <Field id="accCode" label="Code" required>
            <Input
              id="accCode"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="5400"
            />
          </Field>
          <Field id="accName" label="Name" required>
            <Input
              id="accName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Advertising"
            />
          </Field>
          <Field id="accType" label="Type">
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger id="accType">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {accountTypes.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t.toLowerCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="accParent" label="Parent group">
            <Select value={parentId} onValueChange={(v) => setParentId(v === "none" ? "" : v)}>
              <SelectTrigger id="accParent">
                <SelectValue placeholder="Top level" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Top level</SelectItem>
                {parents?.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.code} {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button variant="subtle" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Account = RouterOutputs["accounting"]["accounts"][number];

const REF_LABEL: Record<string, string> = {
  INVOICE: "Invoice",
  PAYMENT: "Payment",
  EXPENSE: "Expense",
  MANUAL: "Manual",
  REVENUE_SHARE: "Revenue split",
  PAYOUT: "Payout",
  SETTLEMENT: "Partner settlement",
};

/** One account's statement: every posting, newest first, with the running balance. */
function AccountLedgerDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const { data, isLoading } = api.accounting.accountLedger.useQuery({ accountId: account.id });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        wide
        title={`${account.code} ${account.name}`}
        description={`Balance ${account.normalBalance === "DEBIT" ? "= debits − credits" : "= credits − debits"} · every posting, newest first.`}
      >
        {isLoading || !data ? (
          <Skeleton className="h-48" />
        ) : data.rows.length ? (
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[560px] text-md">
              <thead className="sticky top-0 bg-surface-raised">
                <tr className="border-b border-line text-sm text-ink-subtle">
                  <th className="px-2 py-2 text-start font-medium">Date</th>
                  <th className="px-2 py-2 text-start font-medium">What</th>
                  <th className="px-2 py-2 text-end font-medium">Debit</th>
                  <th className="px-2 py-2 text-end font-medium">Credit</th>
                  <th className="px-2 py-2 text-end font-medium">Balance</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id} className="border-b border-line-glass-subtle">
                    <td className="px-2 py-1.5 text-ink-secondary">{new Date(row.date).toLocaleDateString(undefined, { timeZone: "UTC" })}</td>
                    <td className="px-2 py-1.5 text-ink">
                      {row.memo ?? REF_LABEL[row.referenceType] ?? row.referenceType}
                      <span className="block text-xs text-ink-subtle">
                        {REF_LABEL[row.referenceType] ?? row.referenceType}
                        {row.company ? ` · ${row.company}` : ""}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-end tabular-nums">{row.debitMinor ? <MoneyText minor={row.debitMinor} /> : ""}</td>
                    <td className="px-2 py-1.5 text-end tabular-nums">{row.creditMinor ? <MoneyText minor={row.creditMinor} /> : ""}</td>
                    <td className="px-2 py-1.5 text-end font-medium tabular-nums text-ink">
                      <MoneyText minor={row.balanceMinor} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-ink-subtle">Nothing has been posted to this account yet.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AccountsTab() {
  const utils = api.useUtils();
  const { data: accounts, isLoading } = api.accounting.accounts.useQuery();
  const update = api.accounting.updateAccount.useMutation({
    onSuccess: () => utils.accounting.accounts.invalidate(),
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [ledger, setLedger] = useState<Account | null>(null);

  if (isLoading || !accounts) return <Skeleton className="h-96" />;

  const roots = accounts.filter((a) => !a.parentId);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-subtle">
          Balances include everything posted to date. Click an account to see its statement.
        </p>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden />
          New account
        </Button>
      </div>

      <div className="glass-card divide-y divide-[var(--border-default)]">
        {roots.map((root) => (
          <div key={root.id} className="p-4">
            <div className="mb-2 flex items-center gap-2">
              <span className="font-mono text-sm text-ink-subtle">{root.code}</span>
              <h3 className="font-semibold text-ink">{root.name}</h3>
              <Badge variant="neutral">{root.type.toLowerCase()}</Badge>
              <span className="ms-auto font-semibold tabular-nums text-ink">
                <MoneyText
                  minor={accounts.filter((a) => a.parentId === root.id || a.id === root.id).reduce((sum, a) => sum + a.balanceMinor, 0)}
                />
              </span>
            </div>
            <ul className="space-y-1.5">
              {accounts
                .filter((a) => a.parentId === root.id)
                .map((account) => (
                  <li key={account.id} className="flex items-center gap-3 ps-6">
                    <span className="font-mono text-sm text-ink-subtle">{account.code}</span>
                    <button
                      type="button"
                      className="flex-1 text-start text-md text-ink hover:underline"
                      onClick={() => setLedger(account)}
                    >
                      {account.name}
                    </button>
                    <span
                      className={`w-32 text-end tabular-nums ${account.balanceMinor === 0 ? "text-ink-subtle" : account.balanceMinor < 0 ? "text-ink-danger" : "text-ink"}`}
                    >
                      <MoneyText minor={account.balanceMinor} />
                    </span>
                    <label className="flex items-center gap-2 text-sm text-ink-subtle">
                      active
                      <Switch
                        aria-label={`Toggle ${account.name} active`}
                        checked={account.isActive}
                        onCheckedChange={(checked) =>
                          update.mutate({
                            id: account.id,
                            name: account.name,
                            isActive: checked,
                          })
                        }
                      />
                    </label>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>

      <AccountCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
      {ledger ? <AccountLedgerDialog account={ledger} onClose={() => setLedger(null)} /> : null}
    </>
  );
}
