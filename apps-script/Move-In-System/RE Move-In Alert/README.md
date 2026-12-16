# RE Move-In Alert

Google Apps Script that sends one unified Slack alert at approximately **17:00 BRT on weekdays** for upcoming move-ins with pending administrative actions.

## Current flow

The single scheduled entrypoint is `sendMoveInPulse2()`. Each alert contains two top-level sections:

- **Client Move-in Date**
- **OPS Access Date**

Each section is divided into:

- Lease Not Signed
- Move-in Funds Not Paid
- Lease Not Signed & Move-in Funds Not Paid

The script reads the `RE Admin Main` tab from the RE Admin Tracking spreadsheet, classifies pending rows, formats the result with Slack Block Kit, and mentions known assignees using their Slack user IDs.

## Schedule

| Day | Target dates |
|---|---|
| Monday–Thursday | Tomorrow |
| Friday | Saturday, Sunday, and Monday |
| Saturday–Sunday | No message |

`installTrigger()` removes both legacy trigger names and creates a single daily trigger for `sendMoveInPulse2()`. The trigger explicitly uses `America/Sao_Paulo`, so it is not affected by the Apps Script project's default timezone.

Apps Script time triggers run near the configured minute and may vary by approximately 15 minutes.

## Main functions

- `installTrigger()`: installs the unified 17:00 BRT trigger.
- `sendMoveInPulse2()`: production entrypoint.
- `manualMari()`: sends a sample Block Kit layout to the manual-preview webhook without reading the spreadsheet.
- `_pulse2()`: shared classification and message-building flow.
- `_writeLog()`: appends execution results to the central RE automation log.

The legacy scheduled functions `sendMoveInPulse()`, `sendMoveInPulse_TEST()`, and `sendMoveInPulse2_TEST()` are no longer part of the current implementation.

## Source columns

Columns are referenced by position:

| Column | Field |
|---|---|
| A | PO |
| C | Assignee |
| E | Building Name |
| H | OPS Access |
| I | Client Move-in |
| AB | Lease Signed |
| AD | Move-in Funds |

If columns are inserted or moved, update the `COL` mapping in the source.

## Setup

1. Paste `src/re-move-in-alert.gs` into the Apps Script project.
2. Under **Project Settings → Script Properties**, create:
   - `RE_MOVE_IN_PROD_SLACK_WEBHOOK_URL`: production-channel webhook.
   - `RE_MOVE_IN_MANUAL_SLACK_WEBHOOK_URL`: manual-preview webhook used by
     `manualMari()`.
3. Run `installTrigger()` once.
4. Authorize Spreadsheet, UrlFetch, Script, and logging permissions.
5. Run `manualMari()` to verify the Block Kit layout.
6. Check the `RE Move Ins` tab in the central logging spreadsheet after a production run.

## Execution statuses

- `OK`: a Slack alert was sent.
- `REVIEW`: the run completed but no alert was required, including weekend suppression.
- `ERROR`: execution failed; the error is recorded in the central log.

## Version history

- **2026-07-27:** unified the former 16:00 and 17:00 alerts into one 17:00 BRT message with separate Client Move-in Date and OPS Access Date sections.
- **2026-08-25:** made the trigger timezone explicit with
  `inTimezone('America/Sao_Paulo')` and moved both Slack webhook URLs to Script
  Properties.
