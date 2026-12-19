# Production Automation Portfolio

This repository is a historical snapshot of automation systems and operational tools that were running in production at a property-management company when I left the organization.

The repository preserves the practical context of the work: scheduled Google Apps Script automations, email and Slack workflows, data-quality controls, SQL utilities, and internal web tools. Production status refers to their historical use at that time; it does not mean these systems are currently operating or maintained here.

## What this repository represents

- Systems that ran automatically in the background through time-driven triggers and operational workflows.
- Production-oriented implementations shaped by real requirements from internal departments and leadership.
- A record of the architecture, organization, and automation work I was responsible for.
- Sanitized source code: company names, people, properties, IDs, email addresses, and internal systems have been replaced with generic placeholders.

## Repository areas

| Area | Contents |
| --- | --- |
| `apps-script/` | Google Sheets, Gmail, Slack, outreach, audit, matching, logging, move-in, move-out, renewal, and routing automations. |
| `SQL/` | Data-freshness monitoring, load analysis, and source-reconciliation queries. |
| `web-tools/` | Lightweight operational tools built with HTML, CSS, and JavaScript. |

## Curated portfolio versions

Some systems in this historical snapshot were later generalized, reorganized, or extracted into focused repositories:

- [Automation-Systems](https://github.com/MHarouche/Automation-Systems) — curated and reusable automation examples.
- [Email-Routers](https://github.com/MHarouche/Email-Routers) — reusable, privacy-safe routing templates.
- [SQL](https://github.com/MHarouche/SQL) — sanitized warehouse-query examples.
- [real-estate-pro-rata-calculator](https://github.com/MHarouche/real-estate-pro-rata-calculator) — standalone version of the rent calculator.

See [PROJECT_MAP.md](./PROJECT_MAP.md) for the relationship between the historical production projects and their curated portfolio versions.

## Authorship and development context

I was responsible for the system architecture, automation design, business-rule translation, and overall organization of these projects. Code implementation was supported by AI development tools, including OpenAI Codex and Claude. Requirements and operational rules were supplied by the relevant internal departments and leadership teams.

## Status

This repository is preserved as a historical production portfolio. It is not intended to be the canonical source for the reusable versions of these projects, and changes from the curated repositories are not automatically synchronized back into this snapshot.

## Author

**Mariana Harouche**  
Automations Specialist / DevOps
