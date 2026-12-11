"use client";

import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import Link from "next/link";

import { ActivityLine } from "~/components/activity/activity-line";
import { CHART_TOOLTIP } from "~/lib/chart-theme";
import { Heatmap } from "~/components/dashboard/heatmap";
import { MoneyText, useMoney } from "~/components/shared/money";
import { PageHeader } from "~/components/shared/page-header";
import { Badge } from "~/components/ui/badge";
import { Skeleton } from "~/components/ui/skeleton";
import { formatDay } from "~/lib/time";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";

const DONUT_COLORS = ["var(--accent)", "var(--border-strong)"];


const BILLING_SHORT: Record<string, string> = {
  MONTHLY_RETAINER: "retainer",
  PER_PROJECT: "per project",
  PER_TASK: "per task",
  HOURLY: "hourly",
  PER_BRANCH: "per branch",
};

export function DashboardView() {
  const money = useMoney();
  const { data: heatmap, isLoading: heatmapLoading } = api.dashboard.heatmap.useQuery();
  const { data: stats } = api.dashboard.taskStats.useQuery({});
  const { data: income } = api.dashboard.income.useQuery();
  const { data: quick } = api.dashboard.quickStats.useQuery();
  const { data: mine } = api.dashboard.myCards.useQuery();
  const { data: recent } = api.activity.list.useQuery({ limit: 6 });

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your tasks, the team's latest changes, and the money, at a glance."
      />

      {/* at a glance: one container split by 1px lines, label over figure */}
      <section
        aria-label="At a glance"
        className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line lg:grid-cols-5"
      >
        {(
          [
            ["Active companies", quick?.activeCompanies],
            ["Active projects", quick?.activeProjects],
            ["Open tasks", quick?.openTasks],
            ["Unpaid invoices", quick?.unpaidInvoices],
            ["Hours this month", income?.hoursThisMonth],
          ] as const
        ).map(([label, value], i, all) => (
          <div
            key={label}
            className={cn(
              "bg-surface-glass px-5 py-4",
              i === all.length - 1 && all.length % 2 === 1 && "col-span-2 lg:col-span-1",
            )}
          >
            <p className="text-sm text-ink-subtle">{label}</p>
            <p className="mt-1 text-2xl leading-tight font-semibold text-ink tabular-nums">
              {value ?? "—"}
            </p>
          </div>
        ))}
      </section>

      {/* the team: what's on your plate, and what changed lately */}
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="mine-heading" className="glass-card p-4">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="mine-heading" className="font-semibold text-ink">
              Assigned to you
            </h2>
            {mine && mine.total > mine.cards.length ? (
              <span className="text-sm text-ink-subtle">
                {mine.cards.length} of {mine.total} shown
              </span>
            ) : null}
          </div>
          {!mine ? (
            <Skeleton className="h-40" />
          ) : mine.cards.length === 0 ? (
            <p className="py-6 text-md text-ink-subtle">
              Nothing is assigned to you right now. When someone assigns you a card, it
              shows up here.
            </p>
          ) : (
            <ul className="-mx-2 flex flex-col">
              {mine.cards.map((card) => {
                const overdue = card.dueDate && new Date(card.dueDate) < new Date();
                return (
                  <li key={card.id}>
                    <Link
                      href={`/boards/${card.boardId}?card=${card.id}`}
                      className="flex items-baseline gap-3 rounded-sm px-2 py-2 hover:bg-surface-hover"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-md text-ink">{card.title}</span>
                        <span className="block truncate text-sm text-ink-subtle">
                          {card.board.name} · {card.list.name}
                        </span>
                      </span>
                      {card.dueDate ? (
                        <span
                          className={cn(
                            "shrink-0 text-sm tabular-nums",
                            overdue ? "font-medium text-ink-danger" : "text-ink-secondary",
                          )}
                        >
                          {overdue ? "Overdue · " : "Due "}
                          {formatDay(card.dueDate)}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="recent-heading" className="glass-card p-4">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="recent-heading" className="font-semibold text-ink">
              Latest changes
            </h2>
            <Link href="/activity" className="text-sm text-ink-link hover:underline">
              All activity
            </Link>
          </div>
          {!recent ? (
            <Skeleton className="h-40" />
          ) : recent.items.length === 0 ? (
            <p className="py-6 text-md text-ink-subtle">
              Nothing yet. Every change anyone makes is listed here with their name.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {recent.items.map((event) => (
                <li key={event.id}>
                  <ActivityLine event={event} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* heatmap (spec §6.1) */}
      <section aria-label="Activity heatmap" className="glass-card mb-4 p-4">
        <h2 className="mb-3 font-semibold text-ink">Activity — last 12 months</h2>
        {heatmapLoading || !heatmap ? (
          <Skeleton className="h-32" />
        ) : (
          <Heatmap days={heatmap} />
        )}
      </section>

      {/* task charts (spec §6.2) */}
      <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <section className="glass-card p-4" aria-label="Open versus closed tasks">
          <h3 className="mb-2 font-semibold text-ink">Open vs closed</h3>
          <div className="h-48">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={[
                    { name: "Open", value: stats?.open ?? 0 },
                    { name: "Closed", value: stats?.closed ?? 0 },
                  ]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="55%"
                  outerRadius="80%"
                  strokeWidth={0}
                >
                  <Cell fill={DONUT_COLORS[0]} />
                  <Cell fill={DONUT_COLORS[1]} />
                </Pie>
                <Tooltip {...CHART_TOOLTIP} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="glass-card p-4" aria-label="Cards by list">
          <h3 className="mb-2 font-semibold text-ink">Cards by list</h3>
          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={stats?.byList ?? []} layout="vertical" margin={{ left: 4 }}>
                <XAxis type="number" allowDecimals={false} stroke="var(--fg-subtle)" />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={100}
                  stroke="var(--fg-subtle)"
                  tick={{ fontSize: 11 }}
                />
                <Tooltip {...CHART_TOOLTIP} cursor={{ fill: "var(--surface-hover)" }} />
                <Bar dataKey="count" fill="var(--accent)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="glass-card p-4" aria-label="Cards by label">
          <h3 className="mb-2 font-semibold text-ink">Cards by label</h3>
          <div className="h-48">
            {!stats?.byLabel.length ? (
              <p className="pt-14 text-center text-md text-ink-subtle">No labels yet.</p>
            ) : (
              <ResponsiveContainer>
                <BarChart data={stats.byLabel} layout="vertical" margin={{ left: 4 }}>
                  <XAxis type="number" allowDecimals={false} stroke="var(--fg-subtle)" />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={100}
                    stroke="var(--fg-subtle)"
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip {...CHART_TOOLTIP} cursor={{ fill: "var(--surface-hover)" }} />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {stats.byLabel.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="glass-card p-4" aria-label="Due date summary">
          <h3 className="mb-2 font-semibold text-ink">Due dates</h3>
          <div className="grid h-48 content-center gap-3">
            <div className="glass-chip !rounded-md px-3 py-3 text-center">
              <p className="text-3xl font-bold text-ink-danger">{stats?.overdue ?? 0}</p>
              <p className="text-sm text-ink-subtle">Overdue</p>
            </div>
            <div className="glass-chip !rounded-md px-3 py-3 text-center">
              <p className="text-3xl font-bold text-ink-warning">{stats?.dueSoon ?? 0}</p>
              <p className="text-sm text-ink-subtle">Due in 7 days</p>
            </div>
          </div>
        </section>
      </div>

      {/* income (spec §6.3) */}
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="glass-card p-4" aria-label="Recent payments">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="font-semibold text-ink">Income</h3>
            <p className="text-sm text-ink-subtle">
              this month{" "}
              <strong className="text-ink">
                <MoneyText minor={income?.thisMonthMinor ?? 0} />
              </strong>
            </p>
          </div>
          {!income?.recentPayments.length ? (
            <p className="text-md text-ink-subtle">No payments recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-default)]">
              {income.recentPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-medium text-ink">{p.company.name}</p>
                    <p className="text-sm text-ink-subtle">
                      {new Date(p.paidAt).toLocaleDateString()} · {p.method.toLowerCase()}
                    </p>
                  </div>
                  <MoneyText minor={p.amountMinor} className="font-semibold text-ink" />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="glass-card p-4" aria-label="Income per month">
          <h3 className="mb-3 font-semibold text-ink">Income per month</h3>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={income?.monthlyIncome ?? []}>
                <XAxis dataKey="key" stroke="var(--fg-subtle)" tick={{ fontSize: 11 }} />
                <YAxis
                  stroke="var(--fg-subtle)"
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: number) => money.format(v).replace(/\.\d+/, "")}
                  width={72}
                />
                <Tooltip
                  {...CHART_TOOLTIP}
                  formatter={(value) => money.format(Number(value))}
                  cursor={{ fill: "var(--surface-hover)" }}
                />
                <Bar dataKey="totalMinor" name="Received" fill="var(--accent)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="glass-card p-4" aria-label="Expected versus actual per company">
          <h3 className="mb-3 font-semibold text-ink">Per company — expected vs actual</h3>
          {!income?.perCompany.length ? (
            <p className="text-md text-ink-subtle">No active companies.</p>
          ) : (
            <ul className="space-y-3">
              {income.perCompany.map((c) => {
                const behind =
                  c.expectedMonthlyMinor > 0 &&
                  c.receivedThisMonthMinor < c.expectedMonthlyMinor;
                return (
                  <li key={c.id} className="glass-chip !rounded-md px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-ink">{c.name}</p>
                      <Badge variant="neutral">{BILLING_SHORT[c.billingModel]}</Badge>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-sm">
                      <span className="text-ink-subtle">
                        expected <MoneyText minor={c.expectedMonthlyMinor} />
                        /mo
                      </span>
                      <span className={behind ? "font-medium text-ink-danger" : "text-ink-success"}>
                        got <MoneyText minor={c.receivedThisMonthMinor} />
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      <MoneyText minor={c.receivedThisYearMinor} /> this year
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
