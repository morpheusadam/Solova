import { formatMinor } from "~/lib/money";
import { formatDuration } from "~/lib/time";

/**
 * How activity reads on screen: "{person} {lead} {subject} {tail}", where the
 * subject is the name of the thing acted on (shown bold, linked when it still
 * exists). Stored rows keep only the action key and facts, so wording can
 * change here without touching the database.
 */
export interface Phrase {
  lead: string;
  tail?: string;
  /** Leave the stored name out (it is already said in `lead`). */
  hideSubject?: boolean;
}

type Meta = Record<string, unknown> | null | undefined;

const str = (value: unknown) => (typeof value === "string" && value ? value : null);
const quoted = (value: unknown) => (str(value) ? `“${str(value)}”` : "an item");

const SIMPLE: Record<string, string> = {
  "company.create": "added the company",
  "company.update": "updated the company",
  "company.delete": "deleted the company",
  "contact.create": "added the contact",
  "contact.update": "updated the contact",
  "contact.delete": "deleted the contact",
  "contract.create": "added the contract",
  "contract.update": "updated the contract",
  "contract.delete": "deleted the contract",
  "product.create": "added the product",
  "product.update": "updated the product",
  "product.delete": "deleted the product",
  "project.create": "created the project",
  "project.update": "updated the project",
  "project.delete": "deleted the project",
  "project.addNote": "added a note to the project",
  "project.deleteNote": "deleted a note from the project",
  "board.create": "created the board",
  "board.fromTemplate": "created the board",
  "board.update": "updated the board",
  "board.delete": "deleted the board",
  "board.saveAsTemplate": "saved the board template",
  "board.deleteTemplate": "deleted the template",
  "list.create": "added the list",
  "list.rename": "renamed a list to",
  "list.delete": "deleted the list",
  "card.create": "created the card",
  "card.fromTemplate": "created the card",
  "card.convertItemToCard": "turned a checklist item into the card",
  "card.delete": "deleted the card",
  "card.saveAsTemplate": "saved the card template",
  "card.deleteCardTemplate": "deleted the template",
  "card.createLabel": "created the label",
  "card.updateLabel": "updated the label",
  "card.deleteLabel": "deleted the label",
  "card.addChecklist": "added a checklist to",
  "card.deleteChecklist": "deleted a checklist from",
  "card.addComment": "commented on",
  "card.deleteComment": "deleted a comment on",
  "note.create": "added a note",
  "note.update": "edited the note",
  "note.delete": "deleted the note",
  "timeEntry.create": "logged time for",
  "timeEntry.update": "edited time logged for",
  "timeEntry.delete": "deleted time logged for",
  "timeEntry.startTimer": "started a timer for",
  "accounting.createAccount": "added the account",
  "accounting.updateAccount": "updated the account",
  "accounting.createJournalEntry": "posted a journal entry",
  "accounting.reverseEntry": "reversed a journal entry",
  "accounting.createInvoice": "created the invoice",
  "accounting.postInvoice": "sent the invoice",
  "accounting.voidInvoice": "voided the invoice",
  "accounting.deleteDraftInvoice": "deleted the draft invoice",
  "accounting.createExpense": "recorded the expense",
  "settings.update": "changed the workspace settings",
  "settings.exportAll": "exported all workspace data",
  "settings.changePassword": "changed their password",
  "user.update": "updated the account of",
  "user.resetPassword": "reset the password for",
  "user.updateMe": "changed their name to",
};

