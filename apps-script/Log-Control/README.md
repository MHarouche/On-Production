# Log Control

Shared Google Apps Script logging utilities.

## Files

- `src/BlackBox.gs` consolidates today's log entries from every compatible tab into `BLACK BOX`, sorted newest first.
- `src/StandardLogTemplate.gs` is a reusable execution wrapper that writes the standard five-column log format consumed by the black box.

## Standard schema

`Function | Timestamp | Status | Duration (sec) | Comment`

Source tabs may contain additional columns. `BlackBox.gs` matches columns by normalized header name and adds the source `Tab Name` when that column exists in the destination.

## Setup

1. Copy `StandardLogTemplate.gs` into the automation project that must emit logs.
2. Set `STANDARD_LOG_SPREADSHEET_ID` and optionally `STANDARD_LOG_SHEET_NAME` in Apps Script Properties.
3. Wrap each entry point with `runWithStandardLog_(functionName, callback)`.
4. Place `BlackBox.gs` in the central log spreadsheet project and run `installBlackBoxFiveMinuteTrigger()` once.

Spreadsheet IDs and credentials must remain in Script Properties, never in source control.
