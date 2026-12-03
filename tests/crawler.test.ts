// robots.txt handling, website classification and contact extraction against a local HTTP server.
import "./setup-env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";

import { parseRobots, robotsAllows } from "../src/server/providers/fetcher";
import { analyzeWebsite } from "../src/server/providers/website-analysis";
import { extractFromPage } from "../src/server/providers/contacts";

test("robots.txt: longest match wins, Allow wins ties, wildcards work", () => {
  const rules = parseRobots(
    ["User-agent: *", "Disallow: /private/", "Allow: /private/contact", "Disallow: /*.pdf$", "", "User-agent: BadBot", "Disallow: /"].join("\n"),
    "TrivoraLeadBot",
  );
  assert.equal(robotsAllows(rules, "/"), true);
  assert.equal(robotsAllows(rules, "/private/data"), false);
  assert.equal(robotsAllows(rules, "/private/contact"), true);
  assert.equal(robotsAllows(rules, "/brochure.pdf"), false);
  assert.equal(robotsAllows(rules, "/brochure.pdf?x=1"), true);
});

test("robots.txt: a group for our user agent overrides *", () => {
  const rules = parseRobots(["User-agent: *", "Disallow: /", "", "User-agent: TrivoraLeadBot", "Allow: /"].join("\n"), "TrivoraLeadBot");
  assert.equal(robotsAllows(rules, "/about"), true);
});

test("contact extraction keeps only published details, each with its source URL", () => {
  const html = `<html><body>
    <a href="mailto:info@sunrise.in">Email us</a>
    <a href="tel:+918022223333">Call</a>
    <script type="application/ld+json">${JSON.stringify({
      "@type": "Hospital",
      telephone: "+91 80 4444 5555",
      employee: [{ "@type": "Person", name: "Dr. Anita Rao", jobTitle: "Medical Director" }],
    })}</script>
  </body></html>`;
  const found = extractFromPage(html, "https://sunrise.in/contact", "sunrise.in");
  assert.ok(found.length >= 3);
  for (const c of found) assert.equal(c.sourceUrl, "https://sunrise.in/contact");
  assert.ok(found.some((c) => c.email === "info@sunrise.in"));
  assert.ok(found.some((c) => c.phone === "918022223333"));
  const dm = found.find((c) => c.name === "Dr. Anita Rao");
  assert.ok(dm, "decision-maker from JSON-LD");
  assert.equal(dm!.role, "DECISION_MAKER");
  assert.equal(dm!.designation, "Medical Director");
});

test("contact extraction does not invent people from generic text", () => {
  const html = `<html><body><h2>Our Management Team</h2><p>Welcome to Sunrise Hospital</p></body></html>`;
  const found = extractFromPage(html, "https://sunrise.in/about", "sunrise.in");
  assert.equal(found.filter((c) => c.name).length, 0);
});

// ── Website classification against a local server ──
let server: http.Server;
let origin = "";
const year = new Date().getFullYear();
const GOOD = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sunrise Hospital</title>
<meta name="description" content="Multispeciality hospital"></head><body><h1>Sunrise</h1><p>We offer round-the-clock care with experienced specialists, modern diagnostics, comfortable rooms and friendly staff for every patient and family member.</p><a href="/book-appointment">Book appointment</a>
<footer>© ${year} Sunrise</footer></body></html>`;
const OUTDATED = `<html><head><title>Old Hotel</title></head><body><table><tr><td><font size="2"><marquee>Welcome</marquee></font><p>We offer round-the-clock care with experienced specialists, modern diagnostics, comfortable rooms and friendly staff for every guest and family member.</p></td></tr></table>
<center>Copyright 2011</center><script src="/js/jquery-1.4.2.min.js"></script></body></html>`;

before(async () => {
  server = http.createServer((req, res) => {
    const host = req.headers.host ?? "";
    if (req.url === "/robots.txt") {
      if (host.startsWith("127.0.0.1")) {
        res.writeHead(200, { "Content-Type": "text/plain" });
        return res.end("User-agent: *\nDisallow: /blocked\n");
      }
      res.writeHead(404);
      return res.end();
    }
    if (req.url === "/good") return res.writeHead(200, { "Content-Type": "text/html" }).end(GOOD);
    if (req.url === "/old") return res.writeHead(200, { "Content-Type": "text/html" }).end(OUTDATED);
    if (req.url === "/blocked") return res.writeHead(200, { "Content-Type": "text/html" }).end(GOOD);
    if (req.url === "/forbidden") return res.writeHead(403).end("Forbidden");
    res.writeHead(404).end("Not found");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test("a modern, reachable site is graded better than an outdated one", { timeout: 60_000 }, async () => {
  const good = await analyzeWebsite(`${origin}/good`, "HOSPITAL");
  const old = await analyzeWebsite(`${origin}/old`, "HOTEL");
  assert.equal(good.exists, "YES");
  assert.equal(old.exists, "YES");
  assert.equal(old.status, "NEEDS_IMPROVEMENT");
  assert.ok((good.qualityScore ?? 0) > (old.qualityScore ?? 0), `good ${good.qualityScore} vs old ${old.qualityScore}`);
  assert.equal(good.mobileResponsive, "YES");
  assert.equal(old.mobileResponsive, "NO");
  assert.equal(good.hasOnlineBooking, "YES");
  assert.ok(old.issues.length > 0);
});

test("a missing page is Website Unavailable, never No Website", { timeout: 60_000 }, async () => {
  const r = await analyzeWebsite(`${origin}/missing`, "SCHOOL");
  assert.equal(r.status, "WEBSITE_UNAVAILABLE");
});

test("robots-disallowed and access-restricted pages are Unknown (not fetched / not judged)", { timeout: 60_000 }, async () => {
  const blocked = await analyzeWebsite(`${origin}/blocked`, "GYM");
  assert.equal(blocked.status, "UNKNOWN");
  const forbidden = await analyzeWebsite(`${origin}/forbidden`, "GYM");
  assert.equal(forbidden.status, "UNKNOWN");
});
