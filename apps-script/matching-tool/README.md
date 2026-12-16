# Security-Deposit-Reconciliation-Tool

*SUM: Automates matching of expected security deposit refunds from US Real payments and On-Demand Move-out sheet against actual received payments from both NY Check Sheet and Bank Transaction Reports (USA and USA_PX tabs, credits only)

Sheet Link: https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit

Version 9.4
   
Purpose:
 * Automates matching of expected security deposit refunds against actual received payments from both NY Check sheet (provided by NY admin office) and Bank Transaction reports.
   
Data Sources:
- Expected refunds and Landlord Building Names: On-Demand Move outs sheet (https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit) (Dropped & Dropped Relo/App tabs) & US Real Payment sheets (https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit) (Dropped-Core tab)
- Received payments: NY Checks sheet (https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit) (all tab) & Bank Transactions Report https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit (USA/USA_PX tabs)

 Matching Logic:
1. By Value: Exact amount matching (independent BTR and NY matches)
2. By Name: Landlord/Building name matching with similarity threshold
3. Main (Combined): Both exact value AND name match required
   
Output Sheets:
- Results by value
- Results by Name  
- Results Values x Names (MAIN)

Features:
- Runs automatically every 3 hours via time-based trigger
- In-place sheet updates to preserve formatting
- Token-based indexing for efficient name matching
- Handles approximate matches with configurable similarity threshold

Created by: Mariana Harouche
