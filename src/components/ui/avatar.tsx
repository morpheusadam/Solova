import Image from "next/image";

import { cn } from "~/lib/utils";

/** Letter-fallback avatar (company logos, the freelancer). */
export function Avatar({
  name,
  src,
  size = 32,
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return src ? (
    <Image
      src={src}
      alt={name}
      width={size}
      height={size}
      className={cn("rounded-full object-cover", className)}
    />
  ) : (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-brand-500 font-semibold text-ink-onbrand",
        className,
      )}
    >
      {initials}
    </span>
  );
}

/** Overlapping initials for the people on a card; extra people collapse to "+N". */
export function AvatarStack({
  people,
  size = 24,
  max = 3,
  ring = "ring-surface-solid",
  className,
}: {
  people: { id: string; displayName: string }[];
  size?: number;
  max?: number;
  /** Ring colour = the surface behind, so overlapping circles stay separate. */
  ring?: string;
  className?: string;
}) {
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  const names = people.map((p) => p.displayName).join(", ");
  return (
    <span
      role="img"
      aria-label={`Assigned to ${names}`}
      title={names}
      className={cn("inline-flex items-center", className)}
    >
      {shown.map((person, i) => (
        <Avatar
          key={person.id}
          name={person.displayName}
          size={size}
          className={cn("ring-2", ring, i > 0 && "-ms-1.5")}
        />
      ))}
      {extra > 0 ? (
        <span
          aria-hidden
          style={{ width: size, height: size, fontSize: size * 0.4 }}
          className={cn(
            "-ms-1.5 inline-flex items-center justify-center rounded-full bg-surface-hover font-semibold text-ink-secondary ring-2",
            ring,
          )}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}
