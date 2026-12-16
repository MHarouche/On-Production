# Audit Automation V32 (Exact Match)

Internal Google Apps Script automation that audits differences between:
- Bank Transaction Data (filtered)
- NY Checks Sheet Data (NY Checks Sheet - from NY admin office)

Sheet link: https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit

## Summary
- Difference = BTR - NY Checks Sheets
- Produces 2 “missing lists” using exact matching on cents (no ABS, no rounding; trunc to 2 decimals), it shows every value missed in both data source sheets.

## Sheets / Tabs
- Input tabs:
  Bank Trasaction Data Source - https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit - USA Tab
  NY Checks Sheet Data Source - https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit - All Tab
- Output tab:
  - Audit - https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit

## Notes
- This script depends on the Matching Tool script logic for the SUM row in NY Checks Sheet Data.

Created by: Mariana Harouche
