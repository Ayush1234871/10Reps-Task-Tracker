# Attendance and midnight clock-out

A timer starts only after its owner chooses **Clock in**. Closing the tab does not stop it. **Clock out** ends a session and preserves its daily total.

Every open session ends automatically at **12:00 a.m. Asia/Kolkata (IST)**, the first midnight after its clock-in. The next day starts at zero and stays stopped until a fresh clock-in. The previous day's session and hours remain in Attendance and Daily reports. An automatic clock-out is labeled in the session log.

The client uses this cutoff immediately, including before the next refresh. The server persists expired sessions when an authenticated workspace request or the background reminder worker runs. A delayed background run records the original midnight boundary, rather than its execution time. It also resolves sessions left open before this rule was deployed. This works even if all tabs were closed; it does not depend on a browser timer firing at midnight.

The cleanup is a conditional database update and is safe to repeat or run concurrently. An automatic close increments the record version so other teammates receive the changed session on their next poll. Existing manual clock-outs, accounts, tasks, and files are preserved.
