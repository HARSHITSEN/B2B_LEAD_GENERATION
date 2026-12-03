"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bell, LogOut, Menu, Moon, Search, Sun, User as UserIcon, X } from "lucide-react";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { ROLE_LABELS, type RoleKey } from "@/lib/constants";
import { timeAgo, cn } from "@/lib/utils";

interface Notification {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** Re-render when the <html> "dark" class changes (theme toggle or another tab's script). */
function subscribeTheme(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => obs.disconnect();
}

export function Topbar({ user, onMenu }: { user: { name: string; email: string; role: RoleKey }; onMenu: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const dark = useSyncExternalStore(subscribeTheme, () => document.documentElement.classList.contains("dark"), () => false);
  const [notes, setNotes] = useState<Notification[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadNotes = () => api<{ items: Notification[] }>("/api/notifications").then((r) => setNotes(r.items)).catch(() => {});
  useEffect(() => {
    loadNotes();
    const t = setInterval(loadNotes, 60_000);
    return () => clearInterval(t);
  }, []);

  const unread = notes.filter((n) => !n.readAt).length;

  const toggleTheme = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur lg:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Open navigation">
        <Menu />
      </Button>
      <form
        className="relative w-full max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) router.push(`/leads?q=${encodeURIComponent(q.trim())}`);
        }}
        role="search"
      >
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-3" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search businesses, phones, emails, contacts, cities…"
          className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-14 text-[13px] placeholder:text-fg-3 focus:border-accent focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
          aria-label="Global search"
        />
        {q ? (
          <button type="button" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-3 hover:text-fg" aria-label="Clear search">
            <X className="size-3.5" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border px-1 text-[10px] text-fg-3">Ctrl K</kbd>
        )}
      </form>
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle dark mode">
          {dark ? <Sun /> : <Moon />}
        </Button>
        <Dropdown onOpenChange={(o) => o && loadNotes()}>
          <DropdownTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`} className="relative">
              <Bell />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-danger ring-2 ring-bg" />}
            </Button>
          </DropdownTrigger>
          <DropdownContent className="w-80 p-0">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <span className="text-[13px] font-semibold">Reminders</span>
              {unread > 0 && (
                <button
                  className="text-xs text-accent hover:underline"
                  onClick={async () => {
                    await api("/api/notifications", { method: "PATCH", body: { all: true } });
                    loadNotes();
                  }}
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto p-1">
              {notes.length === 0 && <p className="px-3 py-8 text-center text-xs text-fg-3">You&apos;re all caught up.</p>}
              {notes.map((n) => (
                <DropdownItem
                  key={n.id}
                  className="items-start"
                  onSelect={async () => {
                    if (!n.readAt) await api("/api/notifications", { method: "PATCH", body: { ids: [n.id] } }).catch(() => {});
                    if (n.link) router.push(n.link);
                    loadNotes();
                  }}
                >
                  <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-accent")} />
                  <span className="min-w-0">
                    <span className="block text-[13px] leading-snug">{n.title}</span>
                    <span className="block text-xs text-fg-3">
                      {n.body ? `${n.body} · ` : ""}
                      {timeAgo(n.createdAt)}
                    </span>
                  </span>
                </DropdownItem>
              ))}
            </div>
          </DropdownContent>
        </Dropdown>
        <Dropdown>
          <DropdownTrigger asChild>
            <button className="ml-1 flex size-8 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent" aria-label="Account menu">
              {user.name
                .split(" ")
                .map((p) => p[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </button>
          </DropdownTrigger>
          <DropdownContent className="w-56">
            <div className="px-2 py-1.5">
              <p className="truncate text-[13px] font-medium">{user.name}</p>
              <p className="truncate text-xs text-fg-3">{user.email}</p>
            </div>
            <DropdownLabel>{ROLE_LABELS[user.role]}</DropdownLabel>
            <DropdownSeparator />
            <DropdownItem asChild>
              <Link href="/follow-ups?assigned=me">
                <UserIcon /> My follow-ups
              </Link>
            </DropdownItem>
            <DropdownItem onSelect={logout}>
              <LogOut /> Sign out
            </DropdownItem>
          </DropdownContent>
        </Dropdown>
      </div>
    </header>
  );
}
