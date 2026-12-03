import "./setup-env";
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseImportFile, suggestMapping } from "../src/server/services/import";

test("column headers are mapped automatically", () => {
  const m = suggestMapping(["Company Name", "Mobile", "E-mail", "City", "Pin Code", "Website URL", "Contact Person", "Designation", "Industry"]);
  assert.equal(m.name, "Company Name");
  assert.equal(m.phone, "Mobile");
  assert.equal(m.email, "E-mail");
  assert.equal(m.city, "City");
  assert.equal(m.pincode, "Pin Code");
  assert.equal(m.websiteUrl, "Website URL");
  assert.equal(m.contactName, "Contact Person");
  assert.equal(m.contactDesignation, "Designation");
  assert.equal(m.industry, "Industry");
});

test("CSV files are parsed with BOM, quotes and blank lines", async () => {
  const csv = '\uFEFFName,City,Phone\n"Sunrise Hospital, Main",Bengaluru,+91 98450 12345\n\nRoyal Hotel,Mysuru,\n';
  const file = new File([csv], "leads.csv", { type: "text/csv" });
  const parsed = await parseImportFile(file);
  assert.deepEqual(parsed.headers, ["Name", "City", "Phone"]);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].Name, "Sunrise Hospital, Main");
  assert.equal(parsed.rows[1].Phone, "");
});

test("unsupported files are rejected", async () => {
  await assert.rejects(parseImportFile(new File(["x"], "leads.pdf")), /csv or \.xlsx/i);
});
