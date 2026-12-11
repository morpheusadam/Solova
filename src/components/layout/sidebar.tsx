"use client";

import {
  Building2,
  Calculator,
  Clock,
  Contact as ContactIcon,
  FolderKanban,
  History,
  LayoutDashboard,
  Palette,
  Settings,
  SquareKanban,
  StickyNote,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "~/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon };

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/boards", label: "Boards", icon: SquareKanban },
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/notes", label: "Notes", icon: StickyNote },
    ],
  },
  {
    label: "Clients",
    items: [
      { href: "/companies", label: "Companies", icon: Building2 },
      { href: "/contacts", label: "Contacts", icon: ContactIcon },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/time", label: "Time", icon: Clock },
      { href: "/accounting", label: "Accounting", icon: Calculator },
      { href: "/accounting/designer", label: "Document designer", icon: Palette },
    ],
  },
  {
    label: "You",
    items: [{ href: "/earnings", label: "My earnings", icon: Wallet }],
  },
  {
    label: "Team",
    items: [
      { href: "/team", label: "People", icon: Users },
      { href: "/activity", label: "Activity", icon: History },
    ],
  },
];

const ALL_HREFS = GROUPS.flatMap((g) => g.items.map((i) => i.href));

const SETTINGS: NavItem = { href: "/settings", label: "Settings", icon: Settings };

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const { href, label, icon: Icon } = item;
  const matches = (h: string) => pathname === h || pathname.startsWith(`${h}/`);
  // The most specific item wins (Accounting vs. Accounting → Designer).
  const active = matches(href) && !ALL_HREFS.some((h) => h.length > href.length && h.startsWith(href) && matches(h));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 items-center gap-2.5 rounded-sm px-2.5 text-md text-ink-secondary transition-[background-color,color] duration-[var(--duration-fast)]",
        "hover:bg-surface-hover hover:text-ink",
        active && "bg-nav-active font-medium text-ink",
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
      {label}
    </Link>
  );
}

/** The workspace name, set as type. MexCode has no logo mark by choice. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("text-lg font-semibold tracking-[-0.02em] text-ink", className)}>
      MexCode
    </span>
  );
}

/** `showEarnings`: the signed-in user is a partner who shares in payments. */
export function Sidebar({ showEarnings = false }: { showEarnings?: boolean }) {
  const pathname = usePathname();
  const groups = GROUPS.filter((g) => g.label !== "You" || showEarnings);

  return (
    <nav
      aria-label="Primary"
      className="glass-sidebar fixed inset-y-0 start-0 z-[300] hidden w-60 flex-col border-y-0 border-s-0 md:flex"
    >
      <Link href="/dashboard" className="flex h-14 shrink-0 items-center px-5">
        <Wordmark />
      </Link>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pt-3 pb-3">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="mb-1 px-2.5 text-sm text-ink-subtle">{group.label}</p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.href}>
                  <NavLink item={item} pathname={pathname} />
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="mt-auto">
          <NavLink item={SETTINGS} pathname={pathname} />
        </div>
      </div>
    </nav>
  );
}
