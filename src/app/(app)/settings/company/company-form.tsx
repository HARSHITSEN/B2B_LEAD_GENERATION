"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { api } from "@/lib/api-client";

interface Company {
  companyName: string;
  tagline: string;
  website: string;
  email: string;
  phone: string;
  address: string;
  currency: string;
  timezone: string;
  outreachSignature: string;
}

export function CompanyForm({ initial, canWrite }: { initial: Company; canWrite: boolean }) {
  const router = useRouter();
  const [c, setC] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const field = (k: keyof Company) => ({ value: c[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setC({ ...c, [k]: e.target.value }) });
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/settings/company", { method: "PUT", body: c });
      toast.success("Company settings saved");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="max-w-3xl">
      <CardBody>
        <fieldset disabled={!canWrite} className="grid gap-3 sm:grid-cols-2">
          <Field label="Company name">
            <Input {...field("companyName")} />
          </Field>
          <Field label="Website">
            <Input {...field("website")} placeholder="https://" />
          </Field>
          <Field label="Tagline" className="sm:col-span-2">
            <Input {...field("tagline")} />
          </Field>
          <Field label="Sales email">
            <Input type="email" {...field("email")} />
          </Field>
          <Field label="Sales phone">
            <Input {...field("phone")} />
          </Field>
          <Field label="Address" className="sm:col-span-2">
            <Textarea rows={2} {...field("address")} />
          </Field>
          <Field label="Currency">
            <Select value={c.currency} onChange={(e) => setC({ ...c, currency: e.target.value })}>
              <option value="INR">Indian Rupee (₹)</option>
            </Select>
          </Field>
          <Field label="Timezone">
            <Select value={c.timezone} onChange={(e) => setC({ ...c, timezone: e.target.value })}>
              <option value="Asia/Kolkata">India (Asia/Kolkata)</option>
            </Select>
          </Field>
          <Field label="Outreach signature" hint="Appended to AI-drafted messages for your review" className="sm:col-span-2">
            <Textarea rows={4} {...field("outreachSignature")} placeholder={"Regards,\nName\nTrivora Technologies"} />
          </Field>
        </fieldset>
        {canWrite && (
          <div className="mt-4 flex justify-end">
            <Button variant="primary" loading={busy} onClick={save}>
              Save
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
