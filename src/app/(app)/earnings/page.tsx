import { type Metadata } from "next";

import { EarningsView } from "./earnings-view";

export const metadata: Metadata = { title: "My earnings" };

export default function EarningsPage() {
  return <EarningsView />;
}
