"use client";

import { History } from "lucide-react";
import { useState } from "react";

import { ActivityLine, type ActivityEvent } from "~/components/activity/activity-line";
import { PageHeader } from "~/components/shared/page-header";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { api } from "~/trpc/react";

const EVERYONE = "everyone";

function dayLabel(date: Date, now = new Date()) {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

function groupByDay(events: ActivityEvent[]) {
  const groups: { key: string; label: string; events: ActivityEvent[] }[] = [];
  for (const event of events) {
    const date = new Date(event.createdAt);
    const key = date.toDateString();
    const last = groups.at(-1);
    if (last?.key === key) last.events.push(event);
    else groups.push({ key, label: dayLabel(date), events: [event] });
  }
  return groups;
}

export function ActivityView() {
  const [person, setPerson] = useState(EVERYONE);
  const { data: people } = api.user.list.useQuery();

  const query = api.activity.list.useInfiniteQuery(
    { limit: 50, actorId: person === EVERYONE ? undefined : person },
    { getNextPageParam: (last) => last.nextCursor },
  );
  const events = query.data?.pages.flatMap((p) => p.items) ?? [];
  const groups = groupByDay(events);

  return (
    <>
      <PageHeader
        title="Activity"
        description="Every change made in MexCode: who made it, to what, and when."
        actions={
          <Select value={person} onValueChange={setPerson}>
            <SelectTrigger aria-label="Show changes by" className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={EVERYONE}>Everyone</SelectItem>
              {people?.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.displayName}
                  {p.deactivatedAt ? " (no access)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {query.isLoading ? (
        <Skeleton className="h-96" />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={History}
          title={person === EVERYONE ? "No changes yet" : "No changes by this person yet"}
          description="When anyone creates, edits, moves, assigns or deletes something, it's listed here with their name and the time."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label} className="glass-card p-4">
              <h2 className="mb-3 font-semibold text-ink">{group.label}</h2>
              <ul className="flex flex-col gap-3.5">
                {group.events.map((event) => (
                  <li key={event.id}>
                    <ActivityLine event={event} time="clock" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {query.hasNextPage ? (
            <Button
              variant="secondary"
              className="self-center"
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              Show older changes
            </Button>
          ) : null}
        </div>
      )}
    </>
  );
}
