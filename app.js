let M = window.MONITOR
const state = { sector: 'F', filter: 'all', sort: 'design', dir: 1, live: 'saved' }
const $ = (id) => document.getElementById(id)
let sectorById = {}
let findingById = {}
let qIndex = {}

function bindData(payload) {
  M = payload
  window.MONITOR = payload
  sectorById = Object.fromEntries(M.sectors.map((s) => [s.id, s]))
  findingById = Object.fromEntries(M.findings.map((f) => [f.id, f]))
  qIndex = Object.fromEntries(M.quarters.map((q, i) => [q, i]))
  if (state.sector !== '-' && !findingById[state.sector]) state.sector = 'F'
}

bindData(window.MONITOR)

function fmtNum(n, d = 0) {
  return n == null ? '—' : n.toLocaleString('en-IE', { maximumFractionDigits: d, minimumFractionDigits: d })
}
function fmtEuro(n) { return n == null ? '—' : '€' + fmtNum(Math.round(n), 0) }
function fmtPct(n) { return n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%' }

function statusOf(f) {
  if (!f) return { key: 'all', label: 'National', short: 'National', tone: 'mix' }
  if (f.jobChg > 0 && f.payChg < 0) return { key: 'lag', label: 'Jobs up, pay down', short: 'Lagging', tone: 'lag' }
  if (f.jobChg > 0 && f.payChg >= 0) return { key: 'both', label: 'Jobs and pay up', short: 'Recovered', tone: 'ok' }
  return { key: 'down', label: 'Jobs down', short: 'Jobs down', tone: 'mix' }
}

function allFinding() {
  const s = sectorById['-']
  const i0 = qIndex[M.baseline]
  const i1 = qIndex[M.latestReal]
  return {
    jobChg: +(((s.jobs[i1] / s.jobs[i0]) - 1) * 100).toFixed(1),
    payChg: +(((s.realWeekly[i1] / s.realWeekly[i0]) - 1) * 100).toFixed(1),
    jobsNow: s.jobs[i1],
    weeklyNow: s.weekly[i1],
    realNow: s.realWeekly[i1]
  }
}

function selectedFinding() {
  return state.sector === '-' ? allFinding() : findingById[state.sector]
}

function designOrder(a, b) {
  const rank = { lag: 0, both: 1, down: 2 }
  const ra = rank[statusOf(a).key]
  const rb = rank[statusOf(b).key]
  if (ra !== rb) return ra - rb
  return a.payChg - b.payChg
}

function joinList(items) {
  if (!items.length) return ''
  if (items.length === 1) return items[0]
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function checkedAt() {
  if (!M.fetchedAt) return ''
  return new Date(M.fetchedAt).toLocaleString('en-IE', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })
}

function renderStamp() {
  const liveLine = state.live === 'live'
    ? `Live from CSO · checked ${checkedAt()}`
    : state.live === 'error'
      ? 'Saved extract · live CSO check failed'
      : 'Checking CSO for a newer release…'
  $('stamp').innerHTML = `Labour ${M.latest} · real pay ${M.latestReal}<br>Baseline ${M.baseline}<br>${liveLine}`
}

function renderLede() {
  const lag = M.lagging.map((x) => x.short.toLowerCase())
  const nat = allFinding()
  const lagText = lag.length
    ? `${M.lagging.length} sector${M.lagging.length === 1 ? '' : 's'} added jobs while real weekly earnings still fell: ${joinList(lag)}.`
    : 'No sector added jobs while real weekly earnings fell.'
  $('lede').textContent = `From ${M.baseline} to ${M.latestReal}, employment across all sectors rose ${nat.jobChg.toFixed(1)}% and real weekly pay rose ${nat.payChg.toFixed(1)}%. ${lagText}`
}

function renderKpis() {
  const s = sectorById['-']
  const iL = qIndex[M.latest]
  const iR = qIndex[M.latestReal]
  const i0 = qIndex[M.baseline]
  const items = [
    ['ok', 'Employment, ' + M.latest, fmtNum(s.jobs[iL]), fmtPct(((s.jobs[iL] / s.jobs[i0]) - 1) * 100) + ' vs ' + M.baseline],
    ['ok', 'Weekly earnings, ' + M.latest, fmtEuro(s.weekly[iL]), fmtPct(((s.weekly[iL] / s.weekly[i0]) - 1) * 100) + ' vs ' + M.baseline],
    ['ok', 'Real weekly pay, ' + M.latestReal, fmtEuro(s.realWeekly[iR]), fmtPct(((s.realWeekly[iR] / s.realWeekly[i0]) - 1) * 100) + ' vs ' + M.baseline],
    ['lag', 'Lagging sectors', String(M.lagging.length), 'Jobs recovered, real pay did not']
  ]
  $('kpis').innerHTML = items.map(([tone, label, value, note]) =>
    `<article class="kpi" data-tone="${tone}"><span class="label">${label}</span><strong>${value}</strong><em>${note}</em></article>`
  ).join('')
}

function visibleFindings() {
  return M.findings.filter((f) => {
    const st = statusOf(f).key
    if (state.filter === 'lag') return st === 'lag'
    if (state.filter === 'both') return st === 'both'
    return true
  })
}

function colorOf(f) {
  const key = statusOf(f).key
  if (key === 'lag') return '#B4233A'
  if (key === 'both') return '#1E5F5A'
  return '#5A6E7A'
}

function renderScatter() {
  const svg = $('scatter')
  const W = 720, H = 340
  const p = { l: 86, r: 30, t: 40, b: 48 }
  const rows = visibleFindings()
  const xs = M.findings.map((f) => f.jobChg)
  const ys = M.findings.map((f) => f.payChg)
  const minX = Math.min(-40, ...xs) - 2
  const maxX = Math.max(40, ...xs) + 2
  const minY = Math.min(-10, ...ys) - 2
  const maxY = Math.max(14, ...ys) + 2
  const x = (v) => p.l + (v - minX) / (maxX - minX) * (W - p.l - p.r)
  const y = (v) => p.t + (maxY - v) / (maxY - minY) * (H - p.t - p.b)
  const xTicks = [-40, -20, 0, 20, 40]
  const yTicks = [10, 0, -10]
  let html = `<rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`
  html += `<line x1="${x(0)}" y1="${p.t}" x2="${x(0)}" y2="${H - p.b}" stroke="#C9D6DC"/>`
  html += `<line x1="${p.l}" y1="${y(0)}" x2="${W - p.r}" y2="${y(0)}" stroke="#C9D6DC"/>`
  html += `<line x1="${p.l}" y1="${H - p.b}" x2="${W - p.r}" y2="${H - p.b}" stroke="#C9D6DC"/>`
  html += `<line x1="${p.l}" y1="${p.t}" x2="${p.l}" y2="${H - p.b}" stroke="#C9D6DC"/>`
  xTicks.forEach((t) => {
    html += `<text x="${x(t)}" y="${H - 18}" text-anchor="middle" font-size="11" fill="#5A6E7A">${t > 0 ? '+' : ''}${t}%</text>`
  })
  yTicks.forEach((t) => {
    html += `<text x="${p.l - 8}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="#5A6E7A">${t > 0 ? '+' : ''}${t}%</text>`
  })
  html += `<text x="${(p.l + W - p.r) / 2}" y="${H - 2}" text-anchor="middle" font-size="12" fill="#5A6E7A">Employment change vs 2019Q4</text>`
  html += `<text x="18" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5A6E7A" transform="rotate(-90 18 ${H / 2})">Real pay change</text>`

  const compact = window.matchMedia('(max-width: 720px)').matches
  const labeled = compact
    ? new Set([state.sector])
    : new Set(['L', 'H', 'F', 'O', 'J', 'B', state.sector])
  rows.forEach((f) => {
    const selected = state.sector === f.id
    const showLabel = selected || labeled.has(f.id)
    const cx = x(f.jobChg)
    const cy = y(f.payChg)
    const place = {
      B: { dx: 10, dy: -8, anchor: 'start' },
      C: { dx: -12, dy: 16, anchor: 'end' },
      J: { dx: -10, dy: -10, anchor: 'end' },
      K: { dx: -12, dy: 4, anchor: 'end' },
      M: { dx: 12, dy: -14, anchor: 'start' },
      O: { dx: -12, dy: -16, anchor: 'end' },
      P: { dx: 12, dy: -8, anchor: 'start' },
      F: { dx: -12, dy: 16, anchor: 'end' },
      H: { dx: 10, dy: 16, anchor: 'start' },
      L: { dx: 10, dy: -10, anchor: 'start' }
    }[f.id] || { dx: cx > W * 0.72 ? -10 : 10, dy: -8, anchor: cx > W * 0.72 ? 'end' : 'start' }
    const tx = cx + place.dx
    const ty = cy + place.dy
    const anchor = place.anchor
    html += `<g class="pt" data-id="${f.id}" tabindex="0" role="button" aria-label="${f.short}: jobs ${fmtPct(f.jobChg)}, real pay ${fmtPct(f.payChg)}">
      <title>${f.short}: jobs ${fmtPct(f.jobChg)}, real pay ${fmtPct(f.payChg)}</title>
      <circle cx="${cx}" cy="${cy}" r="${selected ? 8 : 5.5}" fill="${colorOf(f)}" stroke="${selected ? '#163044' : 'none'}" stroke-width="${selected ? 1.5 : 0}"/>
      ${showLabel ? `<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-size="11" fill="#163044">${f.short === 'Public administration' ? 'Public admin' : f.short}</text>` : ''}
    </g>`
  })
  svg.innerHTML = html
  svg.querySelectorAll('.pt').forEach((g) => {
    g.addEventListener('click', () => selectSector(g.dataset.id))
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        selectSector(g.dataset.id)
      }
    })
  })
}

