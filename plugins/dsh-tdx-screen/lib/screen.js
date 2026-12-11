/**
 * 选股编排：过滤器 → 指标 → 策略 → 排序。
 * 窗口内的价格已由 Store.window() 转成前复权，这里不再做复权。
 */

import { isBj, isSt } from './db.js'
import { DEPRECATED_STRATEGIES, STRATEGIES, STRATEGY_IDS, buildContext, evaluateStock, mergeParams, snapshot } from './strategies.js'

const GROUP_ALIAS = {
  b1all: ['b1', 'b1_pullback', 'b1_vol', 'b1_shrink'],
  b1家族: ['b1', 'b1_pullback', 'b1_vol', 'b1_shrink'],
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function normalizeIds(raw) {
  if (raw === undefined || raw === null || raw === '' || raw === 'all') return [...STRATEGY_IDS]
  const list = Array.isArray(raw) ? raw : String(raw).split(/[,+\s]+/)
  const ids = []
  for (const item of list) {
    const id = String(item).trim()
    if (!id) continue
    const target = DEPRECATED_STRATEGIES[id.toLowerCase()] || DEPRECATED_STRATEGIES[id]
    if (target) {
      if (!ids.includes(target)) ids.push(target)
      continue
    }
    const group = GROUP_ALIAS[id.toLowerCase()] || GROUP_ALIAS[id]
    if (group) {
      for (const g of group) if (!ids.includes(g)) ids.push(g)
      continue
    }
    if (STRATEGY_IDS.includes(id) && !ids.includes(id)) ids.push(id)
  }
  return ids.length ? ids : [...STRATEGY_IDS]
}

/**
 * 把「被并入的旧 id」翻译成人话，供工具输出和面板提示用。
 * 不做静默路由：调用方必须能看见自己请求的 b1_cross 已经变成 b1。
 */
export function deprecationNotice(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,+\s]+/)
  const notes = []
  for (const item of list) {
    const id = String(item).trim()
    if (!id) continue
    const target = DEPRECATED_STRATEGIES[id.toLowerCase()] || DEPRECATED_STRATEGIES[id]
    if (!target) continue
    const note = `${id} 已并入 ${target}：13 周期合并为 10 周期，C>ZXDKX 改由过滤器 aboveKx 承担`
    if (!notes.includes(note)) notes.push(note)
  }
  return notes
}

export function parseFilters(raw = {}) {
  const num = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  return {
    excludeSt: raw.excludeSt !== false,
    excludeBj: raw.excludeBj !== false,
    minAmount: Math.max(0, num(raw.minAmount)),
    minMv: Math.max(0, num(raw.minMv)),
    maxMv: Math.max(0, num(raw.maxMv)),
    // maxDrop 是「允许的最大跌幅」的绝对值：maxDrop=7 表示跌了 7% 及以上的剔除掉（保留 pct > -7）
    maxDrop: Math.max(0, num(raw.maxDrop)),
    // maxAmp 是振幅上限（%）：今天振幅超过它的剔除掉。walk-forward 里振幅是唯一三种切法都为正号的维度
    maxAmp: Math.max(0, num(raw.maxAmp)),
    // aboveKx：把原「B1 原始版」的 C>ZXDKX 降级成可选过滤器，默认关（关 = 合并后的核心版）
    aboveKx: raw.aboveKx === true || raw.aboveKx === '1' || raw.aboveKx === 'true',
    minBars: raw.minBars === 0 ? 0 : clamp(Math.round(num(raw.minBars) || 60), 5, 400),
    requireLatest: raw.requireLatest !== false,
    boards: Array.isArray(raw.boards) ? raw.boards.map(String) : [],
  }
}

