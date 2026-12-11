/** Runs once when the Next.js server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.SKIP_ENV_VALIDATION) return; // `next build` — no database
  const { bootstrap } = await import("./server/bootstrap");
  await bootstrap();
}
