"use client";

import { Plus, Receipt } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { INVOICE_BADGE } from "~/components/documents/status";
import { MoneyText } from "~/components/shared/money";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty-state";
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";

import { CompanyFilter } from "./quotations-tab";

export function InvoicesTab() {
  const router = useRouter();
  const [companyId, setCompanyId] = useState("ALL");
  const { data: invoices, isLoading } = api.accounting.invoices.useQuery({
    companyId: companyId === "ALL" ? undefined : companyId,
  });
  const newHref = `/accounting/invoices/new${companyId !== "ALL" ? `?companyId=${companyId}` : ""}`;

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <CompanyFilter value={companyId} onChange={setCompanyId} />
        <Button asChild>
          <Link href={newHref}>
            <Plus aria-hidden />
            New invoice
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <Skeleton className="h-96" />
      ) : !invoices?.length ? (
        <EmptyState
          icon={Receipt}
          title="No invoices"
          description="Create an invoice or accept a quotation. Issuing posts DR Accounts Receivable / CR Revenue (and KDV payable) automatically."
          action={
            <Button asChild>
              <Link href={newHref}>
                <Plus aria-hidden />
                New invoice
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
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Issued</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Due</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">KDV</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">Total</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">Paid</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr
                  key={invoice.id}
                  className="cursor-pointer border-b border-line-glass-subtle hover:bg-surface-hover"
                  onClick={() => router.push(`/accounting/invoices/${invoice.id}`)}
                >
                  <td className="px-4 py-2.5 font-medium text-ink">
                    <Link
                      href={`/accounting/invoices/${invoice.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:underline"
                    >
                      {invoice.invoiceNumber}
                    </Link>
                    {invoice.quotation ? (
                      <span className="ms-2 text-sm text-ink-subtle">← {invoice.quotation.number}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 text-ink-secondary">{invoice.company.name}</td>
                  <td className="px-4 py-2.5 text-ink-secondary">
                    {new Date(invoice.issueDate).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-2.5 text-ink-secondary">
                    {invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-end text-ink-secondary">
                    {invoice.taxMinor ? <MoneyText minor={invoice.taxMinor} currency={invoice.currencyCode} /> : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-end font-medium text-ink">
                    <MoneyText minor={invoice.totalMinor} currency={invoice.currencyCode} />
                  </td>
                  <td className="px-4 py-2.5 text-end text-ink-secondary">
                    <MoneyText minor={invoice.paidMinor} currency={invoice.currencyCode} />
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={INVOICE_BADGE[invoice.status] ?? "neutral"}>
                      {invoice.status.toLowerCase()}
                    </Badge>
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