/** A line in the workspace activity log. */
export function describeEvent(event: {
  action: string;
  meta?: unknown;
  actorId?: string | null;
}): Phrase {
  const meta = (event.meta ?? null) as Meta;
  switch (event.action) {
    case "board.archive":
      return { lead: meta?.archived ? "archived the board" : "restored the board" };
    case "card.archive":
      return { lead: meta?.archived ? "archived the card" : "restored the card" };
    case "card.update":
      return { lead: cardUpdateLead(meta, "the card") };
    case "card.move":
      return {
        lead: "moved",
        tail: [str(meta?.from) && `from ${str(meta?.from)}`, str(meta?.to) && `to ${str(meta?.to)}`]
          .filter(Boolean)
          .join(" "),
      };
    case "card.toggleLabel":
      return {
        lead: meta?.attached
          ? `added the label ${quoted(meta?.label)} to`
          : `removed the label ${quoted(meta?.label)} from`,
      };
    case "card.addChecklistItem":
      return { lead: `added ${quoted(meta?.item)} to the checklist on` };
    case "card.toggleChecklistItem":
      return {
        lead: meta?.checked ? `checked off ${quoted(meta?.item)} on` : `unchecked ${quoted(meta?.item)} on`,
      };
    case "card.setChecklistItemDueDate":
      return { lead: `set a due date for ${quoted(meta?.item)} on` };
    case "card.deleteChecklistItem":
      return { lead: `removed ${quoted(meta?.item)} from` };
    case "card.addAttachment":
      return { lead: `attached ${quoted(meta?.file)} to` };
    case "card.deleteAttachment":
      return { lead: `removed the attachment ${quoted(meta?.file)} from` };
    case "card.setAssignee": {
      const self = event.actorId && meta?.personId === event.actorId;
      const person = str(meta?.person) ?? "someone";
      if (meta?.assigned) return { lead: self ? "took on" : `assigned ${person} to` };
      return { lead: self ? "stepped off" : `removed ${person} from` };
    }
    case "project.setCustomField":
      return { lead: `set ${quoted(meta?.field)} on the project` };
    case "project.deleteCustomField":
      return { lead: `removed ${quoted(meta?.field)} from the project` };
    case "note.togglePin":
      return { lead: meta?.pinned ? "pinned the note" : "unpinned the note" };
    case "timeEntry.stopTimer": {
      const seconds = typeof meta?.seconds === "number" ? meta.seconds : null;
      return { lead: seconds ? `stopped the timer after ${formatDuration(seconds)} on` : "stopped the timer on" };
    }
    case "accounting.createPayment": {
      const amount =
        typeof meta?.amountMinor === "number" && str(meta?.currency)
          ? formatMinor(meta.amountMinor, str(meta?.currency)!)
          : null;
      return { lead: amount ? `recorded a payment of ${amount} for` : "recorded a payment for" };
    }
    case "settings.toggleAutomationRule":
      return { lead: meta?.enabled ? "turned on the automation" : "turned off the automation" };
    case "user.create":
      return { lead: "added", tail: meta?.role === "ADMIN" ? "to the team as an admin" : "to the team" };
    case "user.setActive":
      return { lead: meta?.active ? "restored access for" : "removed access for" };
  }
  return { lead: SIMPLE[event.action] ?? "made a change" };
}

function cardUpdateLead(meta: Meta, noun: string): string {
  if (meta?.completed === true) return `completed ${noun}`;
  if (meta?.completed === false) return `reopened ${noun}`;
  const fields = Array.isArray(meta?.fields) ? (meta.fields as string[]) : [];
  if (fields.length === 1) {
    switch (fields[0]) {
      case "title":
        return `renamed ${noun} to`;
      case "description":
        return `edited the description of ${noun}`;
      case "dueDate":
        return `changed the due date of ${noun}`;
      case "startDate":
        return `changed the start date of ${noun}`;
      case "cover":
        return `changed the cover of ${noun}`;
    }
  }
  return `updated ${noun}`;
}

/** A line in one card's own history, where the card itself goes without saying. */
export function describeCardActivity(activity: {
  action: string;
  meta?: unknown;
  actorId?: string | null;
}): string {
  const meta = (activity.meta ?? null) as Meta;
  switch (activity.action) {
    case "CREATED":
      if (meta?.convertedFromChecklistItem) return "created this card from a checklist item";
      if (str(meta?.fromTemplate)) return `created this card from the template ${quoted(meta?.fromTemplate)}`;
      return str(meta?.listName) ? `added this card to ${str(meta?.listName)}` : "created this card";
    case "MOVED":
      return str(meta?.toListName) ? `moved this card to ${str(meta?.toListName)}` : "moved this card";
    case "COMPLETED":
      return "marked this card complete";
    case "COMMENTED":
      return "commented";
    case "ARCHIVED":
      return "archived this card";
    case "ASSIGNED": {
      const self = activity.actorId && meta?.userId === activity.actorId;
      return self ? "joined this card" : `assigned ${str(meta?.name) ?? "someone"}`;
    }
    case "UNASSIGNED": {
      const self = activity.actorId && meta?.userId === activity.actorId;
      return self ? "left this card" : `removed ${str(meta?.name) ?? "someone"}`;
    }
    case "UPDATED":
      if (meta?.restored) return "restored this card";
      if (str(meta?.attachment)) return `attached ${quoted(meta?.attachment)}`;
      if (Array.isArray(meta?.fields) && (meta.fields as string[]).includes("isCompleted"))
        return "marked this card incomplete";
      return cardUpdateLead(meta, "this card").replace(/ to$/, "");
  }
  return "changed this card";
}
