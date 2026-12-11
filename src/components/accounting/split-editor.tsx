"use client";

import { Plus, Split, X } from "lucide-react";
import Link from "next/link";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { formatMinor } from "~/lib/money";
import { computeSplit, type ShareInput, sharesTotalPct, splitBase } from "~/lib/split";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

const SOURCE_LABEL = {
  invoice: "invoice's split",
  contract: "contract's split",
  default: "default split",
  none: "no split",
} as const;

/**
 * Who gets what of a payment. `value` null = the split that applies by
 * default (invoice → contract → workspace default); a list = custom.
 */
export function SplitEditor({
  invoiceId,
  amountMinor,
  currency,
  value,
  onChange,
}: {
  invoiceId: string | null;
  amountMinor: number;
  currency: string;
  value: ShareInput[] | null;
  onChange: (next: ShareInput[] | null) => void;
}) {
  const { data: parties } = api.split.partyNames.useQuery();
  const { data: resolved } = api.split.resolve.useQuery({ invoiceId });
  const active = (parties ?? []).filter((p) => p.isActive);
  const name = (id: string) => parties?.find((p) => p.id === id)?.name ?? "—";

  if (parties && !parties.length) {
    return (
      <p className="text-sm text-ink-subtle">
        All of it is company income.{" "}
        <Link href="/accounting?tab=splits" className="text-ink-link hover:underline">
          Add partners
        </Link>{" "}
        to share payments.
      </p>
    );
  }

  const shares = value ?? resolved?.shares ?? [];
  const base = splitBase(amountMinor, resolved?.invoice);
  const split = computeSplit(base, shares);
  const over = sharesTotalPct(shares) > 100;
  const fmt = (m: number) => formatMinor(m, currency);
  const set = (i: number, patch: Partial<ShareInput>) =>
    onChange(shares.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const unused = active.filter((p) => !shares.some((s) => s.partyId === p.id));

  return (
    <div className="space-y-2 rounded-md border border-line-glass-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-md font-medium text-ink">
          <Split aria-hidden className="size-4 text-icon-subtle" />
          Split
          <span className="text-sm font-normal text-ink-subtle">
            {value
              ? "custom for this payment"
              : resolved?.templateName
                ? `${resolved.templateName} (${SOURCE_LABEL[resolved.source]})`
                : "all company income"}
          </span>
        </span>
        {value ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            Use default
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...shares])}>
            Customize
          </Button>
        )}
      </div>

      {base !== amountMinor ? (
        <p className="text-sm text-ink-subtle">
          Shared on {fmt(base)} — the KDV in this payment ({fmt(amountMinor - base)}) is not split.
        </p>
      ) : null}

      <ul className="space-y-1.5">
        {shares.map((s, i) => (
          <li key={s.partyId + i} className="grid grid-cols-[minmax(0,1fr)_5.5rem_7rem_2rem] items-center gap-2">
            {value ? (
              <Select value={s.partyId} onValueChange={(v) => set(i, { partyId: v })}>
                <SelectTrigger aria-label="Partner" className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...active.filter((p) => p.id === s.partyId || unused.includes(p))].map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="truncate text-md text-ink">{name(s.partyId)}</span>
            )}
            {value ? (
              <div className="flex items-center gap-1">
                <Input
                  aria-label={`${name(s.partyId)} %`}
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  className="h-8 px-2 text-end"
                  value={Number.isFinite(s.pct) ? s.pct : ""}
                  onChange={(e) => set(i, { pct: Number(e.target.value) })}
                />
                <span className="text-sm text-ink-subtle">%</span>
              </div>
            ) : (
              <span className="text-end text-md tabular-nums text-ink-secondary">{s.pct}%</span>
            )}
            <span className="text-end text-md tabular-nums text-ink">
              {fmt(split.parties.find((p) => p.partyId === s.partyId)?.amountMinor ?? 0)}
            </span>
            {value ? (
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label={`Remove ${name(s.partyId)}`}
                onClick={() => onChange(shares.filter((_, j) => j !== i))}
              >
                <X aria-hidden />
              </Button>
            ) : (
              <span />
            )}
          </li>
        ))}
        <li className="grid grid-cols-[minmax(0,1fr)_5.5rem_7rem_2rem] items-center gap-2 border-t border-line-glass-subtle pt-1.5">
          <span className="text-md font-medium text-ink">Company income</span>
          <span className={cn("text-end text-md tabular-nums", over ? "text-danger" : "text-ink-secondary")}>
            {over ? "over 100%" : `${split.companyPct}%`}
          </span>
          <span className="text-end text-md font-medium tabular-nums text-ink">{fmt(split.companyMinor)}</span>
          <span />
        </li>
      </ul>

      {value && unused.length ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange([...shares, { partyId: unused[0]!.id, pct: 0 }])}
        >
          <Plus aria-hidden />
          Add partner
        </Button>
      ) : null}
    </div>
  );
}

/** Whether a custom split can be submitted. */
export function splitIsValid(value: ShareInput[] | null) {
  return !value || sharesTotalPct(value) <= 100;
}
