import { redirect } from "next/navigation";

import { Wordmark } from "~/components/layout/sidebar";
import { getCurrentUser } from "~/server/auth";

import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const AREAS = [
  { name: "Boards and tasks", detail: "Every client project, card by card" },
  { name: "Clients", detail: "Companies, contacts and contracts" },
  { name: "Time", detail: "Tracked hours that feed billing" },
  { name: "Accounting", detail: "Invoices, payments and the books" },
];

export default async function LoginPage() {
  // A deactivated account's old session cookie lands here too; it gets the form.
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* the workspace, described — desktop only */}
      <section
        aria-label="About this workspace"
        className="hidden flex-col justify-between bg-surface-glass p-12 lg:flex"
      >
        <Wordmark className="text-xl" />
        <div className="max-w-md">
          <p className="text-3xl font-semibold tracking-[-0.02em] text-ink">
            The MexCode operations workspace.
          </p>
          <ul className="mt-8 flex flex-col gap-4">
            {AREAS.map((area) => (
              <li key={area.name} className="border-t border-line pt-4">
                <p className="font-medium text-ink">{area.name}</p>
                <p className="text-md text-ink-secondary">{area.detail}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-ink-subtle">© {new Date().getFullYear()} MexCode</p>
      </section>

      {/* sign in */}
      <section className="flex flex-col justify-center px-5 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Wordmark className="mb-12 block text-xl lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink">Sign in</h1>
          <p className="mt-1 mb-8 text-md text-ink-secondary">
            Use your MexCode workspace account.
          </p>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
