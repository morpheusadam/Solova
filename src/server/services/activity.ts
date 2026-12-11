import { type CardActivityAction, type Prisma } from "@prisma/client";

import { type Tx } from "~/server/db";

/**
 * Writes one card_activity row. Every meaningful card mutation must call this —
 * the dashboard heatmap counts these rows per day. `actorId` is the person who
 * did it; leave it out when an automation rule did.
 */
export async function logCardActivity(
  tx: Tx,
  input: {
    cardId: string;
    boardId: string;
    actorId?: string | null;
    action: CardActivityAction;
    meta?: Prisma.InputJsonValue;
    createdAt?: Date;
  },
) {
  return tx.cardActivity.create({
    data: {
      cardId: input.cardId,
      boardId: input.boardId,
      actorId: input.actorId ?? null,
      action: input.action,
      meta: input.meta,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    },
  });
}
