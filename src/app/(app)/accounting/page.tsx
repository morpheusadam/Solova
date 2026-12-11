import { type Metadata } from "next";
import { Suspense } from "react";

import { AccountingView } from "./accounting-view";

export const metadata: Metadata = { title: "Accounting" };

export default function AccountingPage() {
  return (
    <Suspense>
      <AccountingView />
    </Suspense>
  );
}
