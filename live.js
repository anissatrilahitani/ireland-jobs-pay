// Fetch the latest published CSO tables and rebuild the monitor payload.
const fs = require('fs')
const path = require('path')

const CACHE = path.join(__dirname, 'cache', 'monitor.json')
const TTL_MS = 10 * 60 * 1000
const LABOUR_URL = 'https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/EHQ03/JSON-stat/2.0/en'
const CPI_URL = 'https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/CPM20/JSON-stat/2.0/en'

const KEEP_STATS = {
  EHQ03C01: 'jobs',
  EHQ03C02: 'weekly',
  EHQ03C03: 'hourly',
  EHQ03C05: 'hours'
}

const SHORT = {
  '-': 'All sectors',
  B: 'Mining',
  C: 'Manufacturing',
  F: 'Construction',
  G: 'Wholesale & retail',
  H: 'Transport',
  I: 'Accommodation & food',
  J: 'ICT',
  K: 'Finance & insurance',
  L: 'Real estate',
  M: 'Professional services',
  N: 'Admin & support',
  O: 'Public administration',
  P: 'Education',
  Q: 'Health & social work',
  R: 'Arts & recreation',
  S: 'Other services'
}

const SKIP_SECTORS = new Set(['Y0900', 'Y1900', 'Y3500', 'Y7400'])

function keys(dim) {
  const idx = dim.category.index
  if (Array.isArray(idx)) return idx
  return Object.keys(idx).sort((a, b) => idx[a] - idx[b])
}

function positions(dim) {
  const map = {}
  keys(dim).forEach((key, i) => { map[key] = i })
  return map
}

function indexer(dataset) {
  const maps = dataset.id.map((id) => positions(dataset.dimension[id]))
  return (coords) => {
    let idx = 0
    for (let i = 0; i < dataset.id.length; i++) {
      const pos = maps[i][coords[i]]
      if (pos == null) return null
      idx = idx * dataset.size[i] + pos
    }
    const raw = dataset.value
    const value = Array.isArray(raw) ? raw[idx] : raw[idx] ?? raw[String(idx)]
    return value == null || Number.isNaN(value) ? null : value
  }
}

function quarterLabel(code) {
  return `${code.slice(0, 4)}Q${code.slice(4)}`
}

function quarterMonths(label) {
  const year = Number(label.slice(0, 4))
  const q = Number(label.slice(-1))
  const start = (q - 1) * 3 + 1
  return [0, 1, 2].map((i) => `${year}${String(start + i).padStart(2, '0')}`)
}

function monthLabel(code) {
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  return `${months[Number(code.slice(4)) - 1]} ${code.slice(0, 4)}`
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`${url} returned ${res.status}`)
  return res.json()
}

function buildPayload(labour, prices) {
  const labourValue = indexer(labour)
  const priceValue = indexer(prices)
  const quarterCodes = keys(labour.dimension['TLIST(Q1)'])
  const quarters = quarterCodes.map(quarterLabel)
  const sectorDim = labour.dimension.C02665V03225
  const sectorCodes = keys(sectorDim).filter((code) => !SKIP_SECTORS.has(code) && SHORT[code])
  const months = keys(prices.dimension['TLIST(M1)'])
  const monthly = {}
  for (const month of months) {
    const value = priceValue(['CPM20C06', month, 'CP00'])
    if (value != null) monthly[month] = value
  }
  const cpi = quarters.map((quarter) => {
    const vals = quarterMonths(quarter).map((month) => monthly[month]).filter((v) => v != null)
    return vals.length === 3 ? Math.round((vals.reduce((a, b) => a + b, 0) / 3) * 1000) / 1000 : null
  })
  const baseline = '2019Q4'
  const latest = quarters[quarters.length - 1]
  const latestReal = [...quarters].reverse().find((quarter, i) => cpi[quarters.length - 1 - i] != null)
  const baseCpi = cpi[quarters.indexOf(baseline)]
  const latestCpiMonth = months.filter((month) => monthly[month] != null).slice(-1)[0]

  const sectors = sectorCodes.map((code) => {
    const packed = {
      id: code,
      name: sectorDim.category.label[code],
      short: SHORT[code]
    }
    for (const [stat, key] of Object.entries(KEEP_STATS)) {
      packed[key] = quarterCodes.map((q) => labourValue([stat, q, code, '-']))
    }
    packed.realWeekly = packed.weekly.map((nom, i) => {
      if (nom == null || cpi[i] == null || !baseCpi) return null
      return Math.round(nom * (baseCpi / cpi[i]) * 100) / 100
    })
    return packed
  })
  sectors.sort((a, b) => (a.id === '-' ? -1 : b.id === '-' ? 1 : a.short.localeCompare(b.short)))

  const iBase = quarters.indexOf(baseline)
  const iNow = quarters.indexOf(latest)
  const iReal = quarters.indexOf(latestReal)
  const findings = []
  for (const sector of sectors) {
    if (sector.id === '-') continue
    const jobs0 = sector.jobs[iBase]
    const jobs1 = sector.jobs[iReal]
    const pay0 = sector.realWeekly[iBase]
    const pay1 = sector.realWeekly[iReal]
    if ([jobs0, jobs1, pay0, pay1].some((v) => v == null) || jobs0 === 0 || pay0 === 0) continue
    findings.push({
      id: sector.id,
      short: sector.short,
      jobChg: Math.round((jobs1 / jobs0 - 1) * 1000) / 10,
      payChg: Math.round((pay1 / pay0 - 1) * 1000) / 10,
      jobsNow: jobs1,
      weeklyNow: sector.weekly[iReal],
      realNow: pay1,
      jobsLatest: sector.jobs[iNow],
      weeklyLatest: sector.weekly[iNow]
    })
  }
  const lagging = findings.filter((f) => f.jobChg > 0 && f.payChg < 0).sort((a, b) => a.payChg - b.payChg)

  return {
    source: {
      labour: 'CSO EHQ03, Earnings Hours and Employment Costs Survey',
      prices: 'CSO CPM20, Consumer Price Index, all items, base Dec 2023=100',
      licence: 'Creative Commons Attribution 4.0',
      labourUrl: 'https://data.cso.ie/table/EHQ03',
      pricesUrl: 'https://data.cso.ie/table/CPM20',
      labourUpdated: labour.updated,
      pricesUpdated: prices.updated
    },
    live: true,
    fetchedAt: new Date().toISOString(),
    baseline,
    latest,
    latestReal,
    latestCpiMonth,
    latestCpiLabel: monthLabel(latestCpiMonth),
    quarters,
    cpi,
    sectors,
    findings,
    lagging
  }
}

function readCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE, 'utf8'))
  } catch {
    return null
  }
}

function writeCache(payload) {
  fs.mkdirSync(path.dirname(CACHE), { recursive: true })
  fs.writeFileSync(CACHE, JSON.stringify(payload))
}

async function getMonitor({ refresh = false } = {}) {
  const cached = readCache()
  if (!refresh && cached && Date.now() - Date.parse(cached.fetchedAt) < TTL_MS) {
    return { ...cached, cache: 'hit' }
  }
  try {
    const [labour, prices] = await Promise.all([fetchJson(LABOUR_URL), fetchJson(CPI_URL)])
    const payload = buildPayload(labour, prices)
    writeCache(payload)
    return { ...payload, cache: 'miss' }
  } catch (err) {
    if (cached) return { ...cached, cache: 'stale', liveError: String(err.message || err) }
    throw err
  }
}

module.exports = { getMonitor, buildPayload }
