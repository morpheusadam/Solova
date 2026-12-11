import { z } from "zod";

import { uuid } from "./common";

export const userRoles = ["ADMIN", "MEMBER"] as const;

/** What people type at sign-in: a short username or an email address. */
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Use at least 2 characters")
  .max(120)
  .regex(
    /^[a-z0-9._@+-]+$/,
    "Use letters, numbers, dots, dashes or an email address (no spaces)",
  );

export const displayName = z.string().trim().min(1, "Enter a name").max(120);

export const newPassword = z.string().min(10, "Use at least 10 characters").max(200);

export const createUserInput = z.object({
  displayName,
  email: username,
  role: z.enum(userRoles).default("MEMBER"),
  password: newPassword,
});

export const updateUserInput = z.object({
  id: uuid,
  displayName: displayName.optional(),
  email: username.optional(),
  role: z.enum(userRoles).optional(),
});

export const resetPasswordInput = z.object({ id: uuid, password: newPassword });

export const setActiveInput = z.object({ id: uuid, active: z.boolean() });

export const updateMeInput = z.object({ displayName });
