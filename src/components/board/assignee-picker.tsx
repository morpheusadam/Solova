"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { Avatar } from "~/components/ui/avatar";
import { Input } from "~/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { toast } from "~/components/ui/toast";
import { api } from "~/trpc/react";

/** Assign team members to a card, or take them off it. */
export function AssigneePicker({
  boardId,
  cardId,
  assigneeIds,
  children,
}: {
  boardId: string;
  cardId: string;
  assigneeIds: string[];
  children: React.ReactNode;
}) {
  const utils = api.useUtils();
  const { data: people } = api.user.directory.useQuery();
  const { data: me } = api.user.me.useQuery();
  const [query, setQuery] = useState("");

  const setAssignee = api.card.setAssignee.useMutation({
    onSuccess: () =>
      Promise.all([
        utils.card.byId.invalidate(cardId),
        utils.board.byId.invalidate(boardId),
        utils.dashboard.myCards.invalidate(),
      ]),
    onError: (e) => toast.error(e.message),
  });

  const q = query.trim().toLowerCase();
  const shown = (people ?? [])
    .filter(
      (p) => !q || p.displayName.toLowerCase().includes(q) || p.email.toLowerCase().includes(q),
    )
    // You first, then everyone else alphabetically.
    .sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id));

  return (
    <Popover>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent aria-label="Assign people" className="w-72">
        <h4 className="mb-2 text-sm font-semibold text-ink-secondary">Assign people</h4>
        {(people?.length ?? 0) > 6 ? (
          <Input
            aria-label="Find a person"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a person"
            className="mb-2 h-8"
          />
        ) : null}
        <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
          {shown.map((person) => {
            const active = assigneeIds.includes(person.id);
            return (
              <li key={person.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  disabled={setAssignee.isPending}
                  onClick={() =>
                    setAssignee.mutate({ cardId, userId: person.id, assigned: !active })
                  }
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 text-start hover:bg-surface-hover disabled:cursor-wait"
                >
                  <Avatar name={person.displayName} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-md text-ink">
                      {person.displayName}
                      {person.id === me?.id ? (
                        <span className="text-ink-subtle"> (you)</span>
                      ) : null}
                    </span>
                    <span className="block truncate text-sm text-ink-subtle">{person.email}</span>
                  </span>
                  {active ? (
                    <Check aria-label="Assigned" className="size-4 shrink-0 text-icon-brand" />
                  ) : null}
                </button>
              </li>
            );
          })}
          {shown.length === 0 ? (
            <li className="px-2 py-1.5 text-md text-ink-subtle">No one matches that.</li>
          ) : null}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
