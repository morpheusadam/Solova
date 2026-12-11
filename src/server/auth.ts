import argon2 from "argon2";
import NextAuth, { type DefaultSession } from "next-auth";
import { cache } from "react";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";

import { db } from "~/server/db";

declare module "next-auth" {
  interface Session {
    user: { id: string } & DefaultSession["user"];
  }
}

// Accept a plain username OR an email as the login identifier (matched against
// the user's `email` column, case-insensitively).
const credentialsSchema = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
});

/**
 * Credentials auth for the team: argon2-hashed passwords, JWT session in an
 * httpOnly cookie. Accounts an admin has deactivated cannot sign in, and
 * getCurrentUser() / the tRPC guard reject their existing sessions too.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (raw) => {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const user = await db.user.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
        });
        if (!user || user.deactivatedAt) return null;

        const valid = await argon2.verify(user.passwordHash, parsed.data.password);
        if (!valid) return null;

        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        return { id: user.id, email: user.email, name: user.displayName };
      },
    }),
  ],
  callbacks: {
    jwt: ({ token, user }) => {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session: ({ session, token }) => ({
      ...session,
      user: { ...session.user, id: token.sub ?? "" },
    }),
  },
});

/**
 * The signed-in person, read fresh from the database (name and role may have
 * changed since they signed in). Null when signed out or deactivated.
 * Cached per request.
 */
export const getCurrentUser = cache(async () => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, email: true, displayName: true, role: true, deactivatedAt: true },
  });
  if (!user || user.deactivatedAt) return null;
  return user;
});
