"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api-client";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  return (
    <Card className="p-5">
      <form
        className="space-y-3.5"
        onSubmit={async (e) => {
          e.preventDefault();
          setLoading(true);
          setError(null);
          try {
            await api("/api/auth/login", { body: { email, password } });
            router.replace(next);
            router.refresh();
          } catch (err) {
            setError((err as Error).message);
            setLoading(false);
          }
        }}
      >
        <Field label="Work email" htmlFor="email">
          <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="rounded-md bg-danger-soft px-2.5 py-2 text-xs text-danger" role="alert">{error}</p>}
        <Button type="submit" variant="primary" className="w-full" size="lg" loading={loading}>
          Sign in
        </Button>
      </form>
    </Card>
  );
}
