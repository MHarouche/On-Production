# Move-Out System

Fully automated move-out email system running on Google Apps Script. The company
requests Move-Out Statements, photos, receipts and security deposit returns from
landlords/property managers, with **no human action required**, starting ~7 days
after an average between the lease end date, the client end date and the
move-out date.

Created and maintained by **Mari Harouche**.

## Architecture

```
Move-Out-System/
├── Auto settlement/                # Moves artifacts for settled On-Demand cases
│   └── src/Code.gs
├── autofill/                       # Autofills MOS operational data
│   └── src/Code.gs
├── Move-out Panel/                 # Spreadsheet UI for manual MOS actions
│   └── src/Code.gs
├── Dropped-to-MOS/                  # Feeder automation (entry point of the On-Demand flow)
│   └── src/Code.gs
└── Move-outs-reach-out/
    ├── Core/
    │   └── src/Code.gs              # CORE MOS request sender (US Rent Payments spreadsheet)
    └── On-Demand/
        └── src/
            ├── 1-INITIAL/Code.gs    # Step 1 — Initial MOS request emails
            ├── 2-FOLLOW-UP/Code.gs  # Step 2 — Follow-up emails (2nd, 3rd... attempts)
            └── 3-REFUND/Code.gs     # Step 3 — Missing refund request
```

## Flows

### CORE

One script located in the **US Rent Payments** spreadsheet. Sends aggregated MOS
request emails every 15 days, on Mondays at ~10:00 AM BRT (9:00 AM NY trigger),
based on business rules maintained in the spreadsheet ("Send email" = YES on the
`Dropped-CORE` tab).

**Biweekly scheduling trick:** Google Sheets/Apps Script has no native biweekly
trigger. The trigger fires **weekly**, but a driver function (`biweeklyDriverNY`)
checks the last successful run timestamp stored in Script Properties: if fewer
than ~13 days (threshold 11 to absorb trigger-time jitter) have passed since the
last send, it skips and waits for the next Monday that satisfies the rule.

### On-Demand

A pipeline of 3 scripts located in the **On-Demand Move-outs** spreadsheet.

The flow starts with the **Dropped-to-MOS** automation, which adds all On-Demand
Dropped units with AutoPay off and no payments scheduled for future dates into
the On-Demand Move-outs spreadsheet, split by type into the `Dropped` and
`Dropped Relo/App` tabs.

1. **Initial email (`1-INITIAL`)** — sent only once per unit, requesting
   move-out information and documents for new move-outs added by Dropped-to-MOS.
   Runs every Tuesday at 10:00 BRT. PAP/APP buildings on the `Dropped Relo/App`
   tab get a dedicated template (keys returned / unit inspected / damages).
2. **Follow-ups (`2-FOLLOW-UP`)** — emails for units with a security deposit
   still to be returned that did not reply to the Initial email and sent no
   move-out information, 15+ days later. Uses the same biweekly driver pattern
   as CORE (weekly Monday trigger ~11:00–12:00 BRT + 11-day gate). Same template
   as the Initial, with "Follow-up" and the attempt number (2nd, 3rd...) in the
   subject, computed from the MOS Log.
3. **Missing refund request (`3-REFUND`)** — focused email for units with no
   security deposit return information for 30+ days, asking whether the deposit
   was returned, when, and through which payment method. Uses a 3-week gated
   driver (weekly Wednesday ~10:00 trigger + 19-day gate). Rows whose `SD amount`
   is empty, invalid, zero, or negative are skipped before grouping, logging, or
   sending.

## Slack webhook configuration

Slack webhook URLs are stored in Apps Script **Script Properties** and must not
be committed to source control. Configure each Apps Script project under
**Project Settings → Script Properties**:

| Apps Script project | Script Property |
|---|---|
| CORE | `MOVE_OUT_CORE_SLACK_WEBHOOK_URL` |
| On-Demand Steps 1 and 2 | `MOVE_OUT_ON_DEMAND_SLACK_WEBHOOK_URL` |
| On-Demand Step 3 — Refund | `MOVE_OUT_REFUND_SLACK_WEBHOOK_URL` |

Steps 1 and 2 share the same Apps Script project and the same Slack sender, so
only one On-Demand property is required for those two files.

## Shared conventions

- All senders aggregate units **per recipient** into a single email with an HTML
  table (Landlord/Building, Unit, Move-Out Date, Internal no.).
- Business rules live in the spreadsheets (send flags + confirmation columns);
  scripts mark `Confirmation = YES` after a successful send so units are never
  emailed twice by the same step.
- Every send is appended to a **MOS Log** tab (City-PO, Tab, Date, Email Type),
  which also powers the follow-up attempt counter.
- Every execution is appended to a **central log spreadsheet** (function,
  timestamp, status OK/REVIEW/ERROR, duration, comment), plus a summary email to
  the maintainers and a Slack notification on successful sends.
- On-Demand steps 1 and 2 live in the same Apps Script project and **share
  helper functions** (defined once in the Step 1 file) — do not redefine them in
  other files, since duplicate definitions override each other across files.

## Version history

- **2026-08-25:** moved Slack webhook URLs from source code to Script
  Properties.
- **2026-07-24:** the refund-request flow now ignores rows without a positive
  security-deposit amount.
