# Accounts and automatic task emails

The current deployment uses the **free Gmail sender**. Follow [Gmail setup](GMAIL-SETUP.md). The Resend instructions below remain an optional alternative for teams that own a sending domain.

## Account creation

Anyone with the workspace link can register a normal member account using their own email. The form saves name, job role, morning start/end times (IST), daily work target, and flexible evening hours. No invitation is required for a new email. A previously removed email remains blocked until an admin adds it again. Email verification activates the profile; it then appears in the shared workspace, work-hours cards, and person filters. This intentionally makes a verified new member part of the same shared team.

Passwords are hashed with a per-account random salt using PBKDF2-SHA256 (100,000 iterations, for Workers compatibility). They are not stored in the shared `records` table or returned to the browser. Opaque session tokens are stored as hashes, expire after seven days, and use HttpOnly, SameSite cookies (Secure on HTTPS). Login/signup endpoints are throttled. Password-reset links expire after 30 minutes; verification links expire after 24 hours. Resetting a password invalidates existing sessions.

Selecting Admin does not grant permission. Existing authorized admin email addresses in `app/access.ts` must verify their email. Additional admins need the deployment's secret `ADMIN_REGISTRATION_KEY` and email verification. Choose a long random key, keep it private, and do not put it in frontend code. On the original live Site, `TRUST_SITES_IDENTITY=true` enables the verified platform identity adapter during migration. Keep that option unset on standalone deployments. Existing verified ChatGPT Sites identities can create their password without repeating email verification for that same address. Existing sign-in sessions are preserved during migration; use **Account setup** to register a password.

## Removing and re-inviting a member

An admin can choose **Team > Remove**, review the deletion, and type the member’s email to confirm. Admins cannot remove their own account. Removal deletes the member profile, linked password accounts, active sessions, verification/reset tokens, attendance, leave, daily reports (including archives), files/links they uploaded, and their delivery-log entries. Alternate sign-in addresses linked to the same member are also blocked. Shared tasks keep their status/content and become unassigned; other people’s attachments remain. Identity fields are cleared from retained task history and restore snapshots. This operation has no Undo.

A minimal SHA-256 fingerprint of each removed email and retired profile IDs remain to enforce the block and stop old imports or in-flight requests recreating deleted profiles. Removed users cannot log in, register again with those emails, or use old password-reset/verification links. The admin re-invites an email through **Add people**; the app sends an invitation when email delivery is configured. If email delivery fails, access is granted and the admin is told to share the link. Returning members create and verify a new account; old passwords and personal records are not restored. Each linked alternate email requires its own new invitation.

Uploaded-object deletion is durable: access and file metadata are removed immediately, while temporary storage errors retry through the background scheduler. This removes live app data, not copies previously downloaded, the original externally linked Drive files, or hosting-provider backup history. Shared task descriptions remain team content.

## Leave and week-off email notifications

Saving new leave or a week off automatically queues an email to every other active teammate, including admins. Notices include the person’s name, leave/week-off type, inclusive start/end dates, and workspace link. Calendar notes are excluded from emails. Date/type/person changes send an updated notice, and removing time off sends a cancellation. Note-only edits do not send another email. Historical time off is not announced after it has ended.

**Team > Reminder settings & delivery logs > Notify the team about leave and week offs** controls these notices independently of task-assignment and deadline options; the global email switch applies to all types. Admins and the configured team lead retain access to these settings and logs. Time-off notifications default to enabled for existing workspaces.

Notices use the existing signed Gmail gateway and durable email queue. They are saved atomically with the calendar change, exclude removed/revoked people, deduplicate email addresses, retry temporary delivery failures, and cancel obsolete unsent schedules. Existing leave entries are not emailed merely because this feature is deployed. No new external service or runtime secret is required.

## Local development

`npm run dev` initializes all local tables. Register with a disposable email and password. The local server returns a development-only confirmation link instead of sending email; click it and then log in. Additional local admin registration uses `local-admin-setup` as the key. These development variables are only bound by Vite in serve mode, never in the production build. Do not set `AUTH_LOCAL_PREVIEW` on a deployed site.

## Connect Resend for production

