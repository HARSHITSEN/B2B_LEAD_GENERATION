import * as React from "react";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/constants";

export function Badge({ tone = "zinc", dot, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span data-tone={tone} className={cn("tone inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-[11.5px] font-medium", className)}>
      {dot && <span className="tone-dot size-1.5 rounded-full" />}
      {children}
    </span>
  );
}
