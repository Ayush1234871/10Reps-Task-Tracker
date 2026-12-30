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

Open **http://localhost:5173**, choose **Create an account**, and enter your own email, password, name, role, and work hours. Click the local development confirmation link to verify the account, then log in. Local verification does not send email. To test admin registration, choose Admin and use the development-only key `local-admin-setup`.

`npm run dev` initializes the local database automatically. First startup may take a minute. Press Ctrl+C to stop; use the same command to reopen. For another port:

```sh
npm run dev -- --port 5174
```

## Features

- Assigned and unassigned tasks, statuses, priorities, dates, deletion, and undo.
- Deliverable uploads (up to 20 MB each) and links saved against tasks.
- Persistent clock-in/clock-out sessions and daily totals in IST, with exact clock times including seconds.
- Separate morning and evening progress bars, with a combined daily total that keeps adding up. Ayush and Faisal use a seven-hour morning plus one-hour evening target.
- Compact overview summary cards on desktop and mobile.
- A 30-minute morning break timer with Start break and End break & resume controls. Breaks pause work, remain separate from daily work totals, and are saved in attendance and reports. Longer breaks stay excluded until you resume.
- Team work-hours cards, calendar filters, leave, and week offs.
- Automatic team emails for scheduled leave/week offs, date changes, and cancellations; separate settings and delivery logs.
- Pure black backgrounds, stronger charcoal cards, and bright lime accents across desktop and mobile.
- Daily reports and exports, with the existing protected report/activity reset.
- Open email/password member signup, protected admin signup, profile setup, and password reset.
- Automatic assignment emails, configurable deadline reminders, admin delivery logs, and a background scheduler.
- See [Accounts and email setup](docs/EMAIL-AND-ACCOUNTS.md) for account details, or [Free Gmail setup](docs/GMAIL-SETUP.md) to enable email delivery without buying a domain.
- Admin-only member removal with personal-data deletion, session revocation, blocked re-registration, and admin re-invitation. Shared tasks become unassigned.
- Resilient background refreshes that keep tasks visible during temporary connection failures.
- Sample task-sheet import source and automated integration tests.

New local installs start empty; verified signup creates your profile automatically. The checked-in task-sheet snapshot contains optional sample data, not a copy of the current live database. To load it locally after signing in, run this in the browser developer console on the local app:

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
| `npm start` | Preview the built Worker locally with email/password login |

Tests use an in-memory database and do not change the live workspace. Build output and installed dependencies are generated locally and excluded from Git.

## Hosting and real team sign-in

Local development runs on one computer. Adding an email locally creates a local profile; it does not grant access to the existing hosted site. For real sign-in and shared data, deploy a separate instance with its own authentication and D1/R2 resources.

The original production target is ChatGPT Sites, which provides verified identity headers and provisions D1/R2 bindings. This export omits the original site's project ID. For a new Sites deployment, register a new Site and set its returned ID in `.openai/hosting.json`, keeping `d1: "DB"` and `r2: "BUCKET"`. Apply the schema under `drizzle/`, build, and publish through Sites. Development and build commands do not publish anything.

For standalone Cloudflare hosting, configure your D1/R2 resources, HTTPS, email settings, and background scheduler as described in the account setup guide. Email/password authentication is included. The original Sites identity adapter is retained for migrating existing users, but is disabled unless TRUST_SITES_IDENTITY=true. Leave it disabled on standalone hosting; never trust client-supplied identity headers.

For a different team, update authorized admin/reset accounts in `app/access.ts` and any optional sample profiles. New members register themselves; they do not need entries in source code. Ritvik is the current production admin; Ayush and the workspace owner retain their existing report-reset permissions.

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
- **Verification email missing:** production requires an authorized email sender; see the free Gmail setup guide. Local development provides a confirmation link; use `npm run dev` to test signup without an email provider.
- **Login denied:** verify your email and choose the account type used when registering. Use Forgot password if needed.
- **Another device cannot open the app:** development binds to loopback by default. Use an HTTPS hosted deployment for a shared workspace.

Vendored tooling retains its original license notices, including `scripts/vite/sites-vite-plugin.LICENSE` and files under `vendor/`.

Ritvik and Ayush can record and reverse audited inactivity intervals. Marking inactivity closes a currently running work session and starts a shared Inactive status; work totals stay paused until the teammate explicitly resumes Morning or Evening. Historical session timestamps remain unchanged. Work totals deduct the union of recorded inactive time overlapping work, excluding breaks. The mentor can download a real .xlsx monthly report with daily attendance, raw sessions, and inactivity audit sheets. The app also includes themed dropdowns/date pickers and a transparent 10reps.ai logo. Tasks open in a list-and-reading-pane review view with complete descriptions and deliverables. The Previous list button retains the earlier table layout; see [Task design restoration](docs/TASK-DESIGN-RESTORE.md).