function resolveCode(universe, raw) {
  const text = String(raw || '').trim().toLowerCase()
  if (!text) return null
  const upper = text.toUpperCase().replace(/^(SH|SZ|BJ)/, '')
  if (universe.has(upper)) return upper
  const digits = upper.replace(/\D/g, '')
  if (digits.length !== 6) return null
  const guess = digits[0] === '6' || digits[0] === '9' ? 'SH' : digits[0] === '0' || digits[0] === '3' ? 'SZ' : 'BJ'
  const candidates = [`${digits}.${guess}`, `${digits}.SZ`, `${digits}.SH`, `${digits}.BJ`]
  for (const c of candidates) if (universe.has(c)) return c
  return null
}

const RATIO_MAX = 60

function rowOf(code, info, bars, ctx, evalRes, snap, basic, endIdx) {
  const idx = bars.c.length - 1
  const amount = bars.amt[idx] || 0
  const vol = bars.v[idx] || 0
  const volPrev = idx > 0 ? bars.v[idx - 1] || 0 : 0
  return {
    code,
    symbol: info.symbol || code.slice(0, 6),
    name: info.name || '',
    industry: info.industry || '',
    market: info.market || '',
    close: Math.round(bars.c[idx] * 100) / 100,
    pct: snap.pct,
    amp: snap.amp,
    vol,
    volRatio: volPrev > 0 ? Math.round((vol / volPrev) * 100) / 100 : null,
    amountYi: Math.round((amount / 100000) * 100) / 100,
    totalMvYi: basic?.totalMv ? Math.round(basic.totalMv / 10000) : null,
    circMvYi: basic?.circMv ? Math.round(basic.circMv / 10000) : null,
    turnover: Number.isFinite(basic?.turnover) ? Math.round(basic.turnover * 100) / 100 : null,
    peTtm: Number.isFinite(basic?.peTtm) ? Math.round(basic.peTtm * 100) / 100 : null,
    pb: Number.isFinite(basic?.pb) ? Math.round(basic.pb * 100) / 100 : null,
    j: snap.j,
    k: snap.k,
    d: snap.d,
    zxdq10: snap.zxdq10,
    zxdq13: snap.zxdq13,
    zxdkx: snap.zxdkx,
    dif: snap.dif,
    volTriple: snap.volRatio,
    avghigh: snap.avgHigh,
    avglow: snap.avgLow,
    brick: snap.brick,
    brickPrev: snap.brickPrev,
    // 绿柱高度 = BRICK[i-2] - BRICK[i-1]，必须为正才有可比性
    brickRatio: (() => {
      if (snap.brick === null || snap.brickPrev === null || snap.brickPrev2 === null) return null
      const green = snap.brickPrev2 - snap.brickPrev
      if (!(green > 0)) return null
      return Math.min(RATIO_MAX, Math.round(((snap.brick - snap.brickPrev) / green) * 100) / 100)
    })(),
    hits: evalRes.hits,
    checks: evalRes.results,
    score: evalRes.score,
    bars: endIdx + 1,
  }
}

/**
 * 全市场扫描。
 * @param {import('./db.js').Store} store
 * @param {object} opts { strategies, endDate, lookback, filters, params, limit }
 */
