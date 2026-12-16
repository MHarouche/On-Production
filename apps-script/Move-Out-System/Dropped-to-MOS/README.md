# Dropped to MOS Automation

Dropped Units Synchronization and Cleanup

# Overview

The Dropped Units Synchronization Tool automates the transfer of dropped units from US Real Payments to On-Demand Move-Outs, eliminating manual copy-paste operations and ensuring data consistency across systems. This automation streamlines the move-out process by handling unit transitions and cleanup operations with intelligent retry logic and comprehensive error handling.

# Business Context

When a tenant completes their contract and vacates a unit, the property status changes from "Active" to "Dropped" in the US Real Payments sheet. These dropped units need to be tracked in the On-Demand Move-Outs sheet for settlement processing.

# Before Automation:

- Manual identification of dropped units
- Copy-paste operations between sheets
- Risk of missing units or duplicate entries
- No systematic cleanup of transferred records
- Delayed processing due to manual overhead

# After Automation:

- Automatic daily sync at midnight (00:00 BRT/)
- Intelligent categorization by property type
- Automated cleanup with timeout protection
- Email notifications to stakeholders
- Complete audit trail of all operations

# Architecture

Two-Job Design
The tool is split into two independent jobs with different execution patterns:

Job 1: Sync & Transfer (Daily at 00:00 BRT)

- Scans US Real Payments for dropped units
- Applies business rules and exceptions
- Appends qualified units to On-Demand Move-Outs
- Queues units for cleanup
- Sends immediate email log

Job 2: Cleanup & Delete (Daily at 05:00-07:00 BRT, 5 passes/triggers)

- Removes transferred units from US Real Payments
- Executes in multiple passes to prevent timeout
- Respects recent edit protection (60-second window)
- Sends single final email after completion or max passes

Why Two Jobs?

- Performance: Transfer operations are fast; deletion operations are slow
- Reliability: Independent execution prevents cascading failures
- Safety: Recent edit tracking prevents accidental deletions
- Resilience: Multiple cleanup passes handle large datasets

# Data Flow

US Real Payments (OnDemand tab)
    ↓
[Job 1: Evaluate & Transfer]
    ↓
On-Demand Move-Outs
    ├─→ Dropped (regular units)
    └─→ Dropped Relo/App (relocation/application units)
    ↓
[Job 2: Cleanup in 5 passes]
    ↓
Units removed from US Real Payments
Business Rules
Transfer Rules (Job 1)
Units ARE Transferred When:

Status = "Dropped"
Pass all exception rules below

Units ARE NOT Transferred (Exceptions):

Rule A: Payment Set-In Check

If "Payment set in..." column (immediately left of Month-Year) is blank
AND the paired Month-Year column has a value
Result: Unit is NOT transferred
Reason: Indicates pending payment setup

Rule B: AutoPay Review Date

If "AutoPay Setup until / Review Date" = "NED" (No End Date)
Result: Unit is NOT transferred
Reason: AutoPay is ongoing
If "AutoPay Setup until / Review Date" is after current month (≥ first day of next month)
Result: Unit is NOT transferred
Reason: AutoPay still active

# Unit Categorization:

Type = "Relo/App" → Goes to "Dropped Relo/App" tab
All other types → Goes to "Dropped" tab

Special Handling for Relo/App Units:
When a unit is added to "Dropped Relo/App":
IF SD Amount is blank:

"Property Settled" = "Yes with no MOS"
"Refund / Balance" = "No Balance/Refund"

IF SD Amount has a value:

All fields remain blank (manual review required)

Duplicate Prevention:

If unit already exists in Move-Outs (either tab): NOT appended again
However, STILL queued for cleanup from US Real Payments

# Cleanup Rules (Job 2)
Deletion Protection:

60-Second Edit Window: If a row was edited in the last 60 seconds, deletion is skipped
Tracked via onEdit trigger: Every edit to City-PO column records timestamp
Auto-retry: Skipped rows will be retried in next cleanup pass

Multi-Pass Strategy:

5 scheduled passes: 05:00, 05:30, 06:00, 06:30, 07:00 (BRT)
75 rows per chunk: Processes bottom-to-top for safety
4-minute runtime limit per pass: Prevents script timeout
State persistence: Continues from where previous pass stopped

Cleanup Completion:

Single email sent when:

