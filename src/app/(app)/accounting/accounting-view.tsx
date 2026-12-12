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
import { SplitsTab } from "~/components/accounting/splits-tab";
import { PageHeader } from "~/components/shared/page-header";
import { Button } from "~/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { api } from "~/trpc/react";

const TABS = [
  { value: "reports", label: "Reports", Component: ReportsTab },
  { value: "quotations", label: "Quotations", Component: QuotationsTab },
  { value: "invoices", label: "Invoices", Component: InvoicesTab },
  { value: "payments", label: "Payments", Component: PaymentsTab },
  { value: "splits", label: "Splits", Component: SplitsTab },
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
  const { data: me } = api.user.me.useQuery();
  // Partners' earnings and the ledger (which shows each partner's balance) are
  // admin-only; each partner sees their own under My earnings.
  const ADMIN_TABS: string[] = ["splits", "journal", "accounts"];
  const tabs = TABS.filter((t) => !ADMIN_TABS.includes(t.value) || me?.role === "ADMIN");
  const requested = params.get("tab");
  // Until the role is known, keep an admin tab from the URL instead of
  // falling back to Reports (its content appears once the role loads).
  const allowed = tabs.some((t) => t.value === requested) || (!me && ADMIN_TABS.includes(requested ?? ""));
  const tab = allowed ? requested! : "reports";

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
          {tabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map(({ value, Component }) => (
          <TabsContent key={value} value={value}>
            <Component />
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}