export async function runScreen(store, opts = {}) {
  const t0 = Date.now()
  const ids = normalizeIds(opts.strategies)
  const params = mergeParams(opts.params)
  const filters = parseFilters(opts.filters)
  const requestedEnd = opts.endDate ? String(opts.endDate).replace(/\D/g, '') : ''
  const endDate = requestedEnd || (await store.latestDate())
  const lookback = clamp(Math.round(Number(opts.lookback) || 200), 120, 400)

  const win = await store.window(endDate, lookback)
  const universe = await store.universe()
  const basic = await basicSnapshotSafe(store, win.end)
  const lastIdx = win.dates.length - 1

  const skip = { noBar: 0, st: 0, bj: 0, fewBars: 0, stale: 0, badAdj: 0, amount: 0, mv: 0, drop: 0, amp: 0, kx: 0, board: 0 }
  const rows = []
  let scanned = 0

  for (const code of win.order) {
    const bars = win.bars.get(code)
    if (!bars || !bars.c.length) {
      skip.noBar += 1
      continue
    }
    const info = universe.get(code) || {}
    if (filters.excludeSt && isSt(info.name)) {
      skip.st += 1
      continue
    }
    if (filters.excludeBj && isBj(code, info.market)) {
      skip.bj += 1
      continue
    }
    if (filters.boards.length && info.market && !filters.boards.includes(info.market)) {
      skip.board += 1
      continue
    }
    if (filters.requireLatest && bars.t[bars.t.length - 1] !== lastIdx) {
      skip.stale += 1
      continue
    }
    if (bars.c.length < filters.minBars) {
      skip.fewBars += 1
      continue
    }
    if (bars.badAdj) {
      skip.badAdj += 1
      continue
    }
    const b = basic.map.get(code)
    const amountYi = (bars.amt[bars.c.length - 1] || 0) / 100000
    if (filters.minAmount && amountYi < filters.minAmount) {
      skip.amount += 1
      continue
    }
    const mvYi = b?.totalMv ? b.totalMv / 10000 : 0
    if (filters.minMv && mvYi < filters.minMv) {
      skip.mv += 1
      continue
    }
    if (filters.maxMv && mvYi > filters.maxMv) {
      skip.mv += 1
      continue
    }
    if (filters.maxDrop) {
      const last = bars.c.length - 1
      const prev = last > 0 ? bars.c[last - 1] : Number.NaN
      const pctNow = Number.isFinite(prev) && prev > 0 ? (bars.c[last] / prev - 1) * 100 : Number.NaN
      // 反向过滤：今天跌到 -maxDrop 及以下就剔除。涨跌幅算不出来时保留，不因缺数据误杀
      if (Number.isFinite(pctNow) && pctNow <= -filters.maxDrop) {
        skip.drop += 1
        continue
      }
    }

    if (filters.maxAmp) {
      const last = bars.c.length - 1
      const prev = last > 0 ? bars.c[last - 1] : Number.NaN
      const ampNow = Number.isFinite(prev) && prev > 0 ? ((bars.h[last] - bars.l[last]) / prev) * 100 : Number.NaN
      // 振幅过滤：超过上限剔除；算不出来时保留，不因缺数据误杀
      if (Number.isFinite(ampNow) && ampNow > filters.maxAmp) {
        skip.amp += 1
        continue
      }
    }

    scanned += 1
    const ctx = buildContext(bars)
    const evalRes = evaluateStock(ctx, -1, ids, params)
    if (!evalRes.hits.length) continue
    const snap = snapshot(ctx, -1)
    // aboveKx 是过滤器不是策略：kx 算不出来时保留，不因缺数据误杀
    if (filters.aboveKx && Number.isFinite(snap.zxdkx) && !(bars.c[bars.c.length - 1] > snap.zxdkx)) {
      skip.kx += 1
      continue
    }
    rows.push(rowOf(code, info, bars, ctx, evalRes, snap, b, lastIdx))
  }

  rows.sort((a, b) => {
    if (b.hits.length !== a.hits.length) return b.hits.length - a.hits.length
    if (b.score !== a.score) return b.score - a.score
    return (b.amountYi || 0) - (a.amountYi || 0)
  })
  rows.forEach((r, i) => {
    r.rank = i + 1
  })

  const perStrategy = STRATEGIES.filter((s) => ids.includes(s.id)).map((s) => ({
    id: s.id,
    family: s.family,
    name: s.name,
    formula: s.formula,
    note: s.note,
    count: rows.filter((r) => r.hits.includes(s.id)).length,
  }))

  const limit = Number(opts.limit) > 0 ? Math.round(Number(opts.limit)) : 0
  const out = {
    ok: true,
    requestedEnd,
    endDate: win.end,
    prevDate: win.dates[win.dates.length - 2] || '',
    lookback,
    windowStart: win.start,
    strategies: perStrategy,
    notice: deprecationNotice(opts.strategies),
    params,
    filters,
    universe: win.order.length,
    scanned,
    hits: rows.length,
    elapsedMs: Date.now() - t0,
    basicDate: basic.date,
    skip,
  }
  out.rows = limit ? rows.slice(0, limit) : rows
  out.truncated = limit ? Math.max(0, rows.length - limit) : 0
  return jsonable(out)
}

