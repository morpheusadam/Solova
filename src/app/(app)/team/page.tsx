import { type Metadata } from "next";

import { getCurrentUser } from "~/server/auth";

import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "People" };

export default async function TeamPage() {
  const user = await getCurrentUser();
  return <TeamView isAdmin={user?.role === "ADMIN"} currentUserId={user?.id ?? ""} />;
}