1. Create a Resend account and add a sending domain you own. Add the DNS records Resend supplies and wait for verification. A personal Gmail address cannot serve as your verified sending domain.
2. Create a sending API key in Resend.
3. Set these **server-side runtime settings** on your deployed Site/Worker:

   | Setting | Value |
   | --- | --- |
   | `RESEND_API_KEY` | Your Resend API key; mark it secret |
   | `MAIL_FROM` | A sender on your verified domain, such as `10Reps <tasks@your-domain.com>` |
   | `APP_URL` | Your deployed workspace origin, using HTTPS |
   | `REMINDER_CRON_KEY` | A long random secret shared only with the scheduler |
   | `ADMIN_REGISTRATION_KEY` | Optional secret for authorizing additional admins |

4. Apply runtime settings through the hosting provider and redeploy when required. Never commit API keys or local `.dev.vars` files.
5. Register a test account using an email you control. Verify the received message, log in, test password reset, and assign a test task. Check **Team > Email reminders** for provider acceptance or errors. Real email delivery cannot be verified until the selected sender is authorized and configured. A `sent` job means the provider accepted the request; it is not an inbox-delivery guarantee.

Official references: [Resend sending API](https://resend.com/docs/api-reference/emails/send-email), [verified domains](https://resend.com/docs/dashboard/domains/introduction), and [idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys).

Without an email sender configured, new registrations remain pending verification and task emails stay queued. The UI reports this; it never reports a real email as sent. After setup, users can request **Resend verification**. Verification/password-reset messages are sent directly rather than put in the task queue.

## Scheduler (runs while all tabs are closed)

The repository includes `.github/workflows/reminders.yml`, which checks every 15 minutes and can also be run manually. Add these GitHub Actions repository secrets:

| Secret | Value |
| --- | --- |
| `REMINDER_URL` | `https://your-workspace-domain/api/reminders` |
| `REMINDER_CRON_KEY` | Exactly the secret set on the deployed app |

Use GitHub repository **Settings > Secrets and variables > Actions**. The scheduler sends an authenticated POST; the endpoint rejects missing/incorrect credentials. The key is not in URLs or source code. If the secrets are missing, the workflow reports that it is inactive. If Resend is missing, the endpoint reports `configured: false` without sending email. GitHub schedules can run late and may be disabled after prolonged repository inactivity; check Actions periodically. They do not guarantee delivery at an exact minute.

Alternatively, a standalone Cloudflare deployment can connect a Cron Trigger to the exported Worker `scheduled` handler. ChatGPT Sites does not automatically configure that trigger from this source. Configure one unattended scheduler and verify it; browser polling is not a scheduler.

## Admin controls and task rules

- All active members can see shared tasks and assign tasks to one another. Admins see the same shared data plus email settings and delivery logs.
- Assignment emails are queued atomically with a successful task creation/reassignment. Ordinary status edits do not resend assignment emails.
- Admins and the configured team lead can enable/disable task email, assignment notices, and deadline reminders, and choose 1–168 hours of lead time (default 24).
- Tasks have an IST deadline time, defaulting to 23:59 on their due date. A scheduler sends one reminder once the lead-time threshold is reached, before the deadline, while the task is incomplete.
- Completed/deleted/reassigned tasks and changed deadlines cancel obsolete queued reminders. New deadline/assignee combinations get independent reminders.
- **Send reminder** is available to admins and the configured team lead in an assigned, incomplete task (deduplicated per task/assignee/hour). The configured team lead can also change reminder settings and view delivery logs; other admin permissions remain unchanged.
- Delivery uses persistent jobs, atomic leases, provider idempotency keys, and bounded exponential retries (eight attempts). Failed jobs remain visible in the admin log. Check provider settings and use a new manual reminder if retries are exhausted.

The scheduler must be configured in addition to the email provider. Completing the code or deploying it alone does not prove external email delivery works.

## Dedicated mentor admin sign-in

For the existing authorized mentor, configure `ADMIN_LOGIN_EMAIL` and `ADMIN_LOGIN_PASSKEY` as private server environment settings. The email must already be an authorized admin email in `app/access.ts` with an existing team profile. Select Admin and enter only the email and admin passkey; no separate signup is needed. The first successful sign-in reuses the existing profile and stores only a salted password hash in the account database. Keep the passkey out of source, GitHub, and browser code. Team member authentication is unchanged.

When `ADMIN_LOGIN_PASSKEY` is configured, authorized reset operators use that same passkey plus `RESET ALL DATA`. The separate reset-key setup is hidden and disabled. Reset still affects only daily reports and recent activity; tasks, files, attendance, calendars, team profiles, and account credentials remain intact. Without that private setting, the existing independently configured team reset key continues to work.