function renderDetail() {
  const id = state.sector
  const s = sectorById[id]
  const f = selectedFinding()
  const st = statusOf(id === '-' ? null : f)
  const iL = qIndex[M.latest]
  const iR = qIndex[M.latestReal]
  const i0 = qIndex[M.baseline]
  const jobTone = f.jobChg >= 0 ? 'ok' : 'plain'
  const payTone = f.payChg < 0 ? 'lag' : 'ok'
  const copy = id === '-'
    ? 'National figures combine every NACE sector in EHQ03.'
    : st.key === 'lag'
      ? 'This sector hired more people than in 2019Q4, but a typical weekly wage still buys less after inflation.'
      : st.key === 'both'
        ? 'Employment and real weekly pay are both above the 2019Q4 baseline.'
        : 'Employment is still below the 2019Q4 baseline.'
  const why = id === '-'
    ? `National real weekly pay in ${M.latestReal} was ${fmtEuro(s.realWeekly[iR])}, compared with ${fmtEuro(s.realWeekly[i0])} in ${M.baseline}.`
    : `${s.short} is the selected point. Real weekly pay in ${M.latestReal} was ${fmtEuro(s.realWeekly[iR])}, compared with ${fmtEuro(s.realWeekly[i0])} in ${M.baseline}.`
  $('detail').innerHTML = `
    <span class="badge" data-tone="${st.tone}">${st.label}</span>
    <h3>${s.short}</h3>
    <p class="sub">${s.name} · comparison ${M.baseline} to ${M.latestReal}</p>
    <div class="stats">
      <div class="stat" data-tone="plain"><span>Employment, ${M.latestReal}</span><b>${fmtNum(s.jobs[iR])}</b></div>
      <div class="stat" data-tone="${jobTone}"><span>Jobs vs ${M.baseline}</span><b>${fmtPct(f.jobChg)}</b></div>
      <div class="stat" data-tone="plain"><span>Weekly pay, ${M.latestReal}</span><b>${fmtEuro(s.weekly[iR])}</b></div>
      <div class="stat" data-tone="${payTone}"><span>Real pay vs ${M.baseline}</span><b>${fmtPct(f.payChg)}</b></div>
      <div class="stat" data-tone="plain"><span>Employment, ${M.latest}</span><b>${fmtNum(s.jobs[iL])}</b></div>
      <div class="stat" data-tone="plain"><span>Weekly pay, ${M.latest}</span><b>${fmtEuro(s.weekly[iL])}</b></div>
    </div>
    <p class="sub">${copy}</p>
    <div class="note"><b>Why it is selected</b>${why}</div>
  `
}

