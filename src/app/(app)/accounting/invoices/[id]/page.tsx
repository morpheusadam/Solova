import { type Metadata } from "next";

import { InvoiceView } from "./invoice-view";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ companyId?: string }>;
}) {
  const { id } = await params;
  const { companyId } = await searchParams;
  return <InvoiceView id={id === "new" ? null : id} companyId={companyId ?? null} />;
}
