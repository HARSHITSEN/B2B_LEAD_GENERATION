// Dry run: parse, auto-map, validate and detect duplicates without writing anything.
import { route, json } from "@/server/http";
import { analyzeImport, IMPORT_FIELDS } from "@/server/services/import";
import { readImportRequest } from "../options";

export const maxDuration = 120;

export const POST = route({ permission: "leads.import", limit: 60 }, async ({ req }) => {
  const { file, parsed, opts } = await readImportRequest(req);
  const { results, summary } = await analyzeImport(parsed, opts, file.name);
  return json({
    fileName: file.name,
    headers: parsed.headers,
    mapping: opts.mapping,
    fields: IMPORT_FIELDS.map(({ key, label, ...f }) => ({ key, label, required: "required" in f ? f.required : false })),
    sample: parsed.rows.slice(0, 5),
    summary,
    rows: results.slice(0, 200).map(({ input: _i, dupBusinessId: _d, ...r }) => r),
  });
});
