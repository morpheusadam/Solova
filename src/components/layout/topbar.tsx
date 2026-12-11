"use client";

import { History, LogOut, Moon, Settings, Sun, Users } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Avatar } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { signOutAction } from "~/components/layout/actions";
import { Wordmark } from "~/components/layout/sidebar";
import { TimerWidget } from "~/components/time/timer-widget";

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <span className="size-9" aria-hidden />;

  const dark = resolvedTheme === "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  );
}

export function Topbar({
  userName,
  userEmail,
  isAdmin,
}: {
  userName: string;
  userEmail: string;
  isAdmin: boolean;
}) {
  return (
    <header className="glass-sidebar sticky top-0 z-[200] flex h-14 items-center justify-between gap-3 border-x-0 border-t-0 ps-4 pe-3 md:ms-60">
      {/* mobile brand (sidebar hidden below md) */}
      <Link href="/dashboard" className="flex items-center md:hidden">
        <Wordmark className="text-md" />
      </Link>
      <div className="hidden md:block" />

      <div className="flex items-center gap-1.5">
        <TimerWidget />
        <ThemeToggle />
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Account menu"
            className="cursor-pointer rounded-full"
          >
            <Avatar name={userName} size={32} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <div className="px-2.5 py-2">
              <p className="font-medium text-ink">{userName}</p>
              <p className="text-sm text-ink-subtle">
                {userEmail} · {isAdmin ? "Admin" : "Member"}
              </p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/team">
                <Users aria-hidden className="size-4" />
                People
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/activity">
                <History aria-hidden className="size-4" />
                Activity
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings aria-hidden className="size-4" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOutAction()}>
              <LogOut aria-hidden className="size-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
