import { z } from "zod";
import { INDUSTRIES } from "@/lib/constants";
import { HttpError } from "@/server/http";
import { IMPORT_FIELDS, parseImportFile, suggestMapping, type ImportOptions } from "@/server/services/import";

const optionsSchema = z.object({
  mapping: z.record(z.string(), z.string()).optional(),
  defaultIndustry: z.enum(INDUSTRIES).nullable().optional(),
  defaultCity: z.string().trim().max(80).nullable().optional(),
  duplicateMode: z.enum(["skip", "update"]).default("skip"),
  sourceName: z.string().trim().max(80).optional(),
  assignedEmployeeId: z.string().max(40).nullable().optional(),
});

/** Reads the multipart body shared by preview and commit: `file` + JSON `options`. */
export async function readImportRequest(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Attach a .csv or .xlsx file");
  const raw = form?.get("options");
  const parsedOpts = optionsSchema.parse(raw ? JSON.parse(String(raw)) : {});
  const parsed = await parseImportFile(file);
  if (!parsed.headers.length) throw new HttpError(400, "The file has no header row");
  const valid = new Set<string>(IMPORT_FIELDS.map((f) => f.key));
  const mapping = parsedOpts.mapping
    ? Object.fromEntries(Object.entries(parsedOpts.mapping).filter(([k, v]) => valid.has(k) && v && parsed.headers.includes(v)))
    : suggestMapping(parsed.headers);
  const opts: ImportOptions = {
    mapping,
    defaultIndustry: parsedOpts.defaultIndustry ?? null,
    defaultCity: parsedOpts.defaultCity || null,
    duplicateMode: parsedOpts.duplicateMode,
    sourceName: parsedOpts.sourceName || `import:${file.name}`.slice(0, 80),
    assignedEmployeeId: parsedOpts.assignedEmployeeId || null,
  };
  return { file, parsed, opts };
}