function renderLagList() {
  $('lagList').innerHTML = M.lagging.map((f) => `
    <button class="mrow" type="button" data-tone="lag" data-id="${f.id}">
      <div>
        <b>${f.short}</b>
        <span class="meta">Jobs ${fmtPct(f.jobChg)} · Real pay ${fmtPct(f.payChg)}</span>
      </div>
      <span class="status"><span class="badge" data-tone="lag">Lagging</span></span>
    </button>
  `).join('')
  $('lagList').querySelectorAll('.mrow').forEach((btn) => btn.addEventListener('click', () => selectSector(btn.dataset.id)))
}

function renderChips() {
  const ids = ['-', ...M.findings.map((f) => f.id)]
  $('sectorChips').innerHTML = ids.map((id) =>
    `<button type="button" class="chip ${state.sector === id ? 'on' : ''}" data-id="${id}" aria-pressed="${state.sector === id}">${sectorById[id].short}</button>`
  ).join('')
  $('sectorChips').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => selectSector(b.dataset.id)))
  $('sectorSelect').innerHTML = ids.map((id) =>
    `<option value="${id}" ${state.sector === id ? 'selected' : ''}>${sectorById[id].short}</option>`
  ).join('')
}

function pathFrom(arr, x, y) {
  return arr.map((v, i) => (v == null ? null : `${i && arr[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).filter(Boolean).join(' ')
}

function renderTrend() {
  const svg = $('trend')
  const s = sectorById[state.sector]
  const i0 = qIndex[M.baseline]
  const jobs = s.jobs.map((v) => (v == null ? null : v / s.jobs[i0] * 100))
  const pay = s.realWeekly.map((v) => (v == null ? null : v / s.realWeekly[i0] * 100))
  const W = 1280, H = 220
  const p = { l: 48, r: 40, t: 24, b: 32 }
  const vals = [...jobs, ...pay].filter((v) => v != null)
  const minY = Math.min(60, ...vals) - 6
  const maxY = Math.max(140, ...vals) + 6
  const x = (i) => p.l + i / (M.quarters.length - 1) * (W - p.l - p.r)
  const y = (v) => p.t + (maxY - v) / (maxY - minY) * (H - p.t - p.b)
  let html = ''
  ;[60, 100, 140].forEach((t) => {
    if (t < minY || t > maxY) return
    html += `<line x1="${p.l}" y1="${y(t)}" x2="${W - p.r}" y2="${y(t)}" stroke="#C9D6DC"/>`
    html += `<text x="8" y="${y(t) + 4}" font-size="11" fill="#5A6E7A">${t}</text>`
  })
  html += `<line x1="${x(i0)}" y1="${p.t}" x2="${x(i0)}" y2="${H - p.b}" stroke="#B4233A" stroke-dasharray="4 4"/>`
  html += `<text x="${x(i0) + 8}" y="${p.t + 12}" font-size="11" fill="#B4233A">${M.baseline}</text>`
  html += `<path d="${pathFrom(jobs, x, y)}" fill="none" stroke="#1E5F5A" stroke-width="2.5"/>`
  html += `<path d="${pathFrom(pay, x, y)}" fill="none" stroke="#B4233A" stroke-width="2.5"/>`
  html += `<text x="${p.l}" y="${H - 8}" font-size="11" fill="#5A6E7A">2008</text>`
  html += `<text x="${x(qIndex['2016Q1'])}" y="${H - 8}" font-size="11" fill="#5A6E7A">2016</text>`
  html += `<text x="${W - p.r - 28}" y="${H - 8}" font-size="11" fill="#5A6E7A">2026</text>`
  svg.innerHTML = html
  $('trendTitle').textContent = `${s.short} since 2008`
  $('trendSub').textContent = `Index, ${M.baseline} = 100. Employment runs to ${M.latest}. Real pay runs to ${M.latestReal}.`
}

function sortedFindings() {
  const rows = [...M.findings]
  if (state.sort === 'design') return rows.sort(designOrder)
  return rows.sort((a, b) => {
    const av = state.sort === 'status' ? statusOf(a).label : a[state.sort]
    const bv = state.sort === 'status' ? statusOf(b).label : b[state.sort]
    return av > bv ? state.dir : av < bv ? -state.dir : 0
  })
}

function renderTable() {
  $('rows').innerHTML = sortedFindings().map((f) => {
    const st = statusOf(f)
    return `<button class="row ${state.sector === f.id ? 'on' : ''}" type="button" data-id="${f.id}" data-tone="${st.tone}">
      <span class="name">${f.short}</span>
      <span class="num">${fmtNum(f.jobsNow)}</span>
      <span class="num">${fmtPct(f.jobChg)}</span>
      <span class="num">${fmtEuro(f.weeklyNow)}</span>
      <span class="num down">${fmtPct(f.payChg)}</span>
      <span class="status"><span class="badge" data-tone="${st.tone}">${st.label}</span></span>
    </button>`
  }).join('')
  $('rows').querySelectorAll('.row').forEach((row) => row.addEventListener('click', () => selectSector(row.dataset.id)))
  const sortNames = {
    short: 'sector',
    jobsNow: 'employment',
    jobChg: 'jobs vs 2019Q4',
    weeklyNow: 'weekly pay',
    realNow: 'real pay',
    status: 'status'
  }
  $('tableHint').textContent = state.sort === 'design'
    ? 'Sorted with lagging sectors first.'
    : `Sorted by ${sortNames[state.sort]}. Click a heading again to reverse.`
}

function downloadCsv() {
  const header = ['sector', 'nace', `employment_${M.latestReal}`, 'jobs_vs_2019Q4_pct', `weekly_pay_${M.latestReal}`, `real_weekly_pay_${M.latestReal}`, 'real_pay_vs_2019Q4_pct', 'status']
  const lines = [header.join(',')]
  sortedFindings().forEach((f) => {
    lines.push([
      `"${f.short}"`,
      f.id,
      f.jobsNow,
      f.jobChg,
      f.weeklyNow,
      f.realNow,
      f.payChg,
      `"${statusOf(f).label}"`
    ].join(','))
  })
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `ireland-jobs-pay-${M.latestReal}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

function selectSector(id) {
  state.sector = id
  history.replaceState(null, '', `#sector=${id}`)
  renderAll()
}

function renderNotes() {
  const tableSub = $('tableSub')
  if (tableSub) tableSub.textContent = `All 16 NACE sectors, ${M.baseline} to ${M.latestReal}. Lagging rows are highlighted. Click a row to inspect the sector.`
  const methodCompare = $('methodCompare')
  if (methodCompare) methodCompare.textContent = `Compare ${M.baseline} with ${M.latestReal}, the latest quarter that has both labour data and CPI. Labour itself runs to ${M.latest}.`
  const methodCpi = $('methodCpi')
  if (methodCpi) {
    methodCpi.textContent = M.latestCpiLabel
      ? `CPI on the live CSO table runs through ${M.latestCpiLabel}. Real-pay comparisons use the latest complete quarter, currently ${M.latestReal}.`
      : `Real-pay comparisons stop at ${M.latestReal}, the latest quarter with both labour data and CPI.`
  }
  const footerSources = $('footerSources')
  if (footerSources) {
    const priceTable = (M.source.pricesUrl || '').includes('CPM20') ? 'CPM20' : 'CPM01'
    footerSources.innerHTML = `Sources: <a href="${M.source.labourUrl}">CSO EHQ03</a> and <a href="${M.source.pricesUrl || 'https://data.cso.ie/table/CPM20'}">CSO ${priceTable}</a>, CC BY 4.0. Real pay uses CPI through ${M.latestCpiLabel || M.latestReal}.`
  }
  const cpiLink = $('cpiLink')
  if (cpiLink && M.source.pricesUrl) {
    const priceTable = M.source.pricesUrl.includes('CPM20') ? 'CPM20' : 'CPM01'
    cpiLink.href = M.source.pricesUrl
    cpiLink.textContent = `CSO ${priceTable}`
  }
  const liveNote = $('liveNote')
  if (liveNote) {
    liveNote.textContent = state.live === 'live'
      ? `This page checks CSO every 5 minutes. Labour is published quarterly and CPI monthly, so the figures change when CSO releases new data, not every second. Last check ${checkedAt()}.`
      : 'Open this monitor through the local server to pull the latest CSO release. The saved extract stays on screen if the live check cannot run.'
  }
}

function renderAll() {
  renderStamp()
  renderLede()
  renderKpis()
  renderScatter()
  renderDetail()
  renderLagList()
  renderChips()
  renderTrend()
  renderTable()
  renderNotes()
}

function monitorApi(force) {
  const path = location.pathname.endsWith('/')
    ? location.pathname
    : location.pathname.replace(/\/[^/]*$/, '/')
  return `${path}api/monitor${force ? '?refresh=1' : ''}`
}

async function refreshLive(force) {
  try {
    const res = await fetch(monitorApi(force), { cache: 'no-store' })
    if (!res.ok) throw new Error('Live CSO request failed')
    const payload = await res.json()
    if (!payload || !payload.sectors) throw new Error('Live CSO payload was empty')
    bindData(payload)
    state.live = 'live'
    renderAll()
  } catch {
    state.live = M.live ? 'live' : 'error'
    renderStamp()
    renderNotes()
  }
}

document.querySelectorAll('[data-filter]').forEach((btn) => btn.addEventListener('click', () => {
  state.filter = btn.dataset.filter
  document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
  renderScatter()
}))
document.querySelectorAll('[data-sort]').forEach((btn) => btn.addEventListener('click', () => {
  const key = btn.dataset.sort
  state.dir = state.sort === key ? -state.dir : 1
  state.sort = key
  renderTable()
}))
$('sectorSelect').addEventListener('change', (e) => selectSector(e.target.value))
$('downloadCsv').addEventListener('click', downloadCsv)
if ($('refreshLive')) $('refreshLive').addEventListener('click', () => refreshLive(true))

const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
if (hash.get('sector') && (hash.get('sector') === '-' || findingById[hash.get('sector')])) {
  state.sector = hash.get('sector')
}

renderAll()
refreshLive(false)
setInterval(() => refreshLive(false), 5 * 60 * 1000)
window.addEventListener('resize', () => renderScatter())
