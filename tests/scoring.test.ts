import { test } from "node:test";
import assert from "node:assert/strict";
import { computeScore, DEFAULT_SCORING, type ScoringInput } from "../src/lib/scoring";

const base: ScoringInput = {
  industry: "HOSPITAL",
  name: "Sunrise Clinic",
  category: null,
  websiteStatus: "UNKNOWN",
  hasOnlineBooking: "UNKNOWN",
  hasMobileApp: "UNKNOWN",
  rating: null,
  reviewCount: null,
  hasVerifiedContact: false,
  hasDecisionMaker: false,
};

test("unknown signals never earn points", () => {
  const r = computeScore(base);
  assert.equal(r.score, 0);
  assert.equal(r.priority, "LOW");
  assert.deepEqual(r.factors, []);
});

test("no website scores the no-website and no-booking factors", () => {
  const r = computeScore({ ...base, websiteStatus: "NO_WEBSITE" });
  assert.equal(r.score, DEFAULT_SCORING.noWebsite + DEFAULT_SCORING.noOnlineBooking);
  assert.ok(r.factors.some((f) => f.key === "noWebsite"));
});

test("every factor is explained with a label and points", () => {
  const r = computeScore({ ...base, websiteStatus: "NEEDS_IMPROVEMENT", hasOnlineBooking: "NO", hasMobileApp: "NO", rating: 4.6, reviewCount: 800, hasVerifiedContact: true, hasDecisionMaker: true, name: "Sunrise Multispeciality Hospital" });
  assert.equal(r.score, r.factors.reduce((a, f) => a + f.points, 0) > 100 ? 100 : r.factors.reduce((a, f) => a + f.points, 0));
  for (const f of r.factors) {
    assert.ok(f.label.length > 5);
    assert.ok(f.points > 0);
  }
  assert.equal(r.priority, "HIGH");
});

test("review tiers do not stack", () => {
  const r = computeScore({ ...base, reviewCount: 10_000 });
  assert.equal(r.factors.filter((f) => f.key === "reviews").length, 1);
  assert.equal(r.score, DEFAULT_SCORING.reviewsTier2);
});

test("score is capped at 100 and thresholds decide priority", () => {
  const heavy = { ...DEFAULT_SCORING, noWebsite: 90, noOnlineBooking: 90 };
  const r = computeScore({ ...base, websiteStatus: "NO_WEBSITE" }, heavy);
  assert.equal(r.score, 100);
  const mid = computeScore({ ...base, websiteStatus: "NO_WEBSITE" }, { ...DEFAULT_SCORING, mediumPriorityThreshold: 30, highPriorityThreshold: 90 });
  assert.equal(mid.priority, "MEDIUM");
});