/**
 * 递归把 NaN / ±Infinity 换成 null。
 * 工具返回值会被宿主按“无损 JSON”校验，非有限数字会让整次调用报错。
 */
export function jsonable(value) {
  if (Array.isArray(value)) return value.map(jsonable)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, val] of Object.entries(value)) out[key] = jsonable(val)
    return out
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null
  return value
}

async function basicSnapshotSafe(store, endDate) {
  try {
    return await store.basicSnapshot(endDate)
  } catch {
    return { date: '', map: new Map() }
  }
}

/** 单只股票诊断：全策略判定 + 最近 N 根指标与信号。 */
export async function diagnose(store, rawCode, opts = {}) {
  const universe = await store.universe()
  const code = resolveCode(universe, rawCode)
  if (!code) throw Object.assign(new Error(`找不到股票代码 ${rawCode}`), { code: 'BAD_INPUT' })
  const requestedEnd = opts.endDate ? String(opts.endDate).replace(/\D/g, '') : ''
  const endDate = requestedEnd || (await store.latestDate())
  const lookback = clamp(Math.round(Number(opts.lookback) || 200), 120, 400)
  const win = await store.window(endDate, lookback)
  const bars = win.bars.get(code)
  if (!bars || !bars.c.length) throw Object.assign(new Error(`${code} 在 ${win.start}~${win.end} 无日线`), { code: 'EMPTY' })
  if (bars.badAdj) throw Object.assign(new Error(`${code} 复权因子不完整，无法计算前复权指标`), { code: 'NO_ADJ' })

  const params = mergeParams(opts.params)
  const info = universe.get(code) || {}
  const ctx = buildContext(bars)
  const evalRes = evaluateStock(ctx, -1, STRATEGY_IDS, params)
  const snap = snapshot(ctx, -1)
  const basic = (await basicSnapshotSafe(store, win.end)).map.get(code) || null
  const lastIdx = win.dates.length - 1
  const row = rowOf(code, info, bars, ctx, evalRes, snap, basic, lastIdx)

  const trailDays = clamp(Math.round(Number(opts.trail) || 20), 5, 60)
  const trail = []
  const startAt = Math.max(0, ctx.n - trailDays)
  for (let i = startAt; i < ctx.n; i += 1) {
    const at = evaluateStock(ctx, i, STRATEGY_IDS, params)
    trail.push({
      date: win.dates[bars.t[i]] || '',
      close: Math.round(bars.c[i] * 100) / 100,
      pct: Number.isFinite(ctx.pct[i]) ? Math.round(ctx.pct[i] * 100) / 100 : null,
      j: Math.round(ctx.j[i] * 100) / 100,
      brick: Math.round(ctx.brick[i] * 100) / 100,
      hits: at.hits,
    })
  }

  const stale = bars.t[bars.t.length - 1] !== lastIdx
  return jsonable({
    ok: true,
    code,
    name: info.name || '',
    industry: info.industry || '',
    market: info.market || '',
    listDate: info.listDate || '',
    endDate: win.end,
    bars: ctx.n,
    stale,
    lastBarDate: win.dates[bars.t[bars.t.length - 1]] || '',
    strategy: STRATEGIES.map((s) => {
      const res = evalRes.results.find((r) => r.id === s.id)
      return {
        id: s.id,
        family: s.family,
        name: s.name,
        formula: s.formula,
        note: s.note,
        describe: s.describe(params),
        hit: Boolean(res?.hit),
        checks: res?.checks || [],
      }
    }),
    hits: evalRes.hits,
    metrics: snap,
    quote: {
      close: row.close,
      pct: row.pct,
      amp: row.amp,
      amountYi: row.amountYi,
      totalMvYi: row.totalMvYi,
      circMvYi: row.circMvYi,
      turnover: row.turnover,
      peTtm: row.peTtm,
      pb: row.pb,
      volRatio: row.volRatio,
    },
    trail,
  })
}
