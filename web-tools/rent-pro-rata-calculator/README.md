# Real Estate Rent Pro-Rata Calculator (Web Tool)

Lightweight web-based calculator used to compute **pro-rata rent values** for **up to three lease periods**, including individual amounts and the **total combined rent**, supporting **28, 29, 30, or 31-day months**.

This tool is intended for **property-management rent and finance workflows** where quick validation of pro-rated rent splits is required, without relying on spreadsheets.

link: https://mharouche.github.io/Real-Estate-Proportional-Rent-Calculator/
---

## Purpose

- Validate **pro-rata rent calculations** for partial-month leases
- Support scenarios with **multiple leases in the same month**
- Reduce manual spreadsheet calculations and human error
- Provide a fast, browser-based reference tool for Ops teams

---

## Key Features

- Supports **28 / 29 / 30 / 31-day months** per lease
- Handles **up to 3 leases simultaneously**
- Optional **exclude end date** logic (applied globally)
- Displays:
  - Per-day reference value
  - Individual lease pro-rata amounts
  - Final combined total
- Multi-currency support (USD / CAD / EUR)
- Export results to **CSV** and **XLSX**
- Fully client-side (no backend, no data persistence)

---

## Tech Stack

- HTML5
- CSS3
- Vanilla JavaScript
- External libraries (client-side only):
  - FileSaver.js (CSV export)
  - ExcelJS (XLSX export)

No frameworks, no build process.

---

## How to Use

1. Open `index.html` in a browser  
   (can be hosted internally or opened locally)
2. Enter:
   - Monthly rent value
   - Lease start and end dates (up to 3 leases)
   - Days in month for each lease (28–31)
3. (Optional) Enable **Exclude end day**
4. Click **Calculate**
5. Review:
   - Individual lease amounts
   - Combined total
6. (Optional) Download results as CSV or XLSX

---

## Calculation Logic (High Level)

- Per-day rent = `monthly rent / days in month`
- Lease amount = `per-day rent × number of billed days`
- Each lease can use a **different month length**
- End date exclusion subtracts one billed day per lease
- Total = sum of all individual lease amounts

All calculations are performed **client-side** in JavaScript.

---

## Versioning

- Calculator Version: v2
- Last Updated: September 2025

Created by: Mariana Harouche
