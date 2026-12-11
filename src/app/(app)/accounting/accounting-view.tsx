"use client";

import { Palette } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AccountsTab } from "~/components/accounting/accounts-tab";
import { ContractsTab } from "~/components/accounting/contracts-tab";
import { ExpensesTab } from "~/components/accounting/expenses-tab";
import { InvoicesTab } from "~/components/accounting/invoices-tab";
import { JournalTab } from "~/components/accounting/journal-tab";
import { PaymentsTab } from "~/components/accounting/payments-tab";
import { ProductsTab } from "~/components/accounting/products-tab";
import { QuotationsTab } from "~/components/accounting/quotations-tab";
import { ReportsTab } from "~/components/accounting/reports-tab";
import { PageHeader } from "~/components/shared/page-header";
import { Button } from "~/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";

const TABS = [
  { value: "reports", label: "Reports", Component: ReportsTab },
  { value: "quotations", label: "Quotations", Component: QuotationsTab },
  { value: "invoices", label: "Invoices", Component: InvoicesTab },
  { value: "payments", label: "Payments", Component: PaymentsTab },
  { value: "expenses", label: "Expenses", Component: ExpensesTab },
  { value: "contracts", label: "Contracts", Component: ContractsTab },
  { value: "products", label: "Products", Component: ProductsTab },
  { value: "journal", label: "Journal", Component: JournalTab },
  { value: "accounts", label: "Accounts", Component: AccountsTab },
] as const;

export function AccountingView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get("tab");
  const tab = TABS.some((t) => t.value === requested) ? requested! : "reports";

  return (
    <>
      <PageHeader
        title="Accounting"
        description="Quotations, invoices, expenses and a double-entry ledger that posts itself."
        actions={
          <Button asChild variant="secondary">
            <Link href="/accounting/designer">
              <Palette aria-hidden />
              Document designer
            </Link>
          </Button>
        }
      />
      <Tabs
        value={tab}
        onValueChange={(v) => {
          const next = new URLSearchParams(params.toString());
          next.set("tab", v);
          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
        }}
      >
        <TabsList className="mb-4 max-w-full overflow-x-auto">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(({ value, Component }) => (
          <TabsContent key={value} value={value}>
            <Component />
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}
