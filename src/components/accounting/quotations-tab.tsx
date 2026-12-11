"use client";

import { FileText, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { QUOTATION_BADGE } from "~/components/documents/status";
import { MoneyText } from "~/components/shared/money";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";

const STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"] as const;

export function CompanyFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: companies } = api.company.list.useQuery({});
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="Filter by company" className="w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ALL">All companies</SelectItem>
        {companies?.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function QuotationsTab() {
  const router = useRouter();
  const [companyId, setCompanyId] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const { data: rows, isLoading } = api.quotation.list.useQuery({
    companyId: companyId === "ALL" ? undefined : companyId,
    status: status === "ALL" ? undefined : (status as (typeof STATUSES)[number]),
  });

  const newHref = `/accounting/quotations/new${companyId !== "ALL" ? `?companyId=${companyId}` : ""}`;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <CompanyFilter value={companyId} onChange={setCompanyId} />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger aria-label="Filter by status" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s.charAt(0) + s.slice(1).toLowerCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button asChild>
          <Link href={newHref}>
            <Plus aria-hidden />
            New quotation
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <Skeleton className="h-96" />
      ) : !rows?.length ? (
        <EmptyState
          icon={FileText}
          title="No quotations"
          description="Write an offer with one-time, recurring and optional items. Accepting it turns the chosen lines into an invoice."
          action={
            <Button asChild>
              <Link href={newHref}>
                <Plus aria-hidden />
                New quotation
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="glass-card overflow-x-auto">
          <table className="w-full min-w-[760px] text-md">
            <thead>
              <tr className="border-b border-line text-sm text-ink-subtle">
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Number</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Company</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Subject</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Issued</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Valid until</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">Total</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Invoice</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr
                  key={q.id}
                  className="cursor-pointer border-b border-line-glass-subtle hover:bg-surface-hover"
                  onClick={() => router.push(`/accounting/quotations/${q.id}`)}
                >
                  <td className="px-4 py-2.5 font-medium text-ink">
                    <Link href={`/accounting/quotations/${q.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                      {q.number}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-ink-secondary">{q.company.name}</td>
                  <td className="max-w-64 truncate px-4 py-2.5 text-ink-secondary">{q.subject ?? q.subtitle ?? "—"}</td>
                  <td className="px-4 py-2.5 text-ink-secondary">{new Date(q.issueDate).toLocaleDateString()}</td>
                  <td className="px-4 py-2.5 text-ink-secondary">
                    {q.validUntil ? new Date(q.validUntil).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-end font-medium text-ink">
                    <MoneyText minor={q.totalMinor} currency={q.currencyCode} />
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={QUOTATION_BADGE[q.status] ?? "neutral"}>{q.status.toLowerCase()}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-ink-secondary">
                    {q.invoices.length
                      ? q.invoices.map((inv) => (
                          <Link
                            key={inv.id}
                            href={`/accounting/invoices/${inv.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="me-2 text-ink-link hover:underline"
                          >
                            {inv.invoiceNumber}
                          </Link>
                        ))
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
