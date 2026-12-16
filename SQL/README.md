# SQL

Snowflake queries used by the Move-In automation and its data-freshness controls.

| File | Purpose |
| --- | --- |
| `SNOWFLAKE_LOADS_PER_DAY.sql` | Identifies load timestamp columns and counts table loads by day. |
| `SNOWFLAKE_FRESHNESS_BY_QUESTION.sql` | Maps Metabase questions to source tables and reports source freshness. |
| `SNOWFLAKE_DATA_FRESHNESS_TEMPLATE.sql` | Reusable discovery and freshness-check template. |
| `MB00001_FASTPATH_clean.sql` | Produces the recent accepted-quote fast-path dataset. |
| `MB00001_REPLACEMENT_clean.sql` | Rebuilds the Move-In source dataset by joining bookings, properties, accounts, and quotes. |

Review database, schema, role, and time-window assumptions before running these queries in another environment.
