import { type Metadata } from "next";

import { BoardScreen } from "~/components/board/board-screen";

export const metadata: Metadata = { title: "Board" };

export default async function BoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ card?: string | string[] }>;
}) {
  const { id } = await params;
  const { card } = await searchParams;
  return <BoardScreen boardId={id} initialCardId={typeof card === "string" ? card : undefined} />;
}
