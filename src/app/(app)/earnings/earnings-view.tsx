"use client";

import { Wallet } from "lucide-react";
import { useMemo, useState } from "react";

import { PageHeader } from "~/components/shared/page-header";
import { EmptyState } from "~/components/ui/empty-state";
import { Skeleton } from "~/components/ui/skeleton";
import { formatMinor } from "~/lib/money";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

const MONTHS = 12;

const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const monthLabel = (key: string, style: "short" | "long" = "short") =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString(undefined, {
    month: style,
    year: style === "long" ? "numeric" : undefined,
    timeZone: "UTC",
  });
const fmtDate = (d: Date | string) =>
  new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * A partner's own share of incoming payments: what they're owed, what they've
 * earned and been paid. The server only ever returns the signed-in user's data.
 */
export function EarningsView() {
  const { data, isLoading } = api.split.mine.useQuery();

  if (isLoading) return <Skeleton className="h-96" />;
  if (!data) {
    return (
      <>
        <PageHeader title="My earnings" />
        <EmptyState
          icon={Wallet}
          title="You don't share in payments"
          description="An admin can link you to a partner in Accounting → Splits."
        />
      </>
    );
  }

  const fmt = (m: number) => formatMinor(m, data.currencyCode);
  return <Earnings data={data} fmt={fmt} />;
}

type Mine = NonNullable<RouterOutputs["split"]["mine"]>;

