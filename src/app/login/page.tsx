import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const user = await getSessionUser();
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  if (user) redirect(safeNext);
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex size-10 items-center justify-center rounded-xl bg-fg text-base font-bold text-bg">T</div>
          <h1 className="text-lg font-semibold tracking-tight">Sign in to Trivora CRM</h1>
          <p className="mt-1 text-[13px] text-fg-3">Lead generation &amp; sales pipeline for Trivora Technologies</p>
        </div>
        <LoginForm next={safeNext} />
      </div>
    </div>
  );
}