All units successfully deleted (can be any pass #1-5), OR
Pass #5 completes (even if some remain)

Email includes:

Total deleted across all passes
Per-pass statistics (chunks scanned, deleted, skipped)
Units not found (may have been manually deleted)
Skipped units with edit timestamps

# Email Notifications

Recipients

you@example.com
manager@example.com
teammate.a@example.com

Job 1 Email (Sent Daily at ~00:00 BRT)
Subject: LOG - Dropped USRP - OD Move-outs (SYNC) | [Date] | Dropped: X | Relo/App: Y | Queue: Z

Contains:

Units added to "Dropped"
Units added to "Dropped Relo/App"
Deletion queue size
Exceptions (units not transferred with reasons)
Evaluation summary

Job 2 Email (Sent Once When Finished)
Subject: LOG - Dropped USRP - OD Move-outs (CLEANUP) | [Date] | Deleted: X | Not Found: Y
Contains:

Total units deleted (all passes combined)
Per-pass statistics
Units not found in source
Skipped units (recent edits)
Final status (Completed or Stopped at max passes)

# Error Handling
Job 1:

Sends error email immediately
Preserves queue/state to avoid data loss
Logs detailed error information

Job 2:

Only emails error at max passes (pass #5)
Retries automatically on next scheduled trigger
Clears state after max passes to prevent endless loops

# Setup Instructions
Initial Setup (Run Once)
1. Install Sync Trigger
javascriptcreateDailyTrigger_DropSync();

Creates daily trigger at 00:00 BRT
Job 1 will run every day at midnight

2. Install Cleanup Triggers
javascriptcreateDailyTriggers_DropCleanup_5Passes();

Creates 5 daily triggers:

05:00 BRT
05:30 BRT
06:00 BRT
06:30 BRT
07:00 BRT


Each trigger runs Job 2 independently

Manual Execution (Testing/Emergency)
Run Sync Only
javascriptsyncOnDemandDrops();

Transfers dropped units immediately
Useful for testing or emergency sync

Run Cleanup Only
javascriptcleanupOnDemandDropsFromUSRP();

Processes deletion queue
Continues from stored state
Safe to run multiple times

# Monitoring
Check Current State
javascript// In Apps Script console
Logger.log(PropertiesService.getScriptProperties().getProperty('DROP_DELETE_QUEUE_KEY'));
Logger.log(PropertiesService.getScriptProperties().getProperty('DROP_CLEANUP_STATE_KEY'));
View Recent Edits
javascriptLogger.log(PropertiesService.getScriptProperties().getProperty('DROP_RECENT_EDITS_KEY'));
Configuration
All settings in header CONFIG block:
Spreadsheet Links
Source Sheet (US Real Payments):

Spreadsheet ID: YOUR_SHEET_ID
Link: US Real Payments
Tab: "OnDemand"

Destination Sheet (On-Demand Move-Outs):

Spreadsheet ID: YOUR_SHEET_ID
Link: On-Demand Move-Outs
Tabs: "Dropped" and "Dropped Relo/App"

Sheet Names

DROP_SOURCE_SHEET_NAME: "OnDemand"
DROP_DEST_DROPPED: "Dropped"
DROP_DEST_RELOAPP: "Dropped Relo/App"

Column Headers

DROP_HEADER_CITY_PO: "City-PO"
DROP_HEADER_STATUS: "Status"
DROP_HEADER_TYPE: "Type"
DROP_HEADER_AUTOPAY_REVIEW: "AutoPay Setup until / Review Date"

Cleanup Tuning

DROP_CLEANUP_CHUNK_SIZE: 75 rows per batch
DROP_CLEANUP_MAX_RUNTIME_MS: 4 minutes per pass
DROP_CLEANUP_MAX_PASSES: 5 total attempts
DROP_RECENT_EDIT_WINDOW_MS: 60 seconds protection

Timing

DROP_TZ: "America/Sao_Paulo" (BRT)
Job 1: Daily at 00:00
Job 2: Daily at 05:00, 05:30, 06:00, 06:30, 07:00

Troubleshooting
Common Issues
Units not transferring:

Check email log for exception reasons
Verify "Payment set in..." / Month-Year columns
Check AutoPay Review Date values
Confirm Status = "Dropped"

Cleanup not completing:

Check if units being edited during cleanup window
Review per-pass statistics in email
Verify no manual deletions occurring simultaneously
Consider increasing DROP_CLEANUP_MAX_PASSES if needed

Duplicate entries in Move-Outs:

Should not happen (duplicate check exists)
If occurs, check for race conditions
Review lock acquisition logs

Email not received:

Verify recipient addresses in DROP_LOG_RECIPIENTS
Check Gmail quota (GmailApp daily limits)
Review script execution logs for errors

Debug Mode
Add logging to investigate issues:
javascript// Add to beginning of functions
Logger.log('Starting Job X at ' + new Date());

// Check state values
Logger.log('Queue size: ' + drop_getDeleteQueue_().length);
Logger.log('State: ' + JSON.stringify(drop_getCleanupState_()));
Impact & Benefits

# Quantifiable Improvements

100% elimination of manual transfer operations
60-second protection against accidental deletions
5-pass retry logic ensures 99%+ cleanup success
Real-time notifications to all stakeholders
Complete audit trail for compliance

# Process Benefits

Faster move-out closures
Reduced human error
Consistent data across systems
Automatic categorization by unit type
Intelligent defaults for Relo/App units

# Operational Benefits

No more "missed" dropped units
Clear exception handling and reporting
Safe cleanup with edit protection
Resilient to timeouts and interruptions
Comprehensive logging for troubleshooting

# Dependencies
Google Apps Script Services

SpreadsheetApp (sheet operations)
GmailApp (email notifications)
PropertiesService (state persistence)
ScriptApp (trigger management)
LockService (concurrency control)
Utilities (date formatting, sleep)

# Permissions Required

Read/write access to US Real Payments
Read/write access to On-Demand Move-Outs
Send email as user
Manage script triggers

# Maintenance Notes

Weekly Checks
Review email logs for unusual patterns
Monitor queue sizes (should be 0 by 07:00 daily)
Check for persistent exceptions

# When Modifying

Test in sandbox environment first
Never modify state keys during active cleanup
Clear state/queue after major changes
Notify stakeholders of maintenance windows

# Support
For issues, questions, or enhancements:

Primary Contact: you@example.com
Finance Team: manager@example.com

# Version: 9 (Production)
Last Updated: January 2026
Author: Mariana Harouche
Status: Active (Daily execution)
