import { TRPCError } from "@trpc/server";
import argon2 from "argon2";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { appRouter } from "~/server/api/root";
import { createCallerFactory } from "~/server/api/trpc";

import { createCompanyTree, testDb, truncateAll } from "./helpers";

// These tests call the API directly with a session of their own, so the
// sign-in machinery (next-auth, which needs Next's runtime) isn't loaded.
vi.mock("~/server/auth", () => ({ auth: async () => null, getCurrentUser: async () => null }));

const createCaller = createCallerFactory(appRouter);

/** The API as a given person sees it. */
function as(userId: string) {
  return createCaller({
    db: testDb,
    headers: new Headers(),
    session: { user: { id: userId }, expires: new Date(Date.now() + 3600_000).toISOString() },
  });
}

async function person(email: string, role: "ADMIN" | "MEMBER" = "MEMBER") {
  return testDb.user.create({
    data: { email, displayName: email, role, passwordHash: await argon2.hash("not-used-123") },
  });
}

async function expectCode(promise: Promise<unknown>, code: TRPCError["code"]) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe("team accounts, assignment and the activity log", () => {
  beforeEach(truncateAll);
  afterAll(() => testDb.$disconnect());

  it("only admins can add people; members are refused", async () => {
    const admin = await person("owner", "ADMIN");
    const member = await person("sara");

    await expectCode(
      as(member.id).user.create({ displayName: "Omar", email: "omar", password: "long-enough-1" }),
      "FORBIDDEN",
    );

    const omar = await as(admin.id).user.create({
      displayName: "Omar Ali",
      email: "Omar",
      password: "long-enough-1",
    });
    expect(omar).toMatchObject({ email: "omar", role: "MEMBER" });
    expect(omar).not.toHaveProperty("passwordHash");

    await expectCode(
      as(admin.id).user.create({ displayName: "Dup", email: "omar", password: "long-enough-1" }),
      "CONFLICT",
    );
  });

  it("removing someone's access blocks their existing session at once", async () => {
    const admin = await person("owner", "ADMIN");
    const member = await person("sara");
    await expect(as(member.id).user.me()).resolves.toMatchObject({ email: "sara" });

    await as(admin.id).user.setActive({ id: member.id, active: false });
    await expectCode(as(member.id).user.me(), "UNAUTHORIZED");

    await as(admin.id).user.setActive({ id: member.id, active: true });
    await expect(as(member.id).user.me()).resolves.toMatchObject({ email: "sara" });
  });

  it("the workspace always keeps an active admin, and admins can't lock themselves out", async () => {
    const admin = await person("owner", "ADMIN");
    await expectCode(as(admin.id).user.setActive({ id: admin.id, active: false }), "BAD_REQUEST");
    await expectCode(as(admin.id).user.update({ id: admin.id, role: "MEMBER" }), "BAD_REQUEST");

    const second = await person("second", "ADMIN");
    await as(second.id).user.update({ id: admin.id, role: "MEMBER" });
    expect((await testDb.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe("MEMBER");
  });

  it("workspace settings and data export are admin-only", async () => {
    const member = await person("sara");
    await testDb.settings.create({ data: { id: 1 } });
    await expectCode(as(member.id).settings.update({ baseCurrency: "EUR" }), "FORBIDDEN");
    await expectCode(as(member.id).settings.exportAll(), "FORBIDDEN");
    await expect(as(member.id).settings.get()).resolves.toMatchObject({ id: 1 });
  });

  it("assigning a card records who assigned whom, and shows up for the assignee", async () => {
    const sara = await person("sara");
    const omar = await person("omar");
    const { cards } = await createCompanyTree();
    const card = cards[0]!;

    const first = await as(sara.id).card.setAssignee({ cardId: card.id, userId: omar.id, assigned: true });
    expect(first.changed).toBe(true);
    // Repeating it changes nothing and records nothing.
    const again = await as(sara.id).card.setAssignee({ cardId: card.id, userId: omar.id, assigned: true });
    expect(again.changed).toBe(false);

    const trail = await testDb.cardActivity.findMany({ where: { cardId: card.id, action: "ASSIGNED" } });
    expect(trail).toHaveLength(1);
    expect(trail[0]).toMatchObject({ actorId: sara.id, meta: { userId: omar.id } });

    const mine = await as(omar.id).dashboard.myCards();
    expect(mine.cards.map((c) => c.id)).toEqual([card.id]);
    expect((await as(sara.id).dashboard.myCards()).total).toBe(0);

    const events = await testDb.auditEvent.findMany({ where: { action: "card.setAssignee" } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actorId: sara.id,
      entityId: card.id,
      summary: card.title,
      meta: { person: "omar", assigned: true },
    });
  });

  it("deactivated people can't be assigned new cards", async () => {
    const admin = await person("owner", "ADMIN");
    const gone = await person("gone");
    await as(admin.id).user.setActive({ id: gone.id, active: false });
    const { cards } = await createCompanyTree();
    await expectCode(
      as(admin.id).card.setAssignee({ cardId: cards[0]!.id, userId: gone.id, assigned: true }),
      "BAD_REQUEST",
    );
  });

  it("card history and comments carry the person who did them", async () => {
    const sara = await person("sara");
    const omar = await person("omar");
    const { lists, cards } = await createCompanyTree();
    const card = cards[0]!;
    const done = lists.find((l) => l.name === "Done")!;

    await as(sara.id).card.move({ cardId: card.id, toListId: done.id, position: 1 });
    await as(omar.id).card.addComment({ cardId: card.id, body: "Looks good" });

    const moved = await testDb.cardActivity.findFirstOrThrow({ where: { cardId: card.id, action: "MOVED" } });
    expect(moved.actorId).toBe(sara.id);
    const comment = await testDb.cardComment.findFirstOrThrow({ where: { body: "Looks good" } });
    expect(comment.authorId).toBe(omar.id);

    // Someone else can't delete Omar's comment; Omar can.
    await expectCode(as(sara.id).card.deleteComment(comment.id), "FORBIDDEN");
    await as(omar.id).card.deleteComment(comment.id);

    const move = await testDb.auditEvent.findFirstOrThrow({ where: { action: "card.move" } });
    expect(move).toMatchObject({ actorId: sara.id, meta: { from: "To Do", to: "Done" } });
  });

  it("the activity log names who changed what, including what was deleted", async () => {
    const sara = await person("sara");
    const company = await as(sara.id).company.create({ name: "Acme Corp", billingModel: "HOURLY" });
    await as(sara.id).company.delete(company.id);

    const { items } = await as(sara.id).activity.list({ limit: 10 });
    expect(items.map((e) => [e.action, e.summary, e.actor?.displayName])).toEqual([
      ["company.delete", "Acme Corp", "sara"],
      ["company.create", "Acme Corp", "sara"],
    ]);
    expect(items[1]!.href).toBe(`/companies/${company.id}`);
  });

  it("each person runs their own timer, and can only change their own time", async () => {
    const sara = await person("sara");
    const omar = await person("omar");
    const { company } = await createCompanyTree();

    const saraTimer = await as(sara.id).timeEntry.startTimer({ companyId: company.id });
    const omarTimer = await as(omar.id).timeEntry.startTimer({ companyId: company.id });
    expect((await as(sara.id).timeEntry.running())?.id).toBe(saraTimer.id);
    expect((await as(omar.id).timeEntry.running())?.id).toBe(omarTimer.id);

    await expectCode(as(sara.id).timeEntry.stopTimer(omarTimer.id), "FORBIDDEN");
    await as(omar.id).timeEntry.stopTimer(omarTimer.id);
    expect(await as(omar.id).timeEntry.running()).toBeNull();
    expect((await as(sara.id).timeEntry.running())?.id).toBe(saraTimer.id);
  });
});
