# Ireland Jobs & Pay Monitor

Interactive case study by Anissa Tri Lahitani. It asks a labour-market question that matters in Ireland: after 2019, which sectors recovered jobs while real weekly pay still lagged?

Run `node serve.js` and visit http://localhost:5178/. Opening `index.html` directly still shows the saved extract.

## What it shows

- National employment, weekly earnings and real weekly pay
- A recovery map of 16 NACE sectors against the 2019Q4 baseline
- Sector detail, a trend since 2008, and a sortable table
- Methods, sources and limits for a hiring manager who wants to check the work

A sector is **lagging** when employment is above 2019Q4 and real weekly pay is still below it. The lagging list is recalculated from the latest CSO release, so it can change when new figures arrive.

## Data

| Series | Source | Cadence |
| --- | --- | --- |
| Employment, weekly earnings, hours | [CSO EHQ03](https://data.cso.ie/table/EHQ03) | Quarterly |
| Consumer Price Index, all items | [CSO CPM20](https://data.cso.ie/table/CPM20) | Monthly |

Licence: Creative Commons Attribution 4.0.

Real weekly pay = average weekly earnings × (CPI in 2019Q4 ÷ CPI in that quarter), expressed in 2019Q4 euro. The pay comparison uses the latest quarter that has both labour data and a complete CPI quarter.

These official series are not tick-by-tick. Labour is published quarterly and CPI monthly. The monitor checks CSO every 5 minutes, and the stamp shows when the last check ran. Figures change when CSO publishes a new release.

## Live refresh

`serve.js` exposes `/api/monitor`. That route fetches EHQ03 and CPM20 from the CSO PxStat API, rebuilds the monitor payload, and caches it for 10 minutes. The page loads the saved extract first, then replaces it with the live payload.

If CSO cannot be reached, the last successful live cache is used. If there is no cache, the saved extract in `data.js` stays on screen.

## Saved extract

`data.js` is a fallback prepared from earlier CSV downloads. To rebuild that file:

1. Download EHQ03 and the CPI table from CSO as CSV.
2. Save them here as `ehq03.csv` and `cpm01.csv`.
3. Run `python prepare_data.py`. That rewrites `data.js`.

## Files

- `index.html`, `styles.css`, `app.js` — the monitor
- `data.js` — saved CSO extract used as fallback
- `live.js` — live CSO fetch, parse and cache
- `serve.js` — local server and CSO proxy
- `prepare_data.py` — tidy script for the saved extract
