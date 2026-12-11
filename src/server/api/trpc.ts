import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";

import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { recordAuditEvent, prepareAudit } from "~/server/services/audit";

export async function createTRPCContext(opts: { headers: Headers }) {
  const session = await auth();
  return { db, session, ...opts };
}

type Context = Awaited<ReturnType<typeof createTRPCContext>>;

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError: error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

export const createCallerFactory = t.createCallerFactory;
export const createTRPCRouter = t.router;

export const publicProcedure = t.procedure;

/**
 * Everything except login requires a signed-in, active account. The account is
 * read on every request, so removing someone's access or changing their role
 * takes effect immediately rather than when their session cookie expires.
 */
const authed = t.middleware(async ({ ctx, next }) => {
  const id = ctx.session?.user?.id;
  if (!ctx.session || !id) throw new TRPCError({ code: "UNAUTHORIZED" });
  const user = await ctx.db.user.findUnique({
    where: { id },
    select: { id: true, role: true, displayName: true, deactivatedAt: true },
  });
  if (!user || user.deactivatedAt) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx: { ...ctx, session: ctx.session, user } });
});

/**
 * Records who changed what, and when, for every successful mutation (see
 * services/audit.ts for what is captured per action). A failure to record
 * never fails the change itself.
 */
const audited = t.middleware(async ({ ctx, next, path, type, getRawInput }) => {
  if (type !== "mutation") return next();
  const actorId = ctx.session?.user?.id ?? null;
  const input = await getRawInput().catch(() => undefined);
  const prepared = await prepareAudit(ctx.db, path, input).catch(() => null);
  const result = await next();
  if (result.ok && prepared) {
    await recordAuditEvent(ctx.db, prepared, { actorId, input, data: result.data }).catch(
      (error: unknown) => console.error(`[audit] could not record ${path}`, error),
    );
  }
  return result;
});

export const protectedProcedure = t.procedure.use(authed).use(audited);

/** Workspace administration: managing the team and workspace-wide settings. */
export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "ADMIN") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only an admin can do this.",
    });
  }
  return next();
});
