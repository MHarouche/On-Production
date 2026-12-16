# Move-In Intro Email Automation

## Purpose

An automation that sends Move-In intro emails for `PX_ON_DEMAND` bookings while preventing duplicate sends and notifying the internal RE Admin team.

The main goal of this automation is to ensure that all US On-Demand Move-In Intro Emails are sent on the **same day** the bookings are created by the Sales team.

## Automation flow

1. **New booking notification**
   A new `PX_ON_DEMAND` booking is posted in the Slack channel `#bookings-feed`.

2. **Waiting queue**
   The booking is added to the `To be Sent Slack` tab in the Intro Email Script spreadsheet.

3. **Duplicate check**
   The automation checks the Sent folder of `ops-ondemand@example.com` and the `Sender Tracker` tab to confirm that the Move-In email has not already been sent.

4. **Booking data check**
   The automation waits for complete booking and fee information. The primary warehouse data is supplemented by recent accepted-quote and direct Salesforce report imports when needed.

5. **Email creation and sending**
   The appropriate General, Private Owner, or PMC template is created and sent from `ops-ondemand@example.com`.

6. **Tracking and notification**
   After a successful send, the automation:

   - Records the booking in `Sender Tracker`.
   - Adds the PO to the RE Admin control spreadsheet and marks `Intro Email = C`.
   - Applies the responsible RE Admin's Gmail label.
   - Replies to the original notification in `#bookings-feed`, tagging the responsible RE Admin.
   - Removes the booking from `To be Sent Slack`.

   If anything prevents the booking from being processed, the details are recorded in the `Warnings` tab.

## Processing rules

| Section | Details |
| --- | --- |
| **1. Slack notification capture** | Every 10 minutes, the automation reads new booking notifications from the `#bookings-feed` Slack channel. A booking is eligible only when the PO Number ends in `A` and Sales Allocation is `PX_ON_DEMAND` (US On-Demand type). |
| **2. Queue creation** | Eligible On-Demand notifications are added to the `To be Sent Slack` tab. The queue stores the original Slack notification date, Booking Code, PO Number, address, dates, rent amount, and other notification details. Duplicate Booking Codes are not added again. |
| **3. Duplicate-send protection** | Every 15 minutes, the automation monitors the `To be Sent Slack` tab, the Sent mailbox of `ops-ondemand@example.com`, and `Sender Tracker`. If it finds the PO Number and the words `Move-In` in an email subject sent on the same day, it skips the send and records the booking in `Sender Tracker`. |
| **4. Manually sent emails** | If a Move-In email was already sent manually that day, the automation does not send another email. It records the booking in `Sender Tracker`, applies the responsible RE Admin label to the Gmail thread when the source data is available, and removes the row from `To be Sent Slack`. |
| **5. How it gets the email data** | The automation resolves the booking against the primary data tab, the fast-path accepted-quote snapshot, and the direct Salesforce report. Until the required data is available and a unique match can be made, the booking remains in `To be Sent Slack` and is checked again every 15 minutes. |
| **6. Sending rules** | The automation sends only when the booking is eligible, a unique source match exists, required fee fields are complete, and `Email Contact` is nonblank and accepted by Gmail. |

## Source files

| File | Responsibility |
| --- | --- |
| `src/Sender.gs` | Email templates, compact fee table, PMC matching, and manual samples. |
| `src/SlackPipeline.gs` | Slack capture, queue, duplicate protection, sending, tracking, labels, warnings, and thread replies. |
| `src/MbImport.gs` | Imports the newest exact-subject MB00001 CSV from Gmail. |
| `src/PropertyImport.gs` | Combines the unique CSV attachments from the newest exact-subject Property On Demand subscription email. |
| `src/FastPath.gs` | Imports and indexes the recent accepted-quote fast-path dataset while the primary warehouse feed is delayed. |
| `src/SFDirectImport.gs` | Imports the direct Salesforce report email used as a fresher fallback data source. |
| `src/appsscript.json` | Apps Script runtime and time-zone configuration. |

## Required Script Properties

- `SLACK_BOT_TOKEN`
- `BOOKINGS_THREAD_WEBHOOK_URL`
- `TEST_NOTIF_WEBHOOK_URL`

Secrets must remain in Apps Script Properties and must never be committed.

## Managed triggers

| Function | Schedule |
| --- | --- |
| `importMoveInMbData` | Every 30 minutes |
| `importPropertyOnDemandData` | Every hour |
| `importMoveInFastPathData` | According to the fast-path report delivery cadence |
| `importSfDirectData` | According to the direct Salesforce report delivery cadence |
| `captureSlackBookings` | Every 10 minutes |
| `monitorMoveInQueue` | Every 15 minutes |
| `clearWarningsDaily` | Daily around 22:00 `America/Sao_Paulo` |

After validation, run the relevant import-trigger helpers and `createPipelineTriggers()` once.

For a safe rollback, run `disableMoveInAutomationTriggers()` and set `PIPELINE.LIVE = false`.

## Rollout

See [ROLLOUT.md](./ROLLOUT.md) for the complete authorization, validation, go-live, monitoring, and rollback checklist.

## Current limitation

Complete booking and fee data may reach the primary warehouse feed hours after the Slack notification. The fast-path and direct-report imports reduce that gap, but ambiguous or incomplete records remain in `To be Sent Slack`; the system does not send an incomplete email.
