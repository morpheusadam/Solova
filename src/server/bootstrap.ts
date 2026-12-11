/**
 * First-run setup, executed once per server boot (from src/instrumentation.ts).
 *
 * Everything here is idempotent and never overwrites existing data:
 *  - the admin account, created only while the users table is empty, from
 *    ADMIN_EMAIL (a username or an email) and ADMIN_PASSWORD;
 *  - the settings singleton, named after the workspace (APP_WORKSPACE_NAME);
 *  - the default chart of accounts, board/card templates and the default
 *    automation rule.
 *
 * No sample business data is created — that stays in prisma/seed.ts for dev.
 */
import argon2 from "argon2";

import { BOARD_TEMPLATES } from "../../prisma/board-templates";
import { ensureDefaultChartOfAccounts } from "~/server/services/accounting/chart-of-accounts";
import { generateContractInvoices } from "~/server/services/accounting/contract-billing";
import { generateDueRecurringExpenses } from "~/server/services/accounting/recurring";
import { ensureDefaultTemplates } from "~/server/services/documents/load";
import { db } from "~/server/db";

const WORKSPACE_NAME = process.env.APP_WORKSPACE_NAME ?? "MexCode";

async function ensureAdmin() {
  if ((await db.user.count()) > 0) return;

  const login = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!login || !password) {
    console.warn(
      "[bootstrap] No users exist and ADMIN_EMAIL / ADMIN_PASSWORD are not set — nobody can sign in yet.",
    );
    return;
  }
  if (password.length < 10) {
    console.warn("[bootstrap] ADMIN_PASSWORD must be at least 10 characters; admin not created.");
    return;
  }

  await db.user.create({
    data: {
      email: login,
      passwordHash: await argon2.hash(password),
      displayName: process.env.ADMIN_NAME ?? `${WORKSPACE_NAME} Admin`,
      role: "ADMIN",
    },
  });
  console.log(`[bootstrap] Created admin account "${login}".`);
}

async function ensureSettings() {
  await db.settings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      freelancerName: WORKSPACE_NAME,
      timezone: process.env.APP_TIMEZONE ?? "UTC",
    },
  });
}

async function ensureTemplatesAndRules() {
  for (const t of BOARD_TEMPLATES) {
    if (!(await db.boardTemplate.findFirst({ where: { name: t.name } }))) {
      await db.boardTemplate.create({ data: { name: t.name, payload: t.payload } });
    }
  }
  if (!(await db.cardTemplate.findFirst({ where: { name: "Bug Report" } }))) {
    await db.cardTemplate.create({
      data: {
        name: "Bug Report",
        payload: {
          title: "Bug: ",
          description: "**Steps to reproduce**\n\n1.\n\n**Expected**\n\n**Actual**",
          labels: [{ name: "Bug", color: "#EB5A46" }],
          checklists: [{ title: "Triage", items: ["Reproduce", "Find cause", "Fix", "Verify"] }],
        },
      },
    });
  }
  if (!(await db.automationRule.findFirst({ where: { name: "Complete cards moved to Done" } }))) {
    await db.automationRule.create({
      data: {
        name: "Complete cards moved to Done",
        trigger: "CARD_MOVED_TO_LIST",
        conditions: { listName: "Done" },
        actions: [{ type: "MARK_COMPLETED" }],
      },
    });
  }
}

export async function bootstrap() {
  try {
    await ensureSettings();
    await ensureDefaultChartOfAccounts(db);
    await ensureTemplatesAndRules();
    await ensureDefaultTemplates(db);
    await ensureAdmin();
  } catch (error) {
    // Never take the server down over setup; the health check reports DB state.
    console.error("[bootstrap] First-run setup failed:", error);
  }
  startRecurringExpenseTimer();
}

/**
 * Subscriptions bill even when nobody opens Accounting: generate due
 * recurring expenses at boot and every six hours (also run on page loads).
 */
function startRecurringExpenseTimer() {
  const run = () => {
    generateDueRecurringExpenses(db)
      .then((n) => n && console.log(`[recurring] generated ${n} expense(s)`))
      .catch((error: unknown) => console.error("[recurring] generation failed", error));
    generateContractInvoices(db)
      .then((list) => list.length && console.log(`[billing] drafted ${list.length} contract invoice(s)`))
      .catch((error: unknown) => console.error("[billing] contract invoicing failed", error));
  };
  void run();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}
