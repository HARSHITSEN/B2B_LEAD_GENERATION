"use client";
import * as React from "react";
import { Tooltip as T } from "radix-ui";

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <T.Provider delayDuration={250}>{children}</T.Provider>;
}

export function Tooltip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  if (!content) return <>{children}</>;
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-md bg-[#18181b] px-2 py-1 text-xs leading-snug text-white shadow-pop dark:bg-[#ededef] dark:text-[#18181b]">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
