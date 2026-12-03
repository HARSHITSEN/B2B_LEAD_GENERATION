# Trivora CRM — B2B Lead Generation & Sales Platform

Trivora CRM finds businesses that may need a website, mobile app or custom software. It checks their online presence, collects their public business contacts and manages the sales pipeline from first discovery to signed deal.

It covers seven industries: Hospitals, Hotels, Schools, Gyms, Diagnostic Labs, Inventory-based businesses and Event Planners.

> **Data integrity rules the system is built around**
>
> - Discovery uses **official APIs only**. The system does not bypass CAPTCHAs, logins, paywalls or `robots.txt`, and does not scrape sites like Justdial, IndiaMART or LinkedIn.
> - Nothing is invented: no business details, phone numbers, emails, websites or decision-makers. Every record keeps its **source URL and discovery time**.
> - A business is marked **No Website** only when its listing has no website **and** a web search found no candidate. Otherwise the status is **Unknown**.
> - Contacts are collected only from a business's **confirmed official website** (or Hunter.io's published-source data), and each keeps the page it came from.
> - A provider is shown as **Connected** only when valid credentials are configured. The dashboard is computed from the database, and no demo data is seeded.
> - Messages are **never sent automatically**. AI drafts are suggestions to review. Do-Not-Contact blocks outreach, follow-ups, meetings and AI drafts.

---

## Contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Quick start (local)](#quick-start-local)
4. [Configuration & API keys](#configuration--api-keys)
5. [Running in production](#running-in-production)
6. [Backups](#backups)
7. [Security](#security)
8. [Testing & quality checks](#testing--quality-checks)
9. [Project structure](#project-structure)
10. [Known limitations](#known-limitations)

---

## Features

| Area | What you get |
| --- | --- |
| **Dashboard** | 14 KPIs: total, new today and this week, no website, poor website, verified, contacted, interested, follow-ups due, meetings, proposals, converted, lost, pipeline value. Charts show leads over time, by industry and by city, website distribution, the conversion funnel, follow-up performance and the sales pipeline. Every chart has a table view and every bar links to the matching leads. |
| **Discover Leads** | Background jobs across several industries × cities × business types, with filters for rating, reviews, website, phone, size and priority. Live progress, pause / resume / cancel / retry, a lead cap per job and per-result outcomes (new, updated, duplicate, filtered, failed). |
| **Website analysis** | Fetches pages while respecting `robots.txt`. Classifies each site as *No Website / Unavailable / Needs Improvement / Good / Unknown* and grades it 0–100 (SSL, mobile viewport, speed, outdated tech, copyright year, SEO basics). It also detects online booking, mobile-app links and social links, plus an optional PageSpeed score. Candidate websites found by search must be confirmed by a person. |
| **Contact discovery** | Reads mailto/tel links, schema.org JSON-LD and name + designation pairs from the confirmed official website's home, contact, about and team pages. Optional Hunter.io emails. Every contact shows its source, confidence and verification state. |
| **Opportunity score** | Configurable 0–100 score with an explanation on every lead, and High / Medium / Low priority. Unknown signals never earn points. |
| **CRM** | 13 colour-coded statuses with inline changes. Row actions and bulk actions (assign, status, analyse, export, delete). Saved filters, global search (name, phone, email, contact, website, lead ID) and soft delete. |
| **Lead page** | Overview (score breakdown, milestone timeline, AI panel), business info and sources, website analysis, contacts, follow-ups & meetings, notes & activity, opportunities & proposals. |
| **Follow-ups** | Today / overdue / upcoming / completed views. Logging an outcome never overwrites history: the next follow-up is a new linked record. Reminders become in-app notifications. |
| **Import / Export** | CSV / Excel import with automatic column mapping, a preview, phone / email validation, duplicate detection (in the file and in the CRM), skip or fill-only update, and source attribution. Export to CSV / XLSX by selection or by filters. |
| **Team & admin** | Four roles (Super Admin, Admin, Sales Manager, Sales Executive), employees, performance reports, an activity feed, an audit log, provider status and logs, and scoring, search and company settings. |
| **AI (optional)** | Claude produces lead analyses that separate *verified facts* from *suggestions*, email / WhatsApp / LinkedIn drafts and follow-up summaries. Only CRM fields are sent to the model. |

## Architecture

- **Next.js 16** (App Router, React 19, TypeScript, Tailwind CSS v4). Server components render pages, and REST route handlers under `src/app/api` serve the client.
- **PostgreSQL** via **Prisma 7** with the `pg` driver adapter. The schema is normalized: businesses, sources, contacts, websites, analyses, leads, follow-ups, meetings, opportunities, proposals, jobs, audit logs and so on. Migrations are in `prisma/migrations`.
- **Background jobs** run on **BullMQ / Redis** when `REDIS_URL` is set. Otherwise they use a PostgreSQL-backed queue (`FOR UPDATE SKIP LOCKED`, retries with backoff, stale-lock recovery). The worker runs either inside the web process (`RUN_WORKER_IN_PROCESS=true`) or as its own process (`npm run worker`).
- **Provider layer** (`src/server/providers`): discovery (Google Places, or free OpenStreetMap when no Google key is set), web search (Google Programmable Search or Brave), website analysis (built in, plus PageSpeed), contacts (built in, plus Hunter) and AI (Claude). Each provider declares its env vars, reports its status and logs requests and errors. Adding a source means adding one module and registering it.
- **Auth**: email + password (bcrypt). The session is a signed JWT in an httpOnly cookie, and the user and role are re-read from the database on every request. Permissions are checked in every route handler and page.

```
 Browser ──► Next.js pages & /api routes ──► services (leads, discovery, enrichment, analytics…)
                                     │                  │
                                     ▼                  ▼
                               PostgreSQL ◄──── background worker ──► Google Places / Search / PageSpeed / Hunter / Claude
                                                      ▲                 (official APIs only)
                                         queue (Postgres or Redis)
```

## Quick start (local)

Requirements: **Node.js 20.19+**, and either PostgreSQL 14+ or nothing at all (an embedded Postgres is included for development).

```bash
npm install
cp .env.example .env
# Set AUTH_SECRET (≥ 32 chars):
node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"
```

**Database** — choose one:

- **No Postgres installed:** run `npm run db:local` in a separate terminal and keep it running. It downloads and starts PostgreSQL 17 on port 54329, with data in `./.local-db`. The default `DATABASE_URL` in `.env.example` already points to it.
- **Your own Postgres:** create a database and set `DATABASE_URL`.

Then:

```bash
npm run db:deploy      # apply migrations
npm run db:seed        # roles, provider registry and the first Super Admin
npm run dev            # http://localhost:3000
```

The seed prints the admin email and password. If `SEED_ADMIN_PASSWORD` is empty it generates a random one, so change it after you first sign in. The seed creates **no sample leads**. To get leads in, add API keys and run a discovery job, import a CSV / Excel file, or add leads manually.

## Configuration & API keys

All secrets live in **server environment variables** (`.env` locally, or your host's secret manager). They are never sent to the browser or stored in the database. **Settings → API Configuration** shows which variables are set (values are hidden), and **Settings → Data Sources** shows live provider status, an enable / disable switch, a connection test and recent logs.

| Variable | Needed for | How to get it |
| --- | --- | --- |
| `GOOGLE_PLACES_API_KEY` | Lead discovery with ratings and reviews (optional — without it, discovery uses free OpenStreetMap data) | Google Cloud Console → enable **Places API (New)** → create an API key → restrict it to that API. Billing must be enabled; the Text Search field mask used here is the Pro SKU. |
| `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_ID` | Looking up a missing official website | Enable **Custom Search JSON API** and create a Programmable Search Engine that searches the entire web. |
| `BRAVE_SEARCH_API_KEY` | Alternative to Google CSE | api-dashboard.search.brave.com |
| `PAGESPEED_API_KEY` | Mobile performance score in website analysis | Google Cloud Console → enable **PageSpeed Insights API**. |
| `HUNTER_API_KEY` | Published professional emails for a confirmed company domain | hunter.io → API |
| `ANTHROPIC_API_KEY` | AI analysis and drafts (optional) | console.anthropic.com. The default model is `claude-opus-5-5`; override it with `ANTHROPIC_MODEL`. |
| `CRAWLER_USER_AGENT` | Identifies the website analyser | Set it to something that names you and links to a contact page. |
| `REDIS_URL` | Optional BullMQ queue | Any Redis 6.2+ |

**Not integrated, by design:** Justdial, IndiaMART and LinkedIn offer no public API for this use, and scraping them would breach their terms. They appear on the Data Sources page as *No compliant API*. Use CSV import for lists you are entitled to use. The Bing Web Search API was retired by Microsoft in August 2025, so Google CSE or Brave is used instead.

## Running in production

The app needs a **long-running Node process** for the web server and a worker for background jobs. Any VM, container platform (Docker, Railway, Render, Fly.io, ECS…) or PaaS with a managed PostgreSQL works.

```bash
npm ci
npm run build          # prisma generate + next build
npm run db:deploy      # run on every release, before starting the new version
npm run db:seed        # first deploy only
npm start              # web (PORT, default 3000)
npm run worker         # separate process when RUN_WORKER_IN_PROCESS=false
```

Recommendations:

- With **one web instance**, `RUN_WORKER_IN_PROCESS=true` is enough. With **several web instances**, set it to `false` and run one or more `npm run worker` processes; Redis is recommended at that scale.
- Put the app behind HTTPS. The session cookie is `Secure` in production, and security headers (X-Frame-Options DENY, nosniff, referrer policy, permissions policy) are set in `next.config.ts`.
- Set `APP_URL` to the public URL.
- Serverless-only hosting (for example Vercel without a separate worker) can serve the UI, but discovery and enrichment jobs need the worker running somewhere.

## Backups

- **Managed Postgres** (RDS, Cloud SQL, Neon, Supabase…): enable automated daily backups with point-in-time recovery and keep at least 14 days.
- **Self-hosted**: run a nightly logical backup and copy it off the server, for example:
  ```bash
  pg_dump "$DATABASE_URL" -Fc -f "trivora-$(date +%F).dump"
  # restore: pg_restore -d "$DATABASE_URL" --clean trivora-YYYY-MM-DD.dump
  ```
  Keep 7 daily and 4 weekly copies, and test a restore every quarter.
- Leads are **soft-deleted** (and can be restored by admins), employees are deactivated rather than deleted, follow-ups are never overwritten, and every change is in the audit log.

## Security

- Role-based permissions are enforced on every API route and page, not just hidden in the UI. Only a Super Admin can create or modify Super Admins, and the last active Super Admin cannot be demoted or deactivated.
- Passwords are hashed with bcrypt. Login is rate-limited (10 attempts per 15 minutes per IP), as are API calls per user.
- An audit log records logins, creates, updates, deletes, status changes, imports, exports, settings and provider changes, with the user and IP.
- Inputs are validated with Zod on the server. Queries are parameterised by Prisma. CSV / Excel exports are protected against formula injection.
- The website analyser identifies itself, honours `robots.txt`, treats 401 / 403 / 429 as "do not access", rate-limits requests per host and caps response sizes.
- Do-Not-Contact / opt-out is a first-class status. It cancels pending follow-ups and blocks new outreach.
- `.env` is git-ignored; only `.env.example` (with no secrets) is committed.

## Testing & quality checks

```bash
npm test            # unit + integration tests (node:test via tsx)
npm run typecheck   # TypeScript
npm run lint        # ESLint (Next.js + React Compiler rules)
npm run build       # production build
```

The tests cover phone / email / URL normalisation and duplicate identity keys, the scoring rules (unknown signals never score, tiers don't stack, the 100 cap, thresholds), `robots.txt` parsing, website classification against a local HTTP server (good, outdated, missing, robots-blocked and 403 pages), contact extraction (only published details, each with its source URL, and no invented people) and the import parser and column mapping.

## Project structure

```
prisma/                 schema.prisma, migrations, seed.ts
scripts/local-db.ts     embedded PostgreSQL for development
src/app/(app)/          authenticated pages (dashboard, leads, discover, CRM, management, settings)
src/app/api/            REST route handlers
src/components/         UI primitives, app shell, charts, CRM components
src/lib/                shared constants, validation, scoring, normalisation, permissions
src/server/             db, auth, env, audit, services, providers, jobs, AI
src/worker.ts           standalone background worker
tests/                  automated tests
```

## Known limitations

- **Without a Google Places API key, discovery uses OpenStreetMap** (free, no key). OSM has no ratings or reviews, so those filters are off, and phone numbers and websites appear only where mappers added them. The public Overpass server is slow (often 30–60 s per search) and is meant for fair use; data © OpenStreetMap contributors (ODbL).
- **Business size** is estimated from review volume and labelled as an estimate.
- **Google Places does not return emails**, so emails come only from confirmed official websites or Hunter.io.
- Website quality grading is heuristic: it flags concrete, listed issues but is not a substitute for a human review. Manual verification overrides it and is never overwritten by background checks.
- The built-in rate limiter is per-process. With several web instances, also rate-limit at your load balancer.
