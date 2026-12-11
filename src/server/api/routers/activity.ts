import { z } from "zod";

import { uuid } from "~/schemas/common";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";

/** The workspace audit log, newest first. */
export const activityRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z.object({
        actorId: uuid.optional(),
        limit: z.number().int().min(1).max(100).default(50),
        /** id of the last event already shown */
        cursor: uuid.nullish(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const events = await ctx.db.auditEvent.findMany({
        where: { actorId: input.actorId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: input.limit + 1,
        cursor: input.cursor ? { id: input.cursor } : undefined,
        skip: input.cursor ? 1 : 0,
        include: { actor: { select: { id: true, displayName: true } } },
      });
      const hasMore = events.length > input.limit;
      const items = hasMore ? events.slice(0, input.limit) : events;
      return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
    }),
});
