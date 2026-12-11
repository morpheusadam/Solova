import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";
import { accountingRouter } from "~/server/api/routers/accounting";
import { activityRouter } from "~/server/api/routers/activity";
import { boardRouter } from "~/server/api/routers/board";
import { cardRouter } from "~/server/api/routers/card";
import { companyRouter } from "~/server/api/routers/company";
import { contactRouter } from "~/server/api/routers/contact";
import { contractRouter } from "~/server/api/routers/contract";
import { dashboardRouter } from "~/server/api/routers/dashboard";
import { documentRouter } from "~/server/api/routers/document";
import { listRouter } from "~/server/api/routers/list";
import { noteRouter } from "~/server/api/routers/note";
import { productRouter } from "~/server/api/routers/product";
import { projectRouter } from "~/server/api/routers/project";
import { quotationRouter } from "~/server/api/routers/quotation";
import { settingsRouter } from "~/server/api/routers/settings";
import { splitRouter } from "~/server/api/routers/split";
import { taskRouter } from "~/server/api/routers/task";
import { timeEntryRouter } from "~/server/api/routers/time-entry";
import { userRouter } from "~/server/api/routers/user";

/** One router per feature module — additive, mirrors the schema modules. */
export const appRouter = createTRPCRouter({
  company: companyRouter,
  contact: contactRouter,
  contract: contractRouter,
  split: splitRouter,
  project: projectRouter,
  product: productRouter,
  board: boardRouter,
  list: listRouter,
  card: cardRouter,
  task: taskRouter,
  note: noteRouter,
  timeEntry: timeEntryRouter,
  accounting: accountingRouter,
  quotation: quotationRouter,
  document: documentRouter,
  dashboard: dashboardRouter,
  settings: settingsRouter,
  user: userRouter,
  activity: activityRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
