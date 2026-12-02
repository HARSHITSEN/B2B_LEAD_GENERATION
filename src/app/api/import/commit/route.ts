import { route, json, clientIp } from "@/server/http";
import { commitImport } from "@/server/services/import";
import { audit } from "@/server/audit";
import { readImportRequest } from "../options";

export const maxDuration = 300;

export const POST = route({ permission: "leads.import", limit: 20 }, async ({ req, user }) => {
  const { file, parsed, opts } = await readImportRequest(req);
  const result = await commitImport(parsed, opts, file.name, user.id);
  await audit({
    userId: user.id,
    action: "leads.import",
    entityType: "import",
    entityId: file.name.slice(0, 100),
    changes: { ...result.summary, duplicateMode: opts.duplicateMode, mapping: opts.mapping },
    ip: clientIp(req),
  });
  return json(result);
});
