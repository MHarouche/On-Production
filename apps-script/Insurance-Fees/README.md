# Insurance Fees

Google Apps Script workflow for auditing insurance data, importing supporting datasets, and sending grouped insurance-fee outreach.

## Files

| File | Responsibility |
| --- | --- |
| `src/InsuranceEmailSender.gs` | Builds, previews, sends, and logs grouped insurance-fee emails for CORE and On-Demand portfolios. |
| `src/InsuranceContactsImport.gs` | Imports the latest contact datasets and refreshes the contact-email table. |
| `src/RentPaymentsImport.gs` | Refreshes the US rent-payments data used by the workflow. |
| `src/InsuranceDataAudit.gs` | Repairs the Drive Data table, appends the newest certificate folder, reports issues, and maintains ingestion triggers. |

## Data ingestion

The InsurerA-to-Google-Drive ingestion step is operated through Claude MCP. These scripts begin after the source documents are available in Drive: they normalize metadata, reconcile units and property codes, and prepare the email workflow.

## Safety

- Preview and dry-run functions should be executed before real sends.
- Webhooks belong in Script Properties.
- Review spreadsheet, Drive-folder, sender, and recipient configuration before installing triggers.
- Use the provided trigger-removal helpers for rollback.
