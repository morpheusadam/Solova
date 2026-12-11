import { redirect } from "next/navigation";

import { AppBackground } from "~/components/layout/app-background";
import { Sidebar } from "~/components/layout/sidebar";
import { Topbar } from "~/components/layout/topbar";
import { MobileNav } from "~/components/layout/mobile-nav";
import { getCurrentUser } from "~/server/auth";
import { db } from "~/server/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const partner = await db.splitParty.findUnique({ where: { userId: user.id }, select: { id: true } });

  return (
    <>
      <AppBackground />
      <Sidebar showEarnings={Boolean(partner)} />
      <Topbar userName={user.displayName} userEmail={user.email} isAdmin={user.role === "ADMIN"} />
      <main className="min-h-[calc(100dvh-3.5rem)] p-4 pb-24 md:ms-60 md:p-6 md:pb-6">
        {children}
      </main>
      <MobileNav />
    </>
  );
}
