# Project Map

This document connects the historical production implementations in this repository with the sanitized, generalized, or standalone versions published elsewhere in the portfolio.

The mapping records project lineage. It does not mean that both versions must remain byte-for-byte identical: the files in `On-Production` preserve historical production context, while the destination repositories are the canonical locations for reusable portfolio versions.

## Production systems and curated versions

| Historical production project | Curated portfolio destination | Relationship |
| --- | --- | --- |
| [`apps-script/Log-Control`](./apps-script/Log-Control) | [`Automation-Systems/Log-Control`](https://github.com/MHarouche/Automation-Systems/tree/main/Log-Control) | Shared logging implementation; core source files are identical. |
| [`apps-script/Move-In-System/Intro-Emails`](./apps-script/Move-In-System/Intro-Emails) | [`Automated-ReachOut`](https://github.com/MHarouche/Automation-Systems/tree/main/Reach-out-systems/Department-Z/Automated-ReachOut) | Sanitized and generalized version of the automated intake and outreach pipeline. |
| [`apps-script/Move-Out-System/Move-outs-reach-out/Core`](./apps-script/Move-Out-System/Move-outs-reach-out/Core) | [`Reach-out-systems/Department X`](https://github.com/MHarouche/Automation-Systems/tree/main/Reach-out-systems/Department%20X) | Sanitized derivative of the scheduled core workflow. |
| [`apps-script/Move-Out-System/Move-outs-reach-out/On-Demand`](./apps-script/Move-Out-System/Move-outs-reach-out/On-Demand) | [`Reach-out-systems/Department Y`](https://github.com/MHarouche/Automation-Systems/tree/main/Reach-out-systems/Department%20Y) | Sanitized derivative of the initial, follow-up, and reminder/refund stages. |
| [`apps-script/Insurance-Fees`](./apps-script/Insurance-Fees) | [`tax-reduction-system`](https://github.com/MHarouche/Automation-Systems/tree/main/Reach-out-systems/tax-reduction-system) | Generalized outreach, audit, contact-import, and payment-import workflow. |
| [`apps-script/Renewals`](./apps-script/Renewals) | [`contract-renew-system`](https://github.com/MHarouche/Automation-Systems/tree/main/Reach-out-systems/contract-renew-system) | Sanitized contract-renewal follow-up automation. |
| [`apps-script/email-routers`](./apps-script/email-routers) | [`Email-Routers`](https://github.com/MHarouche/Email-Routers) | Production routing implementations converted into reusable, privacy-safe templates. |
| [`SQL`](./SQL) | [`SQL`](https://github.com/MHarouche/SQL) | Queries extracted into a dedicated sanitized SQL portfolio. |
| [`web-tools/rent-pro-rata-calculator`](./web-tools/rent-pro-rata-calculator) | [`real-estate-pro-rata-calculator`](https://github.com/MHarouche/real-estate-pro-rata-calculator) | Standalone web version of the production calculator. |

## Projects currently preserved only in this snapshot

These projects do not currently have a direct, dedicated sanitized destination:

- [`Move-In-System/RE Move-In Alert`](./apps-script/Move-In-System/RE%20Move-In%20Alert)
- [`Move-Out-System/Auto settlement`](./apps-script/Move-Out-System/Auto%20settlement)
- [`Move-Out-System/Dropped-to-MOS`](./apps-script/Move-Out-System/Dropped-to-MOS)
- [`Move-Out-System/Move-out Panel`](./apps-script/Move-Out-System/Move-out%20Panel)
- [`Move-Out-System/autofill`](./apps-script/Move-Out-System/autofill)
- [`audit-automation`](./apps-script/audit-automation)
- [`matching-tool`](./apps-script/matching-tool)

They remain here because this repository's purpose is to preserve the scope of the production automation portfolio rather than force every historical system into a reusable template.

## Canonical-source policy

- Use this repository when reviewing the historical production portfolio and original project context.
- Use the linked destination repository when reviewing or updating a reusable, sanitized, or standalone version.
- Do not automatically synchronize changes in either direction. Differences may be intentional because production-specific behavior was removed or generalized.
- When publishing another curated version, add it to this map instead of duplicating the same project into multiple active repositories without documentation.
