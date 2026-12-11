import { type Metadata } from "next";

import { QuotationView } from "./quotation-view";

export const metadata: Metadata = { title: "Quotation" };

export default async function QuotationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ companyId?: string }>;
}) {
  const { id } = await params;
  const { companyId } = await searchParams;
  return <QuotationView id={id === "new" ? null : id} companyId={companyId ?? null} />;
}
