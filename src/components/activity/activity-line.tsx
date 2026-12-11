import Link from "next/link";

import { Avatar } from "~/components/ui/avatar";
import { describeEvent } from "~/lib/activity-text";
import { formatClock, formatFull, timeAgo } from "~/lib/time";
import { type RouterOutputs } from "~/trpc/react";

export type ActivityEvent = RouterOutputs["activity"]["list"]["items"][number];

/** "Sara moved Fix login from Doing to Done", with who, what and when. */
export function ActivityLine({
  event,
  time = "relative",
}: {
  event: ActivityEvent;
  /** "relative" = "5 minutes ago"; "clock" = "14:05" (inside a day group). */
  time?: "relative" | "clock";
}) {
  const who = event.actor?.displayName ?? (event.actorId ? "Former member" : "Someone");
  const phrase = describeEvent(event);
  const subject =
    !phrase.hideSubject && event.summary ? (
      event.href ? (
        <Link
          href={event.href}
          className="font-medium text-ink underline-offset-2 hover:text-ink-link hover:underline"
        >
          {event.summary}
        </Link>
      ) : (
        <span className="font-medium text-ink">{event.summary}</span>
      )
    ) : null;

  return (
    <div className="flex items-start gap-3">
      <Avatar name={who} size={28} className="mt-0.5" />
      <p className="min-w-0 flex-1 text-md text-ink-secondary">
        <span className="font-medium text-ink">{who}</span> {phrase.lead}
        {subject ? <> {subject}</> : null}
        {phrase.tail ? <> {phrase.tail}</> : null}
      </p>
      <time
        dateTime={new Date(event.createdAt).toISOString()}
        title={formatFull(event.createdAt)}
        className="shrink-0 pt-0.5 text-sm text-ink-subtle tabular-nums"
      >
        {time === "clock" ? formatClock(event.createdAt) : timeAgo(event.createdAt)}
      </time>
    </div>
  );
}
