# US INFO Inboxes Central Controller

Google Apps Script automation that routes incoming emails from approved US info inboxes to the appropriate internal destination, applies manual blockers, and logs execution activity.

## What this script does

- Runs every 10 minutes and scans recent inbox messages.
- Applies routing rules to forward emails to:
  - `finance-team@example.com`
  - `ondemand-inbox@example.com`
- Supports manual blockers by destination:
  - FIN subject blockers (`FIN_SUBJECT_BLOCKERS`)
  - FIN body blockers (`FIN_BODY_BLOCKERS`)
  - OD subject blockers (`OD_SUBJECT_BLOCKERS`)
  - OD body blockers (`OD_BODY_BLOCKERS`)
- Marks forwarded messages as processed to prevent duplicates.
- Marks forwarded messages as read.
- Logs activity in spreadsheet tabs:
  - `Run Log`
  - `Forward Log`
  - `Error Log`
- Adds centralized execution telemetry in the `US INFOs Inbox Central router` sheet.
- Sends a daily error summary email.

## Folder contents

- `src/Code.gs`: main router code.
- `appsscript.json`: Apps Script manifest (V8 + Gmail advanced service).

## Setup

1. Create/import this Apps Script project.
2. Enable Gmail advanced service (Gmail API v1).
3. Confirm spreadsheet IDs and destination emails in `CONFIG`.
4. Run `createTriggers()` once to install:
  - `runEmailRouter` every 10 minutes
  - `sendDailyErrorReport` daily at 08:00

## Notes

- Keep `ALLOWED_MAILBOXES` up to date.
- Add or remove blocker words directly in `CONFIG` arrays.
- `Run Log` includes a `Blocker` column to track blocked forwards per run.
