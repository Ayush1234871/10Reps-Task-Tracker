# Free Gmail sender for 10Reps

This option uses a personal Gmail account and Google Apps Script MailApp. It needs no purchased domain, paid Resend plan, or inbox-reading permission. The approved sender is configured in the Google account that owns the Apps Script deployment; no actual Gmail addresses or credentials are embedded in this repository.

Google currently allows **100 email recipient sends per day** for consumer accounts. Verification messages, password-reset messages, and reminders all consume that quota. Quotas are shared with other scripts using the same account and may change. The quota resets 24 hours after the first request, not necessarily at midnight. This is suitable for a small team, not unlimited email delivery.

Official references: [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app), [quotas](https://developers.google.com/apps-script/guides/services/quotas), and [web app deployment](https://developers.google.com/apps-script/guides/web).

## Google setup (account owner authorization required)

1. Open [Google Apps Script](https://script.google.com/home) under the Gmail account that will send the messages. Create a project named **10Reps Email Sender**.
2. Replace `Code.gs` with [the gateway source](../integrations/google-apps-script/Code.gs).
3. In Project Settings, enable the manifest file in the editor. Replace `appsscript.json` with [the supplied manifest](../integrations/google-apps-script/appsscript.json). Its only OAuth scope is `script.send_mail`; it cannot read your inbox.
4. Run the `initializeGateway` function once to generate a private random `GATEWAY_SECRET`. It does not replace an existing key. View it under **Project Settings > Script properties**. Alternatively, create a private random value of at least 32 characters there yourself. Do not put it in `Code.gs`, GitHub, a URL, or public logs.
5. Select the `authorizeMail` function and run it. The Gmail account owner must review and grant Google's send-mail permission. The function checks the quota; it sends no email. If Google displays an app/security warning, review and complete that step yourself.
6. Choose **Deploy > New deployment > Web app**. Execute as **Me** (the sender). Allow access by **Anyone** so the server can call the endpoint while users are offline; requests still require the private HMAC signature checked by the gateway. Confirm the deployment and copy the URL ending in `/exec`.

## Connect the hosted workspace

Set these server-side settings on the Site/Worker, using the same secret as above:

| Setting | Value |
| --- | --- |
| `MAIL_PROVIDER` | `gmail` |
| `GMAIL_GATEWAY_URL` | The deployed `https://script.google.com/macros/s/.../exec` URL |
| `GMAIL_GATEWAY_SECRET` | The matching `GATEWAY_SECRET`; mark as secret |
| `APP_URL` | The HTTPS workspace origin |

Keep the existing background scheduler and its `REMINDER_CRON_KEY`; they work with either provider. On ChatGPT Sites, publish a new version after environment changes when required by hosting. Selecting `gmail` never silently falls back to Resend.

## Verify delivery

After connecting the deployment, request a verification email for an address you control, verify it, and log in. Assign a test task to that member and check both the inbox and **Team > Email reminders**. Run the background reminder workflow once to confirm unattended access. A successful build or a configured URL alone does not prove that Google permission and delivery work.

Emails come from the Gmail account that authorized the script, with display name **10Reps Team Workspace**. Recipients can use Gmail or other email providers. No user's login password is sent to the gateway.

## Reliability and limits

- Every request is HMAC-SHA256 signed and expires after five minutes. The shared key stays server-side.
- The gateway retains job fingerprints for seven days and uses a script lock to prevent duplicate sends on concurrent retries.
- When the daily quota is exhausted, queued task email waits until the following day instead of upgrading to a paid service. Direct verification/reset requests must be retried by the user after the quota is available.
- If Google accepts a send but its final result cannot be confirmed, the gateway holds that job for review rather than sending it again automatically. The admin delivery log reports the uncertainty. Review the sender's sent mail before using a new manual reminder.
- MailApp acceptance does not guarantee inbox placement. Check spam, the Apps Script execution log, available quota, and the deployment authorization if a message is missing.
- For code changes in Apps Script, update its deployment version; saving source alone does not update an existing `/exec` deployment.

No domain registration or paid email subscription is part of this setup. Website-hosting allowances remain separate.