function Earnings({ data, fmt }: { data: Mine; fmt: (m: number) => string }) {
  const now = new Date();
  const thisMonth = monthKey(now);
  const taxWithheld = data.payouts.reduce((sum, p) => sum + p.taxMinor, 0);
  const thisYear = String(now.getUTCFullYear());

  const { months, monthTotal, yearTotal } = useMemo(() => {
    const byMonth = new Map<string, number>();
    for (const s of data.shares) {
      const k = monthKey(new Date(s.paidAt));
      byMonth.set(k, (byMonth.get(k) ?? 0) + s.amountMinor);
    }
    const months = Array.from({ length: MONTHS }, (_, i) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MONTHS - 1 - i), 1));
      const key = monthKey(d);
      return { key, amountMinor: byMonth.get(key) ?? 0 };
    });
    let yearTotal = 0;
    for (const [k, v] of byMonth) if (k.startsWith(thisYear)) yearTotal += v;
    return { months, monthTotal: byMonth.get(thisMonth) ?? 0, yearTotal };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.shares]);

  return (
    <>
      <PageHeader
        title="My earnings"
        description={`Your share of incoming payments as ${data.name}. Only you and the admins can see this.`}
      />

      <section
        aria-label="Summary"
        className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line lg:grid-cols-4"
      >
        {data.owesMinor > 0 ? (
          <Tile
            label="You owe"
            value={fmt(data.owesMinor)}
            hint="You were paid more than your shares (a payment was re-split). Your next shares pay it off."
            strong
            danger
          />
        ) : (
          <Tile label="Owed to you now" value={fmt(data.balanceMinor)} strong />
        )}
        <Tile label={`Earned in ${monthLabel(thisMonth, "long")}`} value={fmt(monthTotal)} />
        <Tile label={`Earned in ${thisYear}`} value={fmt(yearTotal)} />
        <Tile
          label="Paid out to date"
          value={fmt(data.paidOutMinor)}
          hint={`of ${fmt(data.earnedMinor)} earned${taxWithheld ? ` · ${fmt(taxWithheld)} of it withheld as tax` : ""}`}
        />
      </section>

      <MonthlyChart months={months} fmt={fmt} />

      <div className="mt-4 grid gap-4 xl:grid-cols-[2fr_1fr]">
        <section className="glass-card overflow-x-auto p-4" aria-labelledby="myShares">
          <h2 id="myShares" className="mb-2 text-lg font-semibold text-ink">
            Your shares
          </h2>
          {data.shares.length ? (
            <table className="w-full min-w-[520px] text-md">
              <thead>
                <tr className="border-b border-line text-sm text-ink-subtle">
                  <th className="px-2 py-2 text-start font-medium">Paid on</th>
                  <th className="px-2 py-2 text-start font-medium">Client</th>
                  <th className="px-2 py-2 text-end font-medium">Payment</th>
                  <th className="px-2 py-2 text-end font-medium">Your %</th>
                  <th className="px-2 py-2 text-end font-medium">Your share</th>
                </tr>
              </thead>
              <tbody>
                {data.shares.map((s) => (
                  <tr key={s.id} className="border-b border-line-glass-subtle">
                    <td className="px-2 py-2 text-ink-secondary">{fmtDate(s.paidAt)}</td>
                    <td className="px-2 py-2 text-ink">
                      {s.company}
                      {s.invoiceNumber ? <span className="ms-2 text-sm text-ink-subtle">{s.invoiceNumber}</span> : null}
                    </td>
                    <td className="px-2 py-2 text-end tabular-nums text-ink-secondary">{fmt(s.paymentMinor)}</td>
                    <td className="px-2 py-2 text-end tabular-nums text-ink-secondary">{s.pct}%</td>
                    <td className="px-2 py-2 text-end font-semibold tabular-nums text-ink">{fmt(s.amountMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-ink-subtle">No shares yet — they appear as client payments come in.</p>
          )}
        </section>

        <section className="glass-card p-4" aria-labelledby="myPayouts">
          <h2 id="myPayouts" className="mb-2 text-lg font-semibold text-ink">
            Payouts to you
          </h2>
          {data.payouts.length ? (
            <ul className="divide-y divide-line-glass-subtle">
              {data.payouts.map((p) => (
                <li key={p.id} className="flex items-baseline gap-3 py-2 text-md">
                  <span className="text-ink-secondary">{fmtDate(p.paidAt)}</span>
                  <span className="text-sm text-ink-subtle">
                    {p.method.toLowerCase()}
                    {p.reference ? ` · ${p.reference}` : ""}
                  </span>
                  <span className="ms-auto text-end tabular-nums">
                    <span className="font-semibold text-ink">{fmt(p.netMinor)}</span>
                    {p.taxMinor ? (
                      <span className="block text-xs text-ink-subtle">
                        of {fmt(p.amountMinor)} · {fmt(p.taxMinor)} tax ({p.taxRatePct}%)
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-subtle">Nothing paid out yet.</p>
          )}
          {data.settlements.length ? (
            <>
              <h3 className="mb-1 mt-4 text-md font-semibold text-ink">Settlements</h3>
              <ul className="divide-y divide-line-glass-subtle">
                {data.settlements.map((x) => (
                  <li key={x.id} className="flex items-baseline gap-3 py-2 text-md">
                    <span className="text-ink-secondary">{fmtDate(x.settledAt)}</span>
                    <span className="text-sm text-ink-subtle">
                      {x.direction === "in"
                        ? `paid to you by ${x.otherParty}`
                        : x.kind === "REPAID"
                          ? "you repaid the company"
                          : x.kind === "TRANSFERRED"
                            ? `you paid ${x.otherParty ?? "a partner"}`
                            : "written off by the company"}
                    </span>
                    <span className="ms-auto font-semibold tabular-nums text-ink">{fmt(x.amountMinor)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      </div>
    </>
  );
}

function Tile({
  label,
  value,
  hint,
  strong,
  danger,
}: {
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="bg-surface-raised p-4">
      <div className="text-sm text-ink-subtle">{label}</div>
      <div
        className={cn(
          "mt-1 tabular-nums",
          danger ? "text-ink-danger" : "text-ink",
          strong ? "text-2xl font-semibold" : "text-xl font-medium",
        )}
      >
        {value}
      </div>
      {hint ? <div className="mt-0.5 text-xs text-ink-subtle">{hint}</div> : null}
    </div>
  );
}

/** One series, one hue: earnings per month, with a hover readout per bar. */
function MonthlyChart({
  months,
  fmt,
}: {
  months: { key: string; amountMinor: number }[];
  fmt: (m: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...months.map((m) => m.amountMinor), 1);
  const shown = hover ?? months.length - 1;
  const current = months[shown]!;

  return (
    <section className="glass-card p-4" aria-labelledby="myMonthly">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="myMonthly" className="text-lg font-semibold text-ink">
          Last 12 months
        </h2>
        <p className="text-md text-ink-secondary" aria-live="polite">
          {monthLabel(current.key, "long")}: <span className="font-semibold tabular-nums text-ink">{fmt(current.amountMinor)}</span>
        </p>
      </div>
      <div
        className="relative grid h-48 grid-cols-12 items-end gap-1 border-b border-line"
        role="img"
        aria-label={`Monthly earnings: ${months.map((m) => `${monthLabel(m.key, "long")} ${fmt(m.amountMinor)}`).join(", ")}`}
        onMouseLeave={() => setHover(null)}
      >
        {months.map((m, i) => {
          const h = m.amountMinor > 0 ? Math.max((m.amountMinor / max) * 100, 2) : 0;
          return (
            <div
              key={m.key}
              className="group flex h-full items-end justify-center"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              tabIndex={0}
              aria-label={`${monthLabel(m.key, "long")}: ${fmt(m.amountMinor)}`}
            >
              <div
                className={cn(
                  "w-full max-w-10 rounded-t-[4px] bg-primary transition-opacity",
                  hover !== null && hover !== i && "opacity-40",
                )}
                style={{ height: `${h}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 grid grid-cols-12 gap-1 text-center text-xs text-ink-subtle">
        {months.map((m, i) => (
          <span key={m.key} className={cn(i === shown && "font-medium text-ink")}>
            {monthLabel(m.key)}
          </span>
        ))}
      </div>
    </section>
  );
}
