import { type Prisma } from "@prisma/client";

import { type Tx } from "~/server/db";

/**
 * The workspace audit log: one row per change, saying who made it, to what,
 * and when. The tRPC middleware calls prepareAudit() before a mutation runs
 * (to capture names of things about to be deleted, or a card's list before a
 * move) and recordAuditEvent() after it succeeds.
 *
 * The wording shown to people lives in lib/audit-text.ts, keyed by action, so
 * it can change without touching stored rows.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- inputs and results vary per procedure */

type Ref = {
  entityId?: string | null;
  summary?: string | null;
  href?: string | null;
  meta?: Record<string, unknown> | null;
};

interface Spec {
  entity: string;
  /** Runs before the change. Return `null` to leave this change out of the log. */
  before?: (db: Tx, input: any) => Promise<Ref | null>;
  /**
   * Describes the change from its input, its result and what `before` found.
   * Return `null` when nothing actually changed.
   */
  after?: (args: { db: Tx; input: any; data: any; before: Ref }) => Promise<Ref | null> | Ref | null;
}

export interface PreparedAudit {
  action: string;
  entity: string;
  before: Ref;
}

const SUMMARY_MAX = 160;

function clip(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX - 1)}…` : text;
}

function labelOf(row: any): string | null {
  if (!row || typeof row !== "object") return null;
  return clip(
    row.name ?? row.title ?? row.invoiceNumber ?? row.number ?? row.displayName ?? row.description ?? row.body,
  );
}

function idOf(input: any): string | null {
  if (typeof input === "string") return input;
  if (input && typeof input === "object" && typeof input.id === "string") return input.id;
  return null;
}

const HREF: Record<string, (row: any) => string | null> = {
  company: (r) => (r?.id ? `/companies/${r.id}` : null),
  project: (r) => (r?.id ? `/projects/${r.id}` : null),
  board: (r) => (r?.id ? `/boards/${r.id}` : null),
  card: (r) => (r?.id && r?.boardId ? `/boards/${r.boardId}?card=${r.id}` : null),
  list: (r) => (r?.boardId ? `/boards/${r.boardId}` : null),
  label: (r) => (r?.boardId ? `/boards/${r.boardId}` : null),
  contact: () => "/contacts",
  note: () => "/notes",
  time: () => "/time",
  invoice: (r) => (r?.id ? `/accounting/invoices/${r.id}` : "/accounting?tab=invoices"),
  quotation: (r) => (r?.id ? `/accounting/quotations/${r.id}` : "/accounting?tab=quotations"),
  document: () => "/accounting/designer",
  contract: (r) => (r?.id ? `/accounting/contracts/${r.id}` : "/accounting?tab=contracts"),
  split: () => "/accounting?tab=splits",
  payment: () => "/accounting",
  expense: () => "/accounting?tab=expenses",
  account: () => "/accounting",
  journal: () => "/accounting",
  user: () => "/team",
  settings: () => "/settings",
  template: () => "/settings",
};

async function cardRef(db: Tx, cardId: string | null | undefined): Promise<Ref> {
  if (!cardId) return {};
  const card = await db.card.findUnique({
    where: { id: cardId },
    select: { id: true, title: true, boardId: true },
  });
  return card ? { entityId: card.id, summary: clip(card.title), href: HREF.card!(card) } : {};
}

/** A lookup that remembers the name of something before it is deleted. */
function named(find: (db: Tx, id: string) => Promise<any>): NonNullable<Spec["before"]> {
  return async (db, input) => {
    const id = idOf(input);
    if (!id) return {};
    return { entityId: id, summary: labelOf(await find(db, id)) };
  };
}

const deletedCardChild =
  (find: (db: Tx, id: string) => Promise<{ cardId: string } | null>): NonNullable<Spec["before"]> =>
  async (db, input) => {
    const id = idOf(input);
    const row = id ? await find(db, id) : null;
    return row ? cardRef(db, row.cardId) : {};
  };

const checklistItemCard = (db: Tx, id: string) =>
  db.checklistItem
    .findUnique({ where: { id }, select: { text: true, checklist: { select: { cardId: true } } } })
    .then((item) => (item ? { cardId: item.checklist.cardId, text: item.text } : null));

const SPECS: Record<string, Spec> = {
  // ── companies & contacts ──
  "company.create": { entity: "company" },
  "company.update": { entity: "company" },
  "company.delete": { entity: "company", before: named((db, id) => db.company.findUnique({ where: { id } })) },
  "contact.create": { entity: "contact" },
  "contact.update": { entity: "contact" },
  "contact.delete": { entity: "contact", before: named((db, id) => db.contact.findUnique({ where: { id } })) },
  "contract.create": { entity: "contract" },
  "contract.update": { entity: "contract" },
  "contract.delete": { entity: "contract", before: named((db, id) => db.contract.findUnique({ where: { id } })) },
  "product.create": { entity: "product" },
  "product.update": { entity: "product" },
  "product.delete": { entity: "product", before: named((db, id) => db.product.findUnique({ where: { id } })) },

  // ── projects ──
  "project.create": { entity: "project" },
  "project.update": { entity: "project" },
  "project.delete": { entity: "project", before: named((db, id) => db.project.findUnique({ where: { id } })) },
  "project.addNote": {
    entity: "project",
    after: async ({ db, input }) => {
      const project = await db.project.findUnique({ where: { id: input.projectId } });
      return { entityId: project?.id, summary: labelOf(project), href: HREF.project!(project) };
    },
  },
  "project.deleteNote": {
    entity: "project",
    before: async (db, input) => {
      const note = await db.projectNote.findUnique({ where: { id: idOf(input) ?? "" }, include: { project: true } });
      return note ? { entityId: note.projectId, summary: labelOf(note.project), href: HREF.project!(note.project) } : {};
    },
  },
  "project.setCustomField": {
    entity: "project",
    after: async ({ db, input }) => {
      const project = await db.project.findUnique({ where: { id: input.projectId } });
      return { entityId: project?.id, summary: labelOf(project), href: HREF.project!(project), meta: { field: clip(input.fieldKey) } };
    },
  },
  "project.deleteCustomField": {
    entity: "project",
    before: async (db, input) => {
      const field = await db.projectCustomField.findUnique({ where: { id: idOf(input) ?? "" }, include: { project: true } });
      return field
        ? { entityId: field.projectId, summary: labelOf(field.project), href: HREF.project!(field.project), meta: { field: field.fieldKey } }
        : {};
    },
  },

  // ── boards & lists ──
  "board.create": { entity: "board" },
  "board.fromTemplate": { entity: "board" },
  "board.update": { entity: "board" },
  "board.archive": {
    entity: "board",
    after: ({ input, data }) => ({ entityId: data?.id, summary: labelOf(data), href: HREF.board!(data), meta: { archived: Boolean(input.archived) } }),
  },
  "board.delete": { entity: "board", before: named((db, id) => db.board.findUnique({ where: { id } })) },
  "board.saveAsTemplate": { entity: "template", after: ({ data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/settings", meta: { kind: "board" } }) },
  "board.deleteTemplate": { entity: "template", before: named((db, id) => db.boardTemplate.findUnique({ where: { id } })) },
  "list.create": { entity: "list" },
  "list.rename": { entity: "list" },
  "list.move": { entity: "list", before: async () => null }, // reordering columns
  "list.delete": {
    entity: "list",
    before: async (db, input) => {
      const list = await db.list.findUnique({ where: { id: idOf(input) ?? "" } });
      return list ? { entityId: list.id, summary: labelOf(list), href: HREF.list!(list) } : {};
    },
  },

  // ── cards ──
  "card.create": { entity: "card" },
  "card.fromTemplate": { entity: "card" },
  "card.convertItemToCard": { entity: "card" },
  "card.update": {
    entity: "card",
    after: ({ input, data }) => {
      const fields = Object.keys(input ?? {}).filter((k) => k !== "id");
      return {
        entityId: data?.id,
        summary: labelOf(data),
        href: HREF.card!(data),
        meta: { fields, ...(typeof input?.isCompleted === "boolean" ? { completed: input.isCompleted } : {}) },
      };
    },
  },
  "card.move": {
    entity: "card",
    // Reordering inside the same list is not worth a line in the log.
    before: async (db, input) => {
      const card = await db.card.findUnique({ where: { id: input?.cardId ?? "" }, include: { list: true } });
      if (!card || card.listId === input?.toListId) return null;
      return { meta: { from: card.list.name } };
    },
    after: async ({ db, input, data, before }) => {
      const list = await db.list.findUnique({ where: { id: input.toListId } });
      return { entityId: data?.id, summary: labelOf(data), href: HREF.card!(data), meta: { ...before.meta, to: list?.name ?? null } };
    },
  },
  "card.rebalance": { entity: "card", before: async () => null },
  "card.archive": {
    entity: "card",
    after: ({ input, data }) => ({ entityId: data?.id, summary: labelOf(data), href: HREF.card!(data), meta: { archived: Boolean(input.archived) } }),
  },
  "card.delete": { entity: "card", before: named((db, id) => db.card.findUnique({ where: { id } })) },
  "card.saveAsTemplate": { entity: "template", after: ({ data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/settings", meta: { kind: "card" } }) },
  "card.deleteCardTemplate": { entity: "template", before: named((db, id) => db.cardTemplate.findUnique({ where: { id } })) },
  "card.createLabel": { entity: "label" },
  "card.updateLabel": { entity: "label" },
  "card.deleteLabel": {
    entity: "label",
    before: async (db, input) => {
      const label = await db.label.findUnique({ where: { id: idOf(input) ?? "" } });
      return label ? { entityId: label.id, summary: labelOf(label), href: HREF.label!(label) } : {};
    },
  },
  "card.toggleLabel": {
    entity: "card",
    after: async ({ db, input, data }) => {
      const [ref, label] = await Promise.all([
        cardRef(db, input.cardId),
        db.label.findUnique({ where: { id: input.labelId } }),
      ]);
      return { ...ref, meta: { label: label?.name ?? null, attached: Boolean(data?.attached) } };
    },
  },
  "card.addChecklist": {
    entity: "card",
    after: async ({ db, input }) => ({ ...(await cardRef(db, input.cardId)), meta: { checklist: clip(input.title) } }),
  },
  "card.deleteChecklist": {
    entity: "card",
    before: deletedCardChild((db, id) => db.checklist.findUnique({ where: { id }, select: { cardId: true } })),
  },
  "card.addChecklistItem": {
    entity: "card",
    after: async ({ db, input }) => {
      const checklist = await db.checklist.findUnique({ where: { id: input.checklistId }, select: { cardId: true } });
      return { ...(await cardRef(db, checklist?.cardId)), meta: { item: clip(input.text) } };
    },
  },
  "card.toggleChecklistItem": {
    entity: "card",
    before: async (db, input) => {
      const item = await checklistItemCard(db, idOf(input) ?? "");
      return item ? { ...(await cardRef(db, item.cardId)), meta: { item: clip(item.text), checked: Boolean(input.isChecked) } } : {};
    },
  },
  "card.setChecklistItemDueDate": {
    entity: "card",
    before: async (db, input) => {
      const item = await checklistItemCard(db, idOf(input) ?? "");
      return item ? { ...(await cardRef(db, item.cardId)), meta: { item: clip(item.text) } } : {};
    },
  },
  "card.deleteChecklistItem": {
    entity: "card",
    before: async (db, input) => {
      const item = await checklistItemCard(db, idOf(input) ?? "");
      return item ? { ...(await cardRef(db, item.cardId)), meta: { item: clip(item.text) } } : {};
    },
  },
  "card.addComment": { entity: "card", after: ({ db, input }) => cardRef(db, input.cardId) },
  "card.deleteComment": {
    entity: "card",
    before: deletedCardChild((db, id) => db.cardComment.findUnique({ where: { id }, select: { cardId: true } })),
  },
  "card.addAttachment": {
    entity: "card",
    after: async ({ db, input }) => ({ ...(await cardRef(db, input.cardId)), meta: { file: clip(input.fileName) } }),
  },
  "card.deleteAttachment": {
    entity: "card",
    before: async (db, input) => {
      const file = await db.cardAttachment.findUnique({ where: { id: idOf(input) ?? "" } });
      return file ? { ...(await cardRef(db, file.cardId)), meta: { file: clip(file.fileName) } } : {};
    },
  },
  "card.setAssignee": {
    entity: "card",
    after: async ({ db, input, data }) => {
      if (!data?.changed) return null;
      const person = await db.user.findUnique({ where: { id: input.userId }, select: { displayName: true } });
      return {
        ...(await cardRef(db, input.cardId)),
        meta: { person: person?.displayName ?? null, personId: input.userId, assigned: Boolean(data?.assigned) },
      };
    },
  },

  // ── notes ──
  "note.create": { entity: "note" },
  "note.update": { entity: "note" },
  "note.togglePin": {
    entity: "note",
    after: ({ input, data }) => ({ entityId: data?.id, summary: labelOf(data) ?? clip(data?.body), href: "/notes", meta: { pinned: Boolean(input.pinned) } }),
  },
  "note.delete": {
    entity: "note",
    before: async (db, input) => {
      const note = await db.note.findUnique({ where: { id: idOf(input) ?? "" } });
      return { entityId: idOf(input), summary: note ? labelOf(note) ?? clip(note.body) : null };
    },
  },

  // ── time ──
  "timeEntry.create": { entity: "time" },
  "timeEntry.update": { entity: "time" },
  "timeEntry.delete": { entity: "time", before: named((db, id) => db.timeEntry.findUnique({ where: { id } })) },
  "timeEntry.startTimer": { entity: "time" },
  "timeEntry.stopTimer": {
    entity: "time",
    after: ({ data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/time", meta: { seconds: data?.durationSeconds ?? null } }),
  },

  // ── accounting ──
  "accounting.createAccount": { entity: "account" },
  "accounting.updateAccount": { entity: "account" },
  "accounting.createJournalEntry": { entity: "journal", after: ({ input, data }) => ({ entityId: data?.id, summary: clip(input.memo), href: "/accounting" }) },
  "accounting.reverseEntry": { entity: "journal", after: ({ input }) => ({ entityId: idOf(input), href: "/accounting" }) },
  "accounting.createInvoice": { entity: "invoice" },
  "accounting.postInvoice": { entity: "invoice" },
  "accounting.voidInvoice": { entity: "invoice" },
  "accounting.deleteDraftInvoice": { entity: "invoice", before: named((db, id) => db.invoice.findUnique({ where: { id } })) },
  "accounting.createPayment": {
    entity: "payment",
    after: async ({ db, input, data }) => {
      const [invoice, company] = await Promise.all([
        input.invoiceId ? db.invoice.findUnique({ where: { id: input.invoiceId } }) : null,
        db.company.findUnique({ where: { id: input.companyId } }),
      ]);
      return {
        entityId: data?.id,
        summary: invoice?.invoiceNumber ?? labelOf(company),
        href: "/accounting",
        meta: { amountMinor: Number(input.amountMinor), currency: invoice?.currencyCode ?? company?.currencyCode ?? null },
      };
    },
  },
  "accounting.createExpense": { entity: "expense" },
  "accounting.updateExpense": { entity: "expense" },
  "accounting.voidExpense": { entity: "expense" },
  "accounting.updateInvoice": { entity: "invoice" },
  "accounting.duplicateInvoice": { entity: "invoice" },
  "accounting.createRecurringExpense": { entity: "expense" },
  "accounting.updateRecurringExpense": { entity: "expense" },
  "accounting.setRecurringRate": { entity: "expense" },
  "accounting.deleteRecurringRate": { entity: "expense" },
  "accounting.deleteRecurringExpense": { entity: "expense" },
  "accounting.generateRecurringExpenses": { entity: "expense", before: async () => null },
  "quotation.delete": { entity: "quotation", before: named((db, id) => db.quotation.findUnique({ where: { id } })) },
  "document.deleteTemplate": { entity: "document", before: named((db, id) => db.documentTemplate.findUnique({ where: { id } })) },

  // ── workspace ──
  "settings.update": { entity: "settings", after: () => ({ href: "/settings" }) },
  "settings.exportAll": { entity: "settings", after: () => ({ href: "/settings" }) },
  "settings.changePassword": { entity: "user", after: () => ({}) },
  "settings.toggleAutomationRule": {
    entity: "settings",
    after: ({ input, data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/settings", meta: { enabled: Boolean(input.isEnabled) } }),
  },
  "user.create": { entity: "user", after: ({ data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/team", meta: { role: data?.role } }) },
  "user.update": { entity: "user", after: ({ data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/team", meta: { role: data?.role } }) },
  "user.resetPassword": { entity: "user", before: named((db, id) => db.user.findUnique({ where: { id } })) },
  "user.setActive": {
    entity: "user",
    after: ({ input, data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/team", meta: { active: Boolean(input.active) } }),
  },
  "user.updateMe": { entity: "user", after: ({ data }) => ({ entityId: data?.id, summary: labelOf(data), href: "/team" }) },
};

/** Looks up what must be known before the change runs; `null` = don't record. */
export async function prepareAudit(db: Tx, path: string, input: unknown): Promise<PreparedAudit | null> {
  const spec = SPECS[path];
  const entity = spec?.entity ?? path.split(".")[0] ?? "other";
  if (!spec?.before) return { action: path, entity, before: {} };
  const before = await spec.before(db, input);
  return before === null ? null : { action: path, entity, before };
}

export async function recordAuditEvent(
  db: Tx,
  prepared: PreparedAudit,
  args: { actorId: string | null; input: unknown; data: unknown },
) {
  const spec = SPECS[prepared.action];
  const { before } = prepared;
  const data = args.data as any;

  const described: Ref | null = spec?.after
    ? await spec.after({ db, input: args.input, data, before })
    : {
        entityId: (data && typeof data === "object" && typeof data.id === "string" ? data.id : null) ?? idOf(args.input),
        summary: labelOf(data),
        href: data && typeof data === "object" && data.id ? (HREF[prepared.entity]?.(data) ?? null) : null,
      };

  if (!described) return;

  const meta = { ...(before.meta ?? {}), ...(described.meta ?? {}) };
  await db.auditEvent.create({
    data: {
      actorId: args.actorId,
      action: prepared.action,
      entityType: prepared.entity,
      entityId: described.entityId ?? before.entityId ?? null,
      summary: described.summary ?? before.summary ?? null,
      href: described.href ?? before.href ?? null,
      meta: Object.keys(meta).length ? (meta as Prisma.InputJsonValue) : undefined,
    },
  });
}
