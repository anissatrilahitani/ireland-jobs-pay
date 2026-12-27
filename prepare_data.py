"""Tidy CSO EHQ03 and CPM01 into a compact dashboard payload."""
from __future__ import annotations

import csv
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
EHQ = ROOT / "ehq03.csv"
CPI = ROOT / "cpm01.csv"
OUT = ROOT / "data.js"

KEEP_STATS = {
    "Employment": "jobs",
    "Average Weekly Earnings": "weekly",
    "Average Hourly Earnings": "hourly",
    "Average Weekly Paid Hours": "hours",
}

SHORT = {
    "-": "All sectors",
    "B": "Mining",
    "C": "Manufacturing",
    "F": "Construction",
    "G": "Wholesale & retail",
    "H": "Transport",
    "I": "Accommodation & food",
    "J": "ICT",
    "K": "Finance & insurance",
    "L": "Real estate",
    "M": "Professional services",
    "N": "Admin & support",
    "O": "Public administration",
    "P": "Education",
    "Q": "Health & social work",
    "R": "Arts & recreation",
    "S": "Other services",
}

SKIP_SECTORS = {"Y0900", "Y1900", "Y3500", "Y7400"}


def quarter_months(label: str) -> list[str]:
    year, q = int(label[:4]), int(label[-1])
    start = (q - 1) * 3 + 1
    return [f"{year}{m:02d}" for m in range(start, start + 3)]


def load_cpi() -> dict[str, float]:
    monthly: dict[str, float] = {}
    with CPI.open(encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            if row["STATISTIC"] != "CPM01C08":
                continue
            if row["Commodity Group"] != "All items":
                continue
            if not row["VALUE"]:
                continue
            monthly[row["TLIST(M1)"]] = float(row["VALUE"])
    return monthly


def quarterly_cpi(monthly: dict[str, float], quarters: list[str]) -> dict[str, float | None]:
    out: dict[str, float | None] = {}
    for q in quarters:
        vals = [monthly[m] for m in quarter_months(q) if m in monthly]
        out[q] = round(sum(vals) / len(vals), 3) if len(vals) == 3 else None
    return out


def main() -> None:
    monthly = load_cpi()
    series: dict[str, dict[str, dict[str, list]]] = defaultdict(lambda: defaultdict(dict))
    labels: dict[str, str] = {}
    quarters: list[str] = []
    seen_q: set[str] = set()

    with EHQ.open(encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            if row["Type of Employee"] != "All employees":
                continue
            code = row["C02665V03225"]
            if code in SKIP_SECTORS:
                continue
            stat = KEEP_STATS.get(row["Statistic Label"])
            if not stat:
                continue
            q = row["Quarter"]
            if q not in seen_q:
                seen_q.add(q)
                quarters.append(q)
            labels[code] = row["Economic Sector NACE Rev 2"]
            value = row["VALUE"].strip()
            series[code][stat][q] = float(value) if value else None

    quarters = sorted(set(quarters), key=lambda x: (int(x[:4]), int(x[-1])))
    cpi_q = quarterly_cpi(monthly, quarters)
    base_q = "2019Q4"
    latest = quarters[-1]
    latest_real = next(q for q in reversed(quarters) if cpi_q[q] is not None)
    base_cpi = cpi_q[base_q]

    sectors = []
    for code, stats in series.items():
        packed = {"id": code, "name": labels[code], "short": SHORT.get(code, labels[code])}
        for key in ("jobs", "weekly", "hourly", "hours"):
            packed[key] = [stats.get(key, {}).get(q) for q in quarters]
        real = []
        for i, q in enumerate(quarters):
            nom = packed["weekly"][i]
            cpi = cpi_q[q]
            if nom is None or cpi is None or not base_cpi:
                real.append(None)
            else:
                real.append(round(nom * (base_cpi / cpi), 2))
        packed["realWeekly"] = real
        sectors.append(packed)

    sectors.sort(key=lambda s: (s["id"] != "-", s["short"]))

    def idx(q: str) -> int:
        return quarters.index(q)

    i_base = idx(base_q)
    i_now = idx(latest)
    i_real = idx(latest_real)
    findings = []
    for s in sectors:
        if s["id"] == "-":
            continue
        jobs0, jobs1 = s["jobs"][i_base], s["jobs"][i_real]
        pay0, pay1 = s["realWeekly"][i_base], s["realWeekly"][i_real]
        if None in (jobs0, jobs1, pay0, pay1) or jobs0 == 0 or pay0 == 0:
            continue
        job_chg = (jobs1 / jobs0 - 1) * 100
        pay_chg = (pay1 / pay0 - 1) * 100
        findings.append(
            {
                "id": s["id"],
                "short": s["short"],
                "jobChg": round(job_chg, 1),
                "payChg": round(pay_chg, 1),
                "jobsNow": jobs1,
                "weeklyNow": s["weekly"][i_real],
                "realNow": pay1,
                "jobsLatest": s["jobs"][i_now],
                "weeklyLatest": s["weekly"][i_now],
            }
        )

    recovered_jobs_lagging_pay = [
        f for f in findings if f["jobChg"] > 0 and f["payChg"] < 0
    ]
    recovered_jobs_lagging_pay.sort(key=lambda f: f["payChg"])

    payload = {
        "source": {
            "labour": "CSO EHQ03, Earnings Hours and Employment Costs Survey",
            "prices": "CSO CPM01, Consumer Price Index, all items, base Dec 2023=100",
            "licence": "Creative Commons Attribution 4.0",
            "labourUrl": "https://data.cso.ie/table/EHQ03",
            "pricesUrl": "https://data.cso.ie/table/CPM01",
        },
        "baseline": base_q,
        "latest": latest,
        "latestReal": latest_real,
        "quarters": quarters,
        "cpi": [cpi_q[q] for q in quarters],
        "sectors": sectors,
        "findings": findings,
        "lagging": recovered_jobs_lagging_pay,
    }

    OUT.write_text(
        "window.MONITOR = " + json.dumps(payload, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    print(f"wrote {OUT} quarters={len(quarters)} latest={latest} latestReal={latest_real} sectors={len(sectors)}")
    print("lagging sectors:")
    for row in recovered_jobs_lagging_pay:
        print(f"  {row['short']}: jobs {row['jobChg']:+.1f}%  real pay {row['payChg']:+.1f}%")
    print("all findings:")
    for row in sorted(findings, key=lambda f: f["payChg"]):
        print(f"  {row['short']}: jobs {row['jobChg']:+.1f}%  real pay {row['payChg']:+.1f}%")
    all_s = next(s for s in sectors if s["id"] == "-")
    print(
        "all sectors latest",
        latest,
        "jobs",
        all_s["jobs"][i_now],
        "weekly",
        all_s["weekly"][i_now],
        "real",
        all_s["realWeekly"][i_real],
        "at",
        latest_real,
    )
    print(
        "all vs 2019Q4 jobs",
        round((all_s["jobs"][i_real] / all_s["jobs"][i_base] - 1) * 100, 1),
        "real pay",
        round((all_s["realWeekly"][i_real] / all_s["realWeekly"][i_base] - 1) * 100, 1),
        "jobs latest vs base",
        round((all_s["jobs"][i_now] / all_s["jobs"][i_base] - 1) * 100, 1),
    )


if __name__ == "__main__":
    main()
