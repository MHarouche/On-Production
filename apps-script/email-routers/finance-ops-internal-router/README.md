# Finance-Ops-US Internal Router

Google Apps Script internal router for the Finance-Ops-US mailbox.

## Overview

This router classifies and labels inbound/outbound operational threads using the valid `City-PO` inventory stored in Google Sheets. It handles pending external replies, sent follow-ups, and done-thread recovery.

## Main capabilities

- Runs only under `finance-team@example.com` for safety.
- Reads valid `City-PO` values from the spreadsheet tabs `Dropped` and `Dropped Relo/App`.
- Routes every qualifying `City-PO` to `OD/Teammate A`, regardless of the value in the `Finance Ops` column.
- Uses `OD` as the parent/search label; the retired `OD/Mari` label is no longer created or modified.
- Removes stale operational labels when no pending external response exists.
- Marks completed outbound no-reply threads as `Done!`.
- Includes manual recovery function for reopening valid external replies from `Done!`.
- Persists processed-message IDs with TTL and max-size pruning.
- Logs execution stats and errors to a dedicated logging spreadsheet.

## Folder structure

- `src/Code.gs`: full router implementation.

## Runtime notes

- Requires Gmail Advanced Service (`Gmail API`) enabled in Apps Script.
- Install scheduler with `installOdMosTriggerMOS()` (every 15 minutes).
- Main entrypoint: `runOdMosClassifierMOS()`.
- Manual recovery entrypoint: `recoverDoneExternalRepliesMOSTeammateA()`.

## Version history

- **2026-08-13:** aligned all identifiers with the MOS naming convention, removed the `OD/Mari` label flow, and routed all valid MOS `City-PO` values to `OD/Teammate A` without filtering by `Finance Ops`.
