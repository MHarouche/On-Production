# Move-In Intro Email Automation — Production Rollout

## Files to deploy

Copy these four files into the same Google Apps Script project:

- `Sender.gs` — email templates, formatting, PMC matching and sample emails.
- `SlackPipeline.gs` — Slack capture, queue monitoring, duplicate protection, sending, tracking, warnings, Gmail labels and Slack thread replies.
- `MbImport.gs` — imports the newest MB00001 CSV from Gmail every 30 minutes.
- `PropertyImport.gs` — combines the unique CSV attachments from the newest Property On Demand subscription email and refreshes the property/state routing data every hour.

The Apps Script project must use the `America/Sao_Paulo` time zone and the V8 runtime.

## Required Script Properties

Open **Project Settings → Script Properties** and configure:

| Property | Purpose |
| --- | --- |
| `SLACK_BOT_TOKEN` | Reads booking notifications from the configured Slack channel. |
| `BOOKINGS_THREAD_WEBHOOK_URL` | Replies inside the original booking notification thread after a successful production email. The webhook must belong to the source booking channel. |
| `TEST_NOTIF_WEBHOOK_URL` | Sends test-only notifications to the test channel. |

Never hardcode tokens or webhook URLs in the source files.

## Pre-rollout checklist

1. Confirm the project is owned and executed by the account that can:
   - read the Metabase subscription emails;
   - send as `ops-ondemand@example.com`;
   - access the main spreadsheet, logging spreadsheet, PMC grid, RE Admin control spreadsheet and private-owner attachment;
   - create and apply the RE Admin Gmail labels.
2. Confirm the main spreadsheet contains these tabs:
   - `MB00001`
   - `Property On Demand`
   - `To be Sent Slack`
   - `Sender Tracker`
   - `Warnings`
3. Keep `PIPELINE.LIVE` set to `false` during validation.
4. Confirm the **Warnings** tab contains `Automation Comment (Please Check it):`. The script will add any other required warning headers automatically.
5. Confirm the Apps Script time zone is `America/Sao_Paulo`.

## Validation sequence

Run each function manually and authorize access when Google requests it:

1. `inspectLatestMoveInCsv()` — confirms which Metabase email/CSV would be imported.
2. `importMoveInMbData()` — confirms MB00001 is refreshed from the newest eligible email.
3. `inspectLatestPropertyCsv()` — confirms the newest exact-subject Property On Demand email and its unique CSV attachments.
4. `importPropertyOnDemandData()` — confirms the two complementary property exports are safely combined by header name.
5. `testSlackWhoAmI()` — confirms the Slack token belongs to the expected app/workspace.
6. `testSlackRead()` — confirms the app can read the booking channel.
7. `testPmcAccess()` — confirms the PMC agreement grid is accessible.
8. `testManualSentIndex()` — confirms the Sent mailbox can be searched for same-day Move-In emails.
9. `sampleGeneral()`, `samplePrivateOwner()` and `samplePmc()` — visually validate all three templates.
10. `testBookingThreadReply()` — posts one clearly marked test response in the newest eligible booking thread; it does not send an email.
11. `testFullCircuit()` — validates the complete internal test flow, writes `Mode = TEST` to Sender Tracker and sends only to the configured internal recipients.

Review the following after testing:

- No email was sent to a real property contact while `PIPELINE.LIVE = false`.
- Test rows appear in `Sender Tracker` with `Mode = TEST`.
- Test records do not block future production sends.
- The correct Gmail label is applied.
- Private Owner includes the approved attachment.
- The original Slack booking thread receives the test reply.
- Any issue is readable in `Warnings`, including `Automation Comment (Please Check it):`.

## Go-live steps

1. Run `disableMoveInAutomationTriggers()` to remove any old or duplicate project triggers.
2. Change `PIPELINE.LIVE` from `false` to `true` in `SlackPipeline.gs` and save the project.
3. Run `createMbImportTrigger()` once.
4. Run `createPropertyImportTrigger()` once.
5. Run `createPipelineTriggers()` once.
6. Open **Triggers** and confirm exactly these five triggers exist:
   - `importMoveInMbData` — every 30 minutes;
   - `importPropertyOnDemandData` — every hour;
   - `captureSlackBookings` — every 10 minutes;
   - `monitorMoveInQueue` — every 15 minutes;
   - `clearWarningsDaily` — daily around 10:00 PM project time.
7. Run `captureSlackBookings()` once manually.
8. Run `monitorMoveInQueue()` once manually and review the result before leaving the automation unattended.

## First-day monitoring

Check these locations during the first production day:

- `To be Sent Slack` — pending bookings should remain here only while waiting for data or resolution.
- `Sender Tracker` — every manual or automated completion must be recorded.
- `Warnings` — review actionable comments and unresolved bookings.
- `MB00001` — confirm the latest CSV timestamp and expected rows.
- Central automation logs — confirm trigger executions are completing.
- Original Slack booking threads — confirm successful sends receive one thread reply tagging the correct RE Admin.
- RE Admin control spreadsheet — confirm the PO was inserted and `Intro Email` was set to `C` for automated sends.

## Emergency rollback

Run `disableMoveInAutomationTriggers()` immediately. This removes all managed capture, monitor, import and warning-cleanup triggers without deleting queue, tracker or warning data.

Then set `PIPELINE.LIVE = false` and investigate the `Warnings` and central log tabs before recreating the triggers.

## Current limitation

Complete booking and fee data may reach MB00001 up to approximately three hours after the Slack notification, although the delay can be shorter or occasionally longer. During this gap, the booking remains safely in `To be Sent Slack` and is checked again every 15 minutes. The automation does not send an incomplete email.
