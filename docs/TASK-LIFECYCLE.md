# Task lifecycle

Tasks move through Open, In progress, In review, Blocked, and Completed. Once work is Completed, use **Close task** to archive it. Closed tasks appear in **Closed** and retain their files, links, original completion date, and task history. Use **Reopen task** to move one back to Open. My tasks, All active, and Not assigned exclude both completed and closed work.

Completion is required before closing. The server checks the current task version to protect concurrent edits. Closed and completed tasks do not receive assignment or deadline reminders. Historical closures with unknown completion dates do not appear as work completed today in Daily reports.

## Reviewed task-sheet snapshots

`data/current-task-sheet.json` contains a reviewed source snapshot. `POST /api/import?snapshot=current&dryRun=1` previews its effects for an authenticated admin. Omit `dryRun=1` to apply it. The import is applied once per `SYNC_ID`; the snapshot is not an automatic, ongoing Google Docs connection.

Tasks are matched using stable document-tab IDs, so duplicate task numbers remain separate. Source closures become Closed. Existing task files, completion dates, due dates, progress, deliberately edited briefs, and tasks created directly in the workspace are preserved. The latest source brief remains in `sourceDescription`. Records explicitly deleted in the workspace are skipped. Historical names without matching accounts are retained as source-owner labels; the import does not create account access for them.

The sync stores rollback copies as `task-snapshot` records, hidden from normal workspace responses. Source sync events remain in each task's history and are excluded from Recent team activity. Stable task, history, and link IDs prevent duplicates on retries.

A deployment operator can run the one-time import with a secret `INITIAL_IMPORT_KEY` in the `X-Import-Key` request header. Remove that environment value and redeploy after the import. Never commit the key or production task data to a public repository. The downloadable project contains example task data only.
