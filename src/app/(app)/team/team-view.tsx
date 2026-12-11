"use client";

import { Copy, KeyRound, MoreHorizontal, Pencil, UserCheck, UserPlus, UserX } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "~/components/shared/confirm-dialog";
import { Field } from "~/components/shared/field";
import { PageHeader } from "~/components/shared/page-header";
import { Avatar } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { toast } from "~/components/ui/toast";
import { formatFull, timeAgo } from "~/lib/time";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";

type Person = RouterOutputs["user"]["list"][number];
type Role = "ADMIN" | "MEMBER";
type FieldErrors = Partial<Record<string, string>>;

const ROLE_LABEL: Record<Role, string> = { ADMIN: "Admin", MEMBER: "Member" };

/** 14 characters from an alphabet without look-alikes (no 0/O, 1/l/I). */
function suggestPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function fieldErrorsOf(error: {
  message: string;
  data?: { zodError?: { fieldErrors: Record<string, string[] | undefined> } | null } | null;
}): FieldErrors {
  const fields = error.data?.zodError?.fieldErrors;
  if (!fields) return { form: error.message };
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v?.[0]]));
}

export function TeamView({ isAdmin, currentUserId }: { isAdmin: boolean; currentUserId: string }) {
  const utils = api.useUtils();
  const { data: people, isLoading } = api.user.list.useQuery();

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [resetting, setResetting] = useState<Person | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const [shareable, setShareable] = useState<{
    name: string;
    username: string;
    password: string;
    isNew: boolean;
  } | null>(null);

  const refresh = () => Promise.all([utils.user.list.invalidate(), utils.user.directory.invalidate()]);

  const setActive = api.user.setActive.useMutation({
    onSuccess: async (person, input) => {
      await refresh();
      toast.success(
        input.active
          ? `${person.displayName} can sign in again`
          : `${person.displayName} can no longer sign in`,
      );
    },
    onError: (e) => toast.error(e.message),
  });

  const active = people?.filter((p) => !p.deactivatedAt) ?? [];
  const admins = active.filter((p) => p.role === "ADMIN").length;

  return (
    <>
      <PageHeader
        title="People"
        description="Everyone who can sign in to MexCode. Admins add people and manage workspace settings; members can use everything else."
        actions={
          isAdmin ? (
            <Button onClick={() => setAdding(true)}>
              <UserPlus aria-hidden />
              Add a person
            </Button>
          ) : null
        }
      />

      {isLoading || !people ? (
        <Skeleton className="h-64" />
      ) : (
        <section aria-label="Team" className="glass-card overflow-x-auto">
          <table className="w-full min-w-[640px] text-md">
            <caption className="sr-only">
              {active.length} {active.length === 1 ? "person" : "people"} with access, {admins}{" "}
              {admins === 1 ? "admin" : "admins"}
            </caption>
            <thead>
              <tr className="border-b border-line text-sm text-ink-subtle">
                <th scope="col" className="px-4 py-2.5 text-start font-medium">
                  Name
                </th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">
                  Username
                </th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">
                  Role
                </th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">
                  Last signed in
                </th>
                {isAdmin ? (
                  <th scope="col" className="w-14 px-4 py-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => {
                const you = person.id === currentUserId;
                const off = Boolean(person.deactivatedAt);
                return (
                  <tr key={person.id} className="border-b border-line-glass-subtle last:border-b-0">
                    <td className="px-4 py-3">
                      <span className={cn("flex items-center gap-3", off && "opacity-60")}>
                        <Avatar name={person.displayName} size={32} />
                        <span className="font-medium text-ink">{person.displayName}</span>
                        {you ? <span className="text-ink-subtle">(you)</span> : null}
                      </span>
                    </td>
                    <td className={cn("px-4 py-3 text-ink-secondary", off && "opacity-60")}>
                      {person.email}
                    </td>
                    <td className="px-4 py-3">
                      {off ? (
                        <Badge variant="neutral">No access</Badge>
                      ) : (
                        <Badge variant={person.role === "ADMIN" ? "info" : "neutral"}>
                          {ROLE_LABEL[person.role]}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">
                      {person.lastLoginAt ? (
                        <time
                          dateTime={new Date(person.lastLoginAt).toISOString()}
                          title={formatFull(person.lastLoginAt)}
                        >
                          {timeAgo(person.lastLoginAt)}
                        </time>
                      ) : (
                        <span className="text-ink-subtle">Not yet</span>
                      )}
                    </td>
                    {isAdmin ? (
                      <td className="px-4 py-3 text-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="iconSm"
                              aria-label={`Manage ${person.displayName}`}
                            >
                              <MoreHorizontal aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem onSelect={() => setEditing(person)}>
                              <Pencil aria-hidden className="size-4" />
                              Edit details
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setResetting(person)}>
                              <KeyRound aria-hidden className="size-4" />
                              Set a new password
                            </DropdownMenuItem>
                            {!you ? (
                              <>
                                <DropdownMenuSeparator />
                                {off ? (
                                  <DropdownMenuItem
                                    onSelect={() =>
                                      setActive.mutate({ id: person.id, active: true })
                                    }
                                  >
                                    <UserCheck aria-hidden className="size-4" />
                                    Restore access
                                  </DropdownMenuItem>
                                ) : (
                                  <DropdownMenuItem onSelect={() => setRemoving(person)}>
                                    <UserX aria-hidden className="size-4" />
                                    Remove access
                                  </DropdownMenuItem>
                                )}
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {isAdmin ? (
        <>
          <PersonDialog
            key={adding ? "add-open" : "add-closed"}
            open={adding}
            onOpenChange={setAdding}
            onCreated={(details) => {
              setAdding(false);
              setShareable({ ...details, isNew: true });
            }}
          />
          <PersonDialog
            key={editing?.id ?? "edit"}
            person={editing ?? undefined}
            open={Boolean(editing)}
            onOpenChange={(open) => !open && setEditing(null)}
          />
          <PasswordDialog
            key={resetting?.id ?? "reset"}
            person={resetting}
            onOpenChange={(open) => !open && setResetting(null)}
            onDone={(password) => {
              if (resetting) {
                setShareable({
                  name: resetting.displayName,
                  username: resetting.email,
                  password,
                  isNew: false,
                });
              }
              setResetting(null);
            }}
          />
          <ConfirmDialog
            open={Boolean(removing)}
            onOpenChange={(open) => !open && setRemoving(null)}
            title={`Remove ${removing?.displayName ?? "this person"}'s access?`}
            description="They will be signed out and can't sign in again. Their name stays on everything they did, and you can restore access at any time."
            confirmLabel="Remove access"
            onConfirm={async () => {
              if (removing) await setActive.mutateAsync({ id: removing.id, active: false });
            }}
          />
          <ShareDialog details={shareable} onOpenChange={(open) => !open && setShareable(null)} />
        </>
      ) : null}
    </>
  );
}

/** Add a person, or edit someone's name, username and role. */
function PersonDialog({
  person,
  open,
  onOpenChange,
  onCreated,
}: {
  person?: Person;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (details: { name: string; username: string; password: string }) => void;
}) {
  const utils = api.useUtils();
  const editing = Boolean(person);
  const [role, setRole] = useState<Role>(person?.role ?? "MEMBER");
  const [password, setPassword] = useState(() => (person ? "" : suggestPassword()));
  const [errors, setErrors] = useState<FieldErrors>({});

  const refresh = () => Promise.all([utils.user.list.invalidate(), utils.user.directory.invalidate()]);
  const create = api.user.create.useMutation({
    onSuccess: async (created) => {
      await refresh();
      onCreated?.({ name: created.displayName, username: created.email, password });
    },
    onError: (e) => setErrors(fieldErrorsOf(e)),
  });
  const update = api.user.update.useMutation({
    onSuccess: async (updated) => {
      await refresh();
      toast.success(`Saved ${updated.displayName}`);
      onOpenChange(false);
    },
    onError: (e) => setErrors(fieldErrorsOf(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={editing ? `Edit ${person?.displayName}` : "Add a person"}
        description={
          editing
            ? undefined
            : "They sign in with the username and password you set here. You'll get the details to send them next."
        }
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setErrors({});
            const data = new FormData(e.currentTarget);
            const displayName = String(data.get("displayName"));
            const email = String(data.get("email"));
            if (person) update.mutate({ id: person.id, displayName, email, role });
            else create.mutate({ displayName, email, role, password });
          }}
        >
          <Field id="displayName" label="Full name" error={errors.displayName}>
            <Input
              id="displayName"
              name="displayName"
              defaultValue={person?.displayName}
              autoComplete="off"
              required
              autoFocus
            />
          </Field>
          <Field
            id="email"
            label="Username"
            hint="What they type to sign in. A short name like sara, or an email address."
            error={errors.email}
          >
            <Input
              id="email"
              name="email"
              defaultValue={person?.email}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </Field>
          <Field
            id="role"
            label="Role"
            hint={
              role === "ADMIN"
                ? "Can do everything, including adding people and changing workspace settings."
                : "Can use boards, clients, time and accounting. Can't manage people or workspace settings."
            }
            error={errors.role}
          >
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger id="role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="MEMBER">Member</SelectItem>
                <SelectItem value="ADMIN">Admin</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {!editing ? (
            <PasswordField value={password} onChange={setPassword} error={errors.password} />
          ) : null}
          {errors.form ? (
            <p role="alert" className="text-sm text-ink-danger">
              {errors.form}
            </p>
          ) : null}
          <DialogFooter className="mt-2">
            <Button type="button" variant="subtle" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending || update.isPending}>
              {editing ? "Save" : "Add person"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <Field id="password" label="Password" hint="At least 10 characters." error={error}>
      <div className="flex gap-2">
        <Input
          id="password"
          name="password"
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          minLength={10}
          required
        />
        <Button type="button" variant="secondary" onClick={() => onChange(suggestPassword())}>
          New suggestion
        </Button>
      </div>
    </Field>
  );
}

/** An admin sets a new password for someone who forgot theirs. */
function PasswordDialog({
  person,
  onOpenChange,
  onDone,
}: {
  person: Person | null;
  onOpenChange: (open: boolean) => void;
  onDone: (password: string) => void;
}) {
  const [password, setPassword] = useState(suggestPassword);
  const [errors, setErrors] = useState<FieldErrors>({});
  const reset = api.user.resetPassword.useMutation({
    onSuccess: () => onDone(password),
    onError: (e) => setErrors(fieldErrorsOf(e)),
  });

  return (
    <Dialog open={Boolean(person)} onOpenChange={onOpenChange}>
      <DialogContent
        title={`New password for ${person?.displayName ?? ""}`}
        description="Their old password stops working at once. You'll get the details to send them next."
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setErrors({});
            if (person) reset.mutate({ id: person.id, password });
          }}
        >
          <PasswordField value={password} onChange={setPassword} error={errors.password} />
          {errors.form ? (
            <p role="alert" className="text-sm text-ink-danger">
              {errors.form}
            </p>
          ) : null}
          <DialogFooter className="mt-2">
            <Button type="button" variant="subtle" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={reset.isPending}>
              Set password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Sign-in details to pass on, shown once after adding someone or resetting a password. */
function ShareDialog({
  details,
  onOpenChange,
}: {
  details: { name: string; username: string; password: string; isNew: boolean } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const address = typeof window === "undefined" ? "" : `${window.location.origin}/login`;
  const message = details
    ? [
        details.isNew
          ? `Hi ${details.name.split(" ")[0]}, you now have a MexCode account.`
          : `Hi ${details.name.split(" ")[0]}, your MexCode password has been reset.`,
        `Sign in at ${address}`,
        `Username: ${details.username}`,
        `Password: ${details.password}`,
        "Please choose your own password in Settings → Account after you sign in.",
      ].join("\n")
    : "";

  return (
    <Dialog open={Boolean(details)} onOpenChange={onOpenChange}>
      <DialogContent
        title={details?.isNew ? `${details.name} has been added` : "Password changed"}
        description="Send them these details. The password isn't shown again after you close this."
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-md bg-surface-raised p-4 text-md">
          <dt className="text-ink-subtle">Address</dt>
          <dd className="break-all text-ink">{address}</dd>
          <dt className="text-ink-subtle">Username</dt>
          <dd className="text-ink">{details?.username}</dd>
          <dt className="text-ink-subtle">Password</dt>
          <dd className="break-all text-ink tabular-nums">{details?.password}</dd>
        </dl>
        <DialogFooter>
          <Button variant="subtle" onClick={() => onOpenChange(false)}>
            Done
          </Button>
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(message);
                toast.success("Copied. Paste it into a message to them.");
              } catch {
                toast.error("Couldn't copy. Select the details and copy them by hand.");
              }
            }}
          >
            <Copy aria-hidden />
            Copy message
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
