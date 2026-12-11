import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import argon2 from "argon2";

import {
  createUserInput,
  resetPasswordInput,
  setActiveInput,
  updateMeInput,
  updateUserInput,
} from "~/schemas/user";
import { adminProcedure, createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { type Tx } from "~/server/db";

/** Never select the password hash. */
const PUBLIC = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  deactivatedAt: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const TAKEN = new TRPCError({ code: "CONFLICT", message: "That username is already taken." });

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** The workspace must always keep at least one active admin. */
async function assertAnotherActiveAdmin(db: Tx, exceptUserId: string) {
  const others = await db.user.count({
    where: { role: "ADMIN", deactivatedAt: null, id: { not: exceptUserId } },
  });
  if (others === 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "MexCode needs at least one active admin. Make someone else an admin first.",
    });
  }
}

export const userRouter = createTRPCRouter({
  /** Everyone on the team, for the Team page. */
  list: protectedProcedure.query(({ ctx }) =>
    ctx.db.user.findMany({
      select: PUBLIC,
      orderBy: [{ deactivatedAt: { sort: "asc", nulls: "first" } }, { displayName: "asc" }],
    }),
  ),

  /** Active people, for assignee pickers and filters. */
  directory: protectedProcedure.query(({ ctx }) =>
    ctx.db.user.findMany({
      where: { deactivatedAt: null },
      select: { id: true, displayName: true, email: true },
      orderBy: { displayName: "asc" },
    }),
  ),

  me: protectedProcedure.query(({ ctx }) =>
    ctx.db.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: PUBLIC }),
  ),

  updateMe: protectedProcedure.input(updateMeInput).mutation(({ ctx, input }) =>
    ctx.db.user.update({
      where: { id: ctx.user.id },
      data: { displayName: input.displayName },
      select: PUBLIC,
    }),
  ),

  create: adminProcedure.input(createUserInput).mutation(async ({ ctx, input }) => {
    try {
      return await ctx.db.user.create({
        data: {
          email: input.email,
          displayName: input.displayName,
          role: input.role,
          passwordHash: await argon2.hash(input.password),
        },
        select: PUBLIC,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw TAKEN;
      throw error;
    }
  }),

  update: adminProcedure.input(updateUserInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: input.id } });
      if (!user) throw new TRPCError({ code: "NOT_FOUND" });
      if (user.role === "ADMIN" && input.role === "MEMBER" && !user.deactivatedAt) {
        await assertAnotherActiveAdmin(tx, user.id);
      }
      try {
        return await tx.user.update({
          where: { id: user.id },
          data: { displayName: input.displayName, email: input.email, role: input.role },
          select: PUBLIC,
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw TAKEN;
        throw error;
      }
    }),
  ),

  resetPassword: adminProcedure.input(resetPasswordInput).mutation(async ({ ctx, input }) => {
    await ctx.db.user.update({
      where: { id: input.id },
      data: { passwordHash: await argon2.hash(input.password) },
    });
    return { ok: true as const };
  }),

  /**
   * Removes or restores someone's access. People are never deleted, so their
   * name stays on the cards, comments and time they recorded.
   */
  setActive: adminProcedure.input(setActiveInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: input.id } });
      if (!user) throw new TRPCError({ code: "NOT_FOUND" });
      if (!input.active) {
        if (user.id === ctx.user.id) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "You can't remove your own access.",
          });
        }
        if (user.role === "ADMIN") await assertAnotherActiveAdmin(tx, user.id);
      }
      return tx.user.update({
        where: { id: user.id },
        data: { deactivatedAt: input.active ? null : new Date() },
        select: PUBLIC,
      });
    }),
  ),
});
