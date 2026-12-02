"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { NAV } from "./nav";
import { can } from "@/lib/permissions";
import type { RoleKey } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function Sidebar({ role, counts, onNavigate }: { role: RoleKey; counts: { followUpsDue: number; interested: number }; onNavigate?: () => void }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  return (
    <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-2.5 pb-6" aria-label="Main">
      {NAV.map((section) => {
        const items = section.items.filter((i) => !i.permission || can(role, i.permission));
        if (!items.length) return null;
        const isCollapsed = collapsed[section.title];
        return (
          <div key={section.title}>
            <button
              type="button"
              onClick={() => setCollapsed((c) => ({ ...c, [section.title]: !c[section.title] }))}
              className="group mb-0.5 flex w-full items-center justify-between px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-fg-3 hover:text-fg-2"
            >
              {section.title}
              <ChevronDown className={cn("size-3 opacity-0 transition group-hover:opacity-100", isCollapsed && "-rotate-90")} />
            </button>
            {!isCollapsed && (
              <ul className="space-y-px">
                {items.map((item) => {
                  const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/")) || (item.href === "/leads" && pathname.startsWith("/leads/"));
                  const count = item.countKey ? counts[item.countKey] : 0;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        className={cn(
                          "flex h-[30px] items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors",
                          active ? "bg-surface text-fg font-medium shadow-[0_0_0_1px_var(--border),var(--shadow-sm)]" : "text-fg-2 hover:bg-surface-hover hover:text-fg",
                        )}
                      >
                        <item.icon className={cn("size-4 shrink-0", active ? "text-accent" : "text-fg-3")} />
                        <span className="truncate">{item.label}</span>
                        {count > 0 && (
                          <span className={cn("ml-auto rounded px-1.5 text-[11px] font-medium tabular-nums", item.countKey === "followUpsDue" ? "bg-accent text-accent-fg" : "bg-surface-hover text-fg-2")}>
                            {count}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}
