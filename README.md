# 10Reps Task Tracker

A shared team workspace with a black and neon-green theme. Track tasks, deliverables, work hours, time off, and daily reports.

## Run locally

Install **Node.js 24 LTS** (includes npm). Windows, macOS, and Linux are supported. No Cloudflare account, API keys, or external database is required for local development.

```sh
git clone https://github.com/Ayush1234871/10Reps-Task-Tracker.git
cd 10Reps-Task-Tracker
npm ci
npm run dev
```

Alternatively, download and extract the GitHub ZIP, open a terminal in the extracted folder containing `package.json`, then run `npm ci` and `npm run dev`.

Open **http://localhost:5173** (or the address printed in the terminal), then click **Sign in with ChatGPT**. In local development this simulates Ritvik's admin account on your computer; it does not open a real ChatGPT or Google login or require his credentials. The initial team profiles are created on first sign-in. Local sign-in is restricted to loopback connections and excluded from production builds.

`npm run dev` initializes the local database automatically. First startup may take a minute. Press Ctrl+C to stop; use the same command to reopen. For another port:

```sh
npm run dev -- --port 5174
```

## Features

- Assigned and unassigned tasks, statuses, priorities, dates, deletion, and undo.
- Deliverable uploads (up to 20 MB each) and links saved against tasks.
- Persistent clock-in/clock-out sessions and daily totals in IST.
- Team work-hours cards, calendar filters, leave, and week offs.
- Daily reports and exports, with the existing protected report/activity reset.
- Email-only **Team > Add people > Grant access**, restricted to Ritvik under the existing permissions.
- Sample task-sheet import source and automated integration tests.

New local installs start with team profiles and an empty task board. The checked-in task-sheet snapshot contains optional sample data, not a copy of the current live database. To load it locally after signing in, run this in the browser developer console on the local app:

```js
await fetch('/api/import', { method: 'POST' }).then(r => r.json())
```

Refresh afterward. The import is idempotent. It includes the sample task descriptions and example links; linked Google Drive documents keep their own access permissions.

## Data storage

The app uses **Cloudflare D1 (SQLite)** for records and **R2** for uploaded files. Wrangler emulates both locally in `.wrangler/state/`. Closing the tab or restarting the server retains local data and running clock sessions. These records are separate from the hosted 10Reps workspace.

The repository excludes internal task briefs, real team email addresses, live attendance, reports, uploaded file bodies, runtime databases, secrets, and credentials. Example team email addresses and sample tasks are part of the source configuration.

To preserve a local development workspace, stop the server and copy `.wrangler/state/` somewhere safe. This is a local development copy, not a production backup mechanism. Removing that folder deletes local records and files; the next `npm run dev` initializes an empty database.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Initialize local SQLite and start development with local sign-in |
| `npm run db:setup` | Initialize local schema without overwriting records |
| `npm test` | Run integration, reports/calendar, and work-time tests |
| `npm run typecheck` | Check TypeScript |
| `npm run build` | Produce a Cloudflare Worker build in `dist/` |
| `npm start` | Preview the built Worker locally; does **not** simulate sign-in |

Tests use an in-memory database and do not change the live workspace. Build output and installed dependencies are generated locally and excluded from Git.

## Hosting and real team sign-in

Local development runs on one computer. Adding an email locally creates a local profile; it does not grant access to the existing hosted site. For real sign-in and shared data, deploy a separate instance with its own authentication and D1/R2 resources.

The original production target is ChatGPT Sites, which provides verified identity headers and provisions D1/R2 bindings. This export omits the original site's project ID. For a new Sites deployment, register a new Site and set its returned ID in `.openai/hosting.json`, keeping `d1: "DB"` and `r2: "BUCKET"`. Apply the schema under `drizzle/`, build, and publish through Sites. Development and build commands do not publish anything.

For other Cloudflare hosting, configure D1/R2 bindings and implement a trusted authentication layer in place of Sites sign-in. Deploying these sources alone does not provide real Google/ChatGPT authentication. Never trust identity headers supplied directly by public clients.

For a different team, update initial accounts in `app/access.ts`, initial profiles in `app/api/workspace/route.ts`, and the matching admin/reset permission rules. The development identity is in `scripts/vite/sites-vite-plugin.ts`. Ritvik is the current production admin; Ayush and the workspace owner retain their existing report-reset permissions.

## Project structure

```text
app/                  UI, authentication helpers, and API routes
db/                   D1/Drizzle schema
drizzle/              SQL schema migration
data/                 Optional sample task-sheet import
worker/               Cloudflare Worker entrypoint
scripts/              Local setup, framework tooling, and tests
public/               Static assets
.openai/hosting.json   D1/R2 binding declarations (no live site ID)
wrangler.local.json   Local database setup configuration
```

## Troubleshooting

- **Unsupported Node / node:sqlite unavailable:** install Node 24 LTS and rerun `npm ci`.
- **Port in use:** stop the other process or choose another port as shown above.
- **Missing database table:** stop the server, run `npm run db:setup`, then restart `npm run dev`.
- **Sign-in fails in npm start:** use `npm run dev` for simulated sign-in. The built Worker expects hosting-provided authentication.
- **Hosted access denied:** sign in with a ChatGPT account using the invited email. The local demo always uses its configured development identity.
- **Another device cannot open the app:** local simulated sign-in accepts only loopback connections. Use a hosted deployment for a shared workspace.

Vendored tooling retains its original license notices, including `scripts/vite/sites-vite-plugin.LICENSE` and files under `vendor/`.
