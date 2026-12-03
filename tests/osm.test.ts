import "./setup-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStars } from "../src/server/providers/openstreetmap";

test("parseStars reads the OSM stars tag as a 1–5 class", () => {
  assert.equal(parseStars("4"), 4);
  assert.equal(parseStars("3S"), 3); // superior
  assert.equal(parseStars("4.5"), 4);
  assert.equal(parseStars("7"), 5); // rare 6–7 star claims cap at 5
  assert.equal(parseStars("yes"), undefined);
  assert.equal(parseStars("0"), undefined);
  assert.equal(parseStars(undefined), undefined);
});
