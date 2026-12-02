"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import type { RoleKey } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function AppShell({
  user,
  counts,
  companyName,
  children,
}: {
  user: { name: string; email: string; role: RoleKey };
  counts: { followUpsDue: number; interested: number };
  companyName: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  const brand = (
    <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
      <div className="flex size-7 items-center justify-center rounded-lg bg-fg text-[13px] font-bold text-bg">T</div>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[13px] font-semibold">{companyName}</p>
        <p className="text-[11px] text-fg-3">Lead Generation CRM</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border bg-bg lg:flex">
        {brand}
        <Sidebar role={user.role} counts={counts} />
      </aside>
      {/* Mobile drawer */}
      <div className={cn("fixed inset-0 z-50 lg:hidden", open ? "pointer-events-auto" : "pointer-events-none")}>
        <div className={cn("absolute inset-0 bg-black/30 transition-opacity", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <aside className={cn("absolute inset-y-0 left-0 flex w-64 flex-col border-r border-border bg-bg transition-transform", open ? "translate-x-0" : "-translate-x-full")}>
          {brand}
          <Sidebar role={user.role} counts={counts} onNavigate={() => setOpen(false)} />
        </aside>
      </div>
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <Topbar user={user} onMenu={() => setOpen(true)} />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
