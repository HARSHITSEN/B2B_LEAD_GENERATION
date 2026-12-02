"use client";
import * as React from "react";
import { DropdownMenu as M } from "radix-ui";
import { cn } from "@/lib/utils";

export const Dropdown = M.Root;
export const DropdownTrigger = M.Trigger;
export const DropdownSub = M.Sub;

export function DropdownContent({ className, align = "end", children, ...props }: React.ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={4}
        className={cn("z-50 min-w-44 rounded-lg border border-border bg-surface p-1 shadow-pop data-[state=open]:animate-in", className)}
        {...props}
      >
        {children}
      </M.Content>
    </M.Portal>
  );
}

export function DropdownItem({ className, destructive, ...props }: React.ComponentProps<typeof M.Item> & { destructive?: boolean }) {
  return (
    <M.Item
      className={cn(
        "flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[13px] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-hover [&_svg]:size-3.5 [&_svg]:text-fg-3",
        destructive && "text-danger [&_svg]:text-danger",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownSubTrigger({ className, ...props }: React.ComponentProps<typeof M.SubTrigger>) {
  return (
    <M.SubTrigger
      className={cn("flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-surface-hover data-[state=open]:bg-surface-hover [&_svg]:size-3.5 [&_svg]:text-fg-3", className)}
      {...props}
    />
  );
}

export function DropdownSubContent({ className, ...props }: React.ComponentProps<typeof M.SubContent>) {
  return (
    <M.Portal>
      <M.SubContent sideOffset={6} className={cn("z-50 max-h-80 min-w-44 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-pop", className)} {...props} />
    </M.Portal>
  );
}

export const DropdownSeparator = () => <M.Separator className="my-1 h-px bg-border" />;
export const DropdownLabel = ({ children }: { children: React.ReactNode }) => (
  <M.Label className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-fg-3">{children}</M.Label>
);
