/* 通达信选股面板 —— 纯前端，无构建步骤、无外部资源依赖 */
;(() => {
  'use strict'

  const LS = 'dsh-tdx-screen:cfg:v1'
  const SHORT = { b1: 'B1', b1_pullback: 'B1回', b1_vol: 'B1量', b1_shrink: 'B1缩', b2: 'B2', brick: '砖型' }
  const FAMILY_ORDER = ['B1', 'B2', '砖型图']

  const $ = (id) => document.getElementById(id)
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const isNum = (v) => Number.isFinite(v)
  const fmt = (v, d = 2) => (isNum(v) ? v.toFixed(d) : '—')
  // PE/PB 这类指标在库里用 NULL 表示亏损或缺失，0 不是有效值，一律显示成「—」
  const fmtPos = (v, d = 2) => (isNum(v) && v > 0 ? v.toFixed(d) : '—')
  const fmtInt = (v) => (isNum(v) ? Math.round(v).toLocaleString('en-US') : '—')
  const signCls = (v) => (isNum(v) ? (v > 0 ? 'up' : v < 0 ? 'down' : 'dim') : 'dim')
  const pct = (v) => (isNum(v) ? `${v > 0 ? '+' : ''}${v.toFixed(2)}%` : '—')

  const state = {
    meta: null,
    result: null,
    rows: [],
    sort: { key: 'rank', dir: 1 },
    filterStrategy: '',
    detailCode: '',
    selected: new Set(),
    busy: false,
  }

  // ---------------------------------------------------------------- config
  function defaultConfig() {
    return {
      strategies: ['b1', 'b1_pullback', 'b1_vol', 'b1_shrink', 'b2', 'brick'],
      endDate: '',
      lookback: 200,
      excludeSt: true,
      excludeBj: true,
      requireLatest: true,
      aboveKx: false,
      minAmount: 0,
      minMv: 0,
      maxMv: 0,
      maxDrop: 0,
      maxAmp: 0,
      params: { jMax: 13, volRatio: 3.5, b2MinPct: 3.95, b2JMax: 55, shrinkMaxAmp: 4, shrinkMinPct: -2, shrinkMaxPct: 1.8, brickRatio: 0.6667 },
    }
  }

  function loadConfig() {
    const base = defaultConfig()
    try {
      const raw = JSON.parse(localStorage.getItem(LS) || 'null')
      if (!raw || typeof raw !== 'object') return base
      const cfg = { ...base, ...raw, params: { ...base.params, ...(raw.params || {}) } }
      if (!Array.isArray(cfg.strategies) || !cfg.strategies.length) cfg.strategies = base.strategies.slice()
      return cfg
    } catch {
      return base
    }
  }

  function saveConfig() {
    try {
      localStorage.setItem(LS, JSON.stringify(readConfig()))
    } catch {
      /* 忽略配额错误 */
    }
  }

  function readConfig() {
    const params = {}
    for (const key of Object.keys(defaultConfig().params)) {
      const el = $('p_' + key)
      if (el) {
        const v = Number(el.value)
        if (Number.isFinite(v)) params[key] = v
      }
    }
    return {
      strategies: [...state.selected],
      endDate: $('endDate').value || '',
      lookback: Number($('lookback').value) || 200,
      excludeSt: $('excludeSt').checked,
      excludeBj: $('excludeBj').checked,
      requireLatest: $('requireLatest').checked,
      aboveKx: $('aboveKx').checked,
      minAmount: Number($('minAmount').value) || 0,
      minMv: Number($('minMv').value) || 0,
      maxMv: Number($('maxMv').value) || 0,
      maxDrop: Number($('maxDrop').value) || 0,
      maxAmp: Number($('maxAmp').value) || 0,
      params,
    }
  }

  function applyConfig(cfg) {
    state.selected = new Set(cfg.strategies)
    if (cfg.endDate) $('endDate').value = toDateInput(cfg.endDate)
    $('lookback').value = String(cfg.lookback || 200)
    $('excludeSt').checked = cfg.excludeSt !== false
    $('excludeBj').checked = cfg.excludeBj !== false
    $('requireLatest').checked = cfg.requireLatest !== false
    $('aboveKx').checked = cfg.aboveKx === true
    $('minAmount').value = String(cfg.minAmount || 0)
    $('minMv').value = String(cfg.minMv || 0)
    $('maxMv').value = String(cfg.maxMv || 0)
    $('maxDrop').value = String(cfg.maxDrop || 0)
    $('maxAmp').value = String(cfg.maxAmp || 0)
    for (const [k, v] of Object.entries(cfg.params || {})) {
      const el = $('p_' + k)
      if (el) el.value = String(v)
    }
  }

  function toDateInput(d) {
    const s = String(d)
    return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : ''
  }

  function toYmd(v) {
    const s = String(v || '').replace(/-/g, '')
    return /^\d{8}$/.test(s) ? s : ''
  }

  // ---------------------------------------------------------------- http
  async function api(path, body) {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    let payload = null
    try {
      payload = await res.json()
    } catch {
      throw new Error(`服务返回了非 JSON 内容（HTTP ${res.status}）`)
    }
    if (!res.ok || payload?.ok === false) throw new Error(payload?.error || `HTTP ${res.status}`)
    return payload
  }

  // ---------------------------------------------------------------- toast
  let toastTimer = null
  function toast(msg) {
    const el = $('toast')
    el.textContent = msg
    el.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      el.hidden = true
    }, 3200)
  }

  // ---------------------------------------------------------------- status
  async function loadStatus() {
    const badge = $('dbBadge')
    try {
      const data = await api('./api/status')
      state.meta = data
      renderStrategyChips(data.strategies)
      const db = data.db || {}
      const last = db.latest || '—'
      const fresh = last && db.adjLatest && last === db.adjLatest
      badge.innerHTML = `<span class="dot ${fresh ? '' : 'warn'}"></span><span>日线库 ${esc(last)} · ${fmtInt(db.latestBars)} 只 · 名录 ${fmtInt(db.universe)}</span>`
      if (!fresh) {
        badge.title = `复权因子最新 ${db.adjLatest || '—'}，与日线不同步，前复权可能有偏差`
      }
      if (!db.cached) badge.title = ''
      return data
    } catch (error) {
      badge.innerHTML = `<span class="dot bad"></span><span>${esc(error.message)}</span>`
      return null
    }
  }

  function renderStrategyChips(list) {
    const box = $('strategyList')
    const groups = new Map()
    // localStorage 里可能残留旧 id（如已并入 b1 的 b1_cross），以服务端清单为准剪掉
    const valid = new Set((list || []).map((s) => s.id))
    if (valid.size) for (const id of [...state.selected]) if (!valid.has(id)) state.selected.delete(id)
    for (const s of list || []) {
      if (!groups.has(s.family)) groups.set(s.family, [])
      groups.get(s.family).push(s)
    }
    const counts = new Map((state.result?.strategies || []).map((s) => [s.id, s.count]))
    const order = [...groups.keys()].sort((a, b) => {
      const ia = FAMILY_ORDER.indexOf(a)
      const ib = FAMILY_ORDER.indexOf(b)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    })
    const html = []
    for (const family of order) {
      for (const s of groups.get(family)) {
        const on = state.selected.has(s.id)
        const n = counts.get(s.id)
        html.push(
          `<button type="button" class="chip${on ? ' on' : ''}" data-id="${esc(s.id)}" title="${esc(s.describe || s.formula || '')}">${esc(SHORT[s.id] || s.name)}${
            n === undefined ? '' : `<span class="num">${n}</span>`
          }</button>`,
        )
      }
    }
    box.innerHTML = html.join('')
  }

  // ---------------------------------------------------------------- run
  function setBusy(on, label) {
    state.busy = on
    const btn = $('runBtn')
    btn.disabled = on
    $('rescanBtn').disabled = on
    $('runBtn').innerHTML = on ? `<span class="spinner"></span>${esc(label || '选股中…')}` : '<span>开始选股</span>'
  }

  async function runScreen(force) {
    if (state.busy) return
    const cfg = readConfig()
    if (!cfg.strategies.length) {
      toast('至少选一个策略')
      return
    }
    const started = Date.now()
    setBusy(true, '选股中 0s')
    const ticker = setInterval(() => {
      const sec = Math.round((Date.now() - started) / 1000)
      const btn = $('runBtn')
      if (btn.firstChild && btn.querySelector('.spinner')) btn.innerHTML = `<span class="spinner"></span>选股中 ${sec}s`
    }, 400)
    try {
      const body = {
        strategies: cfg.strategies.join(','),
        endDate: toYmd(cfg.endDate),
        lookback: cfg.lookback,
        excludeSt: cfg.excludeSt,
        excludeBj: cfg.excludeBj,
        requireLatest: cfg.requireLatest,
        aboveKx: cfg.aboveKx,
        minAmount: cfg.minAmount,
        minMv: cfg.minMv,
        maxMv: cfg.maxMv,
        maxDrop: cfg.maxDrop,
        maxAmp: cfg.maxAmp,
        params: cfg.params,
        refresh: !!force,
      }
      const data = await api('./api/screen', body)
      state.result = data
      state.filterStrategy = ''
      state.sort = { key: 'rank', dir: 1 }
      state.rows = data.rows.slice()
      saveConfig()
      renderAll()
      $('exportBtn').disabled = !data.rows.length
      $('txtBtn').disabled = !data.rows.length
      loadStatus()
      toast(data.hits ? `命中 ${data.hits} 只，用时 ${(data.elapsedMs / 1000).toFixed(1)} s` : '今天没有标的命中')
    } catch (error) {
      toast(`选股失败：${error.message}`)
      renderAll()
    } finally {
      clearInterval(ticker)
      setBusy(false)
    }
  }

  // ---------------------------------------------------------------- render
  function renderAll() {
    renderStats()
    renderMeta()
    renderStrategyChips(state.meta?.strategies || [])
    renderTable()
  }

  function renderStats() {
    const r = state.result
    const box = $('stats')
    if (!r) {
      box.innerHTML = '<div class="stat"><span>选股结果</span></div>'
      return
    }
    const items = [
      ['命中', `${r.hits}`],
      ['扫描', `${r.scanned}/${r.universe}`],
      ['交易日', r.endDate || '—'],
      ['用时', `${(r.elapsedMs / 1000).toFixed(1)}s`],
    ]
    box.innerHTML = items.map(([k, v]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('')
  }

  function renderMeta() {
    const r = state.result
    const box = $('meta')
    if (!r) {
      box.textContent = ''
      return
    }
    const sk = r.skip || {}
    const total = state.rows.length
    const pills = (r.strategies || []).map((s) => {
      const zero = !s.count
      const on = state.filterStrategy === s.id
      return `<button type="button" class="pill${on ? ' on' : ''}${zero ? ' zero' : ''}" ${
        zero ? 'disabled' : `data-filter="${esc(s.id)}"`
      } title="${esc(s.name)}">${esc(SHORT[s.id] || s.id)} ${s.count}</button>`
    })
    const anyFilter = state.filterStrategy ? `<button type="button" class="pill on" data-filter="">全部 ${total}</button>` : ''
    const f = r.filters || {}
    const cond = []
    if (f.minAmount) cond.push(`成交额≥${f.minAmount}亿`)
    if (f.minMv) cond.push(`市值≥${f.minMv}亿`)
    if (f.maxMv) cond.push(`市值≤${f.maxMv}亿`)
    if (f.maxDrop) cond.push(`剔除跌幅≥${f.maxDrop}%`)
    if (f.maxAmp) cond.push(`振幅≤${f.maxAmp}%`)
    if (f.aboveKx) cond.push('收盘>多空线')
    const parts = [
      `<span>窗口 ${esc(r.windowStart || '')}~${esc(r.endDate || '')}（${r.lookback} 根，前复权）</span>`,
      `<span>市值快照 ${esc(r.basicDate || '—')}</span>`,
      `<span>过滤：ST ${sk.st || 0} · 北交所 ${sk.bj || 0} · 停牌 ${sk.stale || 0} · K线不足 ${sk.fewBars || 0} · 复权缺失 ${sk.badAdj || 0}${
        sk.drop ? ` · 跌幅超限 ${sk.drop}` : ''
      }${sk.amp ? ` · 振幅超限 ${sk.amp}` : ''}${sk.kx ? ` · 低于多空线 ${sk.kx}` : ''}</span>`,
    ]
    if (cond.length) parts.push(`<span>条件：${esc(cond.join(' / '))}</span>`)
    box.innerHTML = parts.join('') + (pills.length ? `<span class="dim">·</span>${anyFilter}${pills.join('')}` : '')
  }

  const COLUMNS = [
    { key: 'rank', label: '#', sortable: true, get: (r) => r.rank, cell: (r) => `<span class="dim">${r.rank}</span>` },
    { key: 'code', label: '代码', l: true, sortable: true, get: (r) => r.code, cell: (r) => `<span class="code">${esc(r.code)}</span>` },
    { key: 'name', label: '名称', l: true, sortable: true, get: (r) => r.name, cell: (r) => `<span class="name">${esc(r.name)}</span>` },
    { key: 'industry', label: '行业', l: true, sortable: true, get: (r) => r.industry || '', cell: (r) => `<span class="industry" title="${esc(r.industry || '')}">${esc(r.industry || '—')}</span>` },
    { key: 'close', label: '收盘', sortable: true, get: (r) => r.close, cell: (r) => fmt(r.close) },
    { key: 'pct', label: '涨跌', sortable: true, get: (r) => r.pct, cell: (r) => `<span class="${signCls(r.pct)}">${pct(r.pct)}</span>` },
    { key: 'amp', label: '振幅', sortable: true, get: (r) => r.amp, cell: (r) => `${fmt(r.amp)}%` },
    { key: 'amountYi', label: '成交额亿', sortable: true, get: (r) => r.amountYi, cell: (r) => fmt(r.amountYi) },
    { key: 'turnover', label: '换手%', sortable: true, get: (r) => r.turnover, cell: (r) => fmt(r.turnover) },
    { key: 'volRatio', label: '量比', sortable: true, get: (r) => r.volRatio, cell: (r) => fmt(r.volRatio) },
    { key: 'totalMvYi', label: '市值亿', sortable: true, get: (r) => r.totalMvYi, cell: (r) => fmtInt(r.totalMvYi) },
    { key: 'peTtm', label: 'PE', sortable: true, get: (r) => r.peTtm, cell: (r) => fmtPos(r.peTtm, 1) },
    { key: 'j', label: 'J', sortable: true, get: (r) => r.j, cell: (r) => fmt(r.j, 1) },
    { key: 'brickRatio', label: '红/绿', sortable: true, get: (r) => (isNum(r.brickRatio) ? r.brickRatio : -1), cell: (r) => (isNum(r.brickRatio) ? fmt(r.brickRatio) : '—') },
    { key: 'hits', label: '信号', l: true, sortable: true, get: (r) => r.hits.length, cell: (r) => `<span class="sig">${r.hits.map((h) => `<span class="tag">${esc(SHORT[h] || h)}</span>`).join('')}</span>` },
  ]

  function visibleRows() {
    let rows = state.rows
    if (state.filterStrategy) rows = rows.filter((r) => r.hits.includes(state.filterStrategy))
    const col = COLUMNS.find((c) => c.key === state.sort.key)
    if (!col) return rows
    const dir = state.sort.dir
    return rows.slice().sort((a, b) => {
      const va = col.get(a)
      const vb = col.get(b)
      if (typeof va === 'string' || typeof vb === 'string') {
        return String(va).localeCompare(String(vb), 'zh-CN') * dir
      }
      const na = isNum(va) ? va : -Infinity
      const nb = isNum(vb) ? vb : -Infinity
      return (na - nb) * dir
    })
  }

  function renderTable() {
    const rows = visibleRows()
    const wrap = $('tableWrap')
    const empty = $('empty')
    const table = $('resultTable')
    $('headRow').innerHTML = COLUMNS.map((c) => {
      const sorted = state.sort.key === c.key
      const arrow = sorted ? `<span class="ar">${state.sort.dir > 0 ? '▲' : '▼'}</span>` : ''
      return `<th data-key="${c.key}" class="${c.l ? 'l' : ''}${sorted ? ' sorted' : ''}">${esc(c.label)}${arrow}</th>`
    }).join('')

    if (!rows.length) {
      table.hidden = true
      empty.hidden = false
      empty.querySelector('[data-i18n="emptyTitle"]').textContent = state.result ? '没有符合条件的标的' : '还没有选股结果'
      return
    }
    empty.hidden = true
    table.hidden = false
    $('bodyRows').innerHTML = rows
      .map(
        (r) =>
          `<tr data-code="${esc(r.code)}" class="${state.detailCode === r.code ? 'active' : ''}">${COLUMNS.map(
            (c) => `<td class="${c.l ? 'l' : ''}">${c.cell(r)}</td>`,
          ).join('')}</tr>`,
      )
      .join('')
  }

  // ---------------------------------------------------------------- drawer
  async function openDetail(code) {
    state.detailCode = code
    renderTable()
    const drawer = $('drawer')
    const body = $('drawerBody')
    $('drawerTitle').textContent = code
    body.innerHTML = '<p class="dim">读取中…</p>'
    drawer.hidden = false
    try {
      const cfg = readConfig()
      const d = await api(
        `./api/stock?code=${encodeURIComponent(code)}&endDate=${toYmd(cfg.endDate)}&lookback=${cfg.lookback}&trail=10`,
      )
      renderDetail(d)
      $('drawerTitle').textContent = `${d.code} ${d.name}`
    } catch (error) {
      body.innerHTML = `<p class="dim">读取失败：${esc(error.message)}</p>`
    }
  }

  function renderDetail(d) {
    const q = d.quote || {}
    const m = d.metrics || {}
    const kv = (label, value) => `<div><b>${esc(value)}</b><span>${esc(label)}</span></div>`
    const quoteHtml = [
      kv('收盘', fmt(q.close)),
      kv('涨跌', pct(q.pct)),
      kv('振幅', `${fmt(q.amp)}%`),
      kv('成交额(亿)', fmt(q.amountYi)),
      kv('换手%', fmt(q.turnover)),
      kv('量比', fmt(q.volRatio)),
      kv('总市值(亿)', fmtInt(q.totalMvYi)),
      kv('PE(TTM)', fmtPos(q.peTtm, 1)),
      kv('PB', fmtPos(q.pb, 2)),
    ].join('')
    const indicator = [
      kv('J', fmt(m.j, 1)),
      kv('K', fmt(m.k, 1)),
      kv('D', fmt(m.d, 1)),
      kv('ZXDQ10', fmt(m.zxdq10)),
      kv('ZXDQ13', fmt(m.zxdq13)),
      kv('ZXDKX', fmt(m.zxdkx)),
      kv('DIF', fmt(m.dif, 3)),
      kv('AVGHIGH/LOW', `${fmt(m.volRatio)}×`),
      kv('BRICK', fmt(m.brick, 1)),
    ].join('')

    const cards = (d.strategy || [])
      .map((s) => {
        const checks = s.checks?.length
          ? s.checks
              .map((c) => {
                const v = c.value === null || c.value === undefined ? '—' : isNum(c.value) ? fmt(c.value) : String(c.value)
                return `<li class="${c.ok ? 'ok' : 'no'}"><span>${c.ok ? '✓' : '✕'} ${esc(c.label)}</span><span class="v">${esc(v)} <span class="dim">${esc(c.expect || '')}</span></span></li>`
              })
              .join('')
          : '<li class="dim">K 线不足，未计算</li>'
        return `<div class="card${s.hit ? ' hit' : ''}"><div class="card-head"><span>${esc(s.name)}</span><span>${s.hit ? '✅ 命中' : '—'}</span></div><ul>${checks}</ul><div class="formula">${esc(getFormula(d, s.id) || '')}</div></div>`
      })
      .join('')

    const trail = (d.trail || [])
      .slice(-10)
      .map(
        (t) =>
          `<tr><td>${esc(t.date)}</td><td>${fmt(t.close)}</td><td class="${signCls(t.pct)}">${pct(t.pct)}</td><td>${fmt(t.j, 1)}</td><td>${fmt(t.brick, 1)}</td><td>${t.hits.length ? t.hits.map((h) => `<span class="tag">${esc(SHORT[h] || h)}</span>`).join(' ') : '<span class="dim">—</span>'}</td></tr>`,
      )
      .join('')

    $('drawerBody').innerHTML = `
      <div class="dim" style="margin-bottom:8px">${esc(d.industry || '—')} · ${esc(d.endDate)}${
        d.stale ? ` · ⚠ 最后一根为 ${esc(d.lastBarDate || '')}（停牌）` : ''
      } · ${d.hits?.length ? `命中 ${d.hits.map((h) => esc(SHORT[h] || h)).join(' + ')}` : '五个策略全不命中'}</div>
      <div class="kv">${quoteHtml}</div>
      <h3 style="margin:2px 0 8px;font-size:12px;color:var(--faint)">指标</h3>
      <div class="kv">${indicator}</div>
      <h3 style="margin:14px 0 8px;font-size:12px;color:var(--faint)">逐条检查</h3>
      ${cards}
      <h3 style="margin:14px 0 8px;font-size:12px;color:var(--faint)">近 10 日信号</h3>
      <table class="mini"><thead><tr><th>日期</th><th>收盘</th><th>涨跌</th><th>J</th><th>砖型</th><th>命中</th></tr></thead><tbody>${trail}</tbody></table>
    `
  }

  function getFormula(d, id) {
    const hit = (state.meta?.strategies || []).find((s) => s.id === id)
    return hit?.formula || ''
  }

  // ---------------------------------------------------------------- csv
  function downloadBlob(blob, filename) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }

  /**
   * 同花顺「自选股 → 导入」认的格式：一行一个 6 位代码，UTF-8 无 BOM、CRLF 换行。
   * 不带名称、不带注释、不带市场前缀，任何多余字符都会让同花顺把那一行当无效行。
   */
  function watchlistCodes(rows) {
    const seen = new Set()
    const codes = []
    for (const row of rows) {
      const symbol = String(row.symbol || row.code || '').slice(0, 6)
      if (!/^\d{6}$/.test(symbol) || seen.has(symbol)) continue
      seen.add(symbol)
      codes.push(symbol)
    }
    return codes
  }

  function exportTxt() {
    const rows = visibleRows()
    if (!rows.length) return toast('没有可导出的标的', 'warn')
    const codes = watchlistCodes(rows)
    const day = state.result?.endDate || toYmd($('endDate').value)
    const text = `${codes.join('\r\n')}\r\n`
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `自选股_同花顺_${day}_${codes.length}只.txt`)
    toast(`已导出 ${codes.length} 只 · 同花顺：工具 → 自选股 → 导入自选股`, 'ok')
  }

  function exportCsv() {
    const rows = visibleRows()
    if (!rows.length) return
    const head = ['代码', '名称', '行业', '收盘', '涨跌幅%', '振幅%', '成交额亿', '换手%', '量比', '总市值亿', 'PE_TTM', 'PB', 'J', '砖型', '红绿比', '命中策略', '交易日']
    const lines = rows.map((r) =>
      [
        r.code,
        r.name,
        r.industry || '',
        r.close,
        r.pct,
        r.amp,
        r.amountYi,
        r.turnover,
        r.volRatio,
        r.totalMvYi,
        r.peTtm,
        r.pb,
        r.j,
        r.brick,
        r.brickRatio,
        r.hits.map((h) => SHORT[h] || h).join('+'),
        r.tradeDate || state.result?.endDate || '',
      ]
        .map((v) => {
          const s = v === null || v === undefined ? '' : String(v)
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    const csv = '\ufeff' + head.join(',') + '\n' + lines.join('\n')
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `tdx-screen-${state.result?.endDate || 'export'}.csv`)
    toast(`已导出 ${rows.length} 行`)
  }

  // ---------------------------------------------------------------- events
  function bind() {
    $('strategyList').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip')
      if (!btn) return
      const id = btn.dataset.id
      if (state.selected.has(id)) state.selected.delete(id)
      else state.selected.add(id)
      btn.classList.toggle('on', state.selected.has(id))
      saveConfig()
    })

    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.preset
        const ids = (state.meta?.strategies || []).map((s) => s.id)
        if (mode === 'all') state.selected = new Set(ids)
        if (mode === 'none') state.selected = new Set()
        if (mode === 'b1all') state.selected = new Set(ids.filter((id) => id.startsWith('b1')))
        renderStrategyChips(state.meta?.strategies || [])
        saveConfig()
      })
    })

    $('paramToggle').addEventListener('click', () => {
      const body = $('paramBody')
      const open = body.hidden
      body.hidden = !open
      $('paramToggle').setAttribute('aria-expanded', String(open))
    })

    $('runBtn').addEventListener('click', () => runScreen(false))
    $('rescanBtn').addEventListener('click', () => runScreen(true))
    $('exportBtn').addEventListener('click', exportCsv)
    $('txtBtn').addEventListener('click', exportTxt)

    $('headRow').addEventListener('click', (e) => {
      const th = e.target.closest('th')
      if (!th) return
      const key = th.dataset.key
      if (state.sort.key === key) state.sort.dir *= -1
      else state.sort = { key, dir: key === 'rank' || key === 'code' || key === 'name' || key === 'industry' ? 1 : -1 }
      renderTable()
    })

    $('bodyRows').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-code]')
      if (tr) openDetail(tr.dataset.code)
    })

    $('meta').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-filter]')
      if (!pill) return
      state.filterStrategy = pill.dataset.filter
      renderMeta()
      renderTable()
    })

    $('drawerClose').addEventListener('click', () => {
      $('drawer').hidden = true
      state.detailCode = ''
      renderTable()
    })
    $('drawer').addEventListener('click', (e) => {
      if (e.target === $('drawer')) {
        $('drawer').hidden = true
        state.detailCode = ''
        renderTable()
      }
    })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('drawer').hidden) {
        $('drawer').hidden = true
        state.detailCode = ''
        renderTable()
      }
    })

    for (const el of document.querySelectorAll('.rail-body input, .rail-body select')) {
      el.addEventListener('change', saveConfig)
    }

    // 宿主推送主题/语言
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin) return
      const data = e.data || {}
      if (data.type === 'tdx-screen:scheme' && data.scheme) {
        document.documentElement.dataset.theme = data.scheme === 'dark' ? 'dark' : 'light'
      }
      if (data.type === 'tdx-screen:locale' && data.lang) {
        document.documentElement.lang = data.lang === 'en' ? 'en' : 'zh-CN'
        applyLang(data.lang)
      }
    })

    // 主动向宿主报到，避免错过早期的主题推送
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'tdx-screen:hello' }, location.origin)
    } catch {
      /* 忽略 */
    }
  }

  const I18N = {
    en: {
      title: 'TDX stock screening',
      gStrategy: 'Strategies',
      gBase: 'Basics',
      gFilter: 'Filters',
      gParam: 'Parameters',
      run: 'Run screening',
      rescan: 'Force rescan',
      export: 'Export CSV',
      exportTxt: 'Export TXT',
      emptyTitle: 'No results yet',
      emptyHint: 'Pick strategies and filters on the left, then run. The first scan reads the local database (~8s); repeat runs on the same day hit the in-memory cache.',
      pAll: 'All',
      pB1: 'B1 family only',
      pNone: 'None',
      fDate: 'Trade date',
      fLookback: 'Lookback bars',
      fMinAmount: 'Min turnover (100M)',
      fMinMv: 'Min cap (100M)',
      fMaxMv: 'Max cap (100M)',
      fMaxDrop: 'Drop out >= (%)',
      fMaxAmp: 'Amp <= (%)',
    },
    zh: {},
  }

  const I18N_BAK = new Map()
  function applyLang(lang) {
    const dict = I18N[lang] || {}
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n
      if (!I18N_BAK.has(key)) I18N_BAK.set(key, el.textContent)
      el.textContent = dict[key] || I18N_BAK.get(key) || el.textContent
    })
  }

  // ---------------------------------------------------------------- boot
  async function boot() {
    applyConfig(loadConfig())
    bind()
    setBusy(false)
    renderStats()
    const status = await loadStatus()
    if (status?.db?.latest) {
      $('endDate').max = toDateInput(status.db.latest)
      if (!$('endDate').value) $('endDate').value = toDateInput(status.db.latest)
    }
    const params = new URLSearchParams(location.search)
    if (params.get('run') === '1') {
      params.delete('run')
      const qs = params.toString()
      history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''))
      runScreen(false)
    }
  }

  boot()
})()
