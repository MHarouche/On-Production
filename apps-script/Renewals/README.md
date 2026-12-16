# Renewals

Google Apps Script automation for renewal-offer follow-ups.

`src/RenewalFollowUps.gs` reads the renewal control sheet, resolves the original Gmail conversations, groups units by building, applies timing and reply/bounce safeguards, sends follow-ups in the existing threads, and writes detailed control and execution logs.

## Safe rollout

1. Confirm the configured source tabs, aliases, internal domains, and control columns.
2. Run `dryRunRenewalFollowUps()` and review the preview tab.
3. Use `sendSampleEmailToMe()` and `sendSampleEmailToTeam()` to validate formatting.
4. Keep the kill switch enabled until the preview is approved.
5. Run `installWeeklyTrigger()` only after a successful controlled send.

The workflow uses a send ledger, minimum follow-up intervals, maximum attempts, per-run caps, thread-state checks, and a script lock to reduce duplicate or unsafe outreach.
