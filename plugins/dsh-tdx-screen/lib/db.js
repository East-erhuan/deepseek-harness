/**
 * 本地行情库访问层（只读）。
 *
 * 三个库分工：
 *   local_kline.db  daily(原始价) + adj_factor  —— 日线行情与复权因子
 *   ref.db          stock_basic                 —— 代码/名称/行业/市场/上市日
 *   daily_basic.db  daily_basic                 —— 市值/换手/估值
 *
 * 前复权口径与 E:\HERMES DOC\quant\qfq_loader.py 一致：
 *   qfq = 原价 × 当日 adj_factor ÷ 最新 adj_factor
 *
 * 性能约束（实测，勿改回 join）：
 *   daily JOIN adj_factor 一次取回 ≈ 28 s / 813 MB 堆，不可用；
 *   两表各自 ORDER BY ts_code, trade_date 流式 iterate + JS 归并 ≈ 7.7 s / 200 MB。
 */

export class DataError extends Error {
  constructor(message, code = 'ERROR') {
    super(message)
    this.name = 'DataError'
    this.code = code
  }
}

const DEFAULT_PATHS = {
  kline: 'E:\\Quant\\db\\local_kline.db',
  ref: 'E:\\Quant\\data\\ref.db',
  basic: 'E:\\Quant\\data\\daily_basic.db',
}

let sqlitePromise = null

function sqliteModule() {
  sqlitePromise ??= import('node:sqlite').catch((error) => {
    throw new DataError(
      `当前运行时没有可用的 node:sqlite（${error?.message || error}）。需要 Node 22.5+；Electron 主进程内建模块同样可用。`,
      'NO_SQLITE',
    )
  })
  return sqlitePromise
}

/** SQLite 的 NULL 要保留成 null，不能被 Number() 悄悄变成 0（PE 会被误显示成 0.0）。 */
function nullable(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** 收盘价复权系数：qfq 价 = 原价 × 系数。 */
export function adjust(bars) {
  const last = bars.adj[bars.adj.length - 1]
  if (!Number.isFinite(last) || last <= 0) return null
  return last
}

function toF64(list) {
  const out = new Float64Array(list.length)
  for (let i = 0; i < list.length; i += 1) out[i] = list[i]
  return out
}

function toU16(list) {
  const out = new Uint16Array(list.length)
  for (let i = 0; i < list.length; i += 1) out[i] = list[i]
  return out
}

export class Store {
  constructor(paths = {}) {
    this.paths = {
      kline: process.env.TDX_KLINE_DB || paths.kline || DEFAULT_PATHS.kline,
      ref: process.env.TDX_REF_DB || paths.ref || DEFAULT_PATHS.ref,
      basic: process.env.TDX_BASIC_DB || paths.basic || DEFAULT_PATHS.basic,
    }
    this.handles = new Map()
    this.windowCache = null
    this.universeCache = null
    // 句柄空闲多久后自动关闭（秒）——见文件头注释
    this.idleMs = Number(process.env.TDX_DB_IDLE_MS || 90000)
    this.idleTimer = null
  }

  /** 每次用到库时调用：重置空闲计时器。 */
  touch() {
    if (!Number.isFinite(this.idleMs) || this.idleMs <= 0) return
    clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      if (this.handles.size) this.close()
    }, this.idleMs)
    if (typeof this.idleTimer.unref === 'function') this.idleTimer.unref()
  }

  async open(kind) {
    this.touch()
    const cached = this.handles.get(kind)
    if (cached) return cached
    const { DatabaseSync } = await sqliteModule()
    const file = this.paths[kind]
    let db
    try {
      db = new DatabaseSync(file, { readOnly: true })
      db.prepare('SELECT 1').get()
    } catch (error) {
      throw new DataError(`打不开 ${kind} 库 ${file}：${error?.message || error}`, 'DB_OPEN')
    }
    this.handles.set(kind, db)
    this.touch()
    return db
  }

  async close() {
    clearTimeout(this.idleTimer)
    this.idleTimer = null
    for (const db of this.handles.values()) {
      try {
        db.close()
      } catch {
        /* 已关闭 */
      }
    }
    this.handles.clear()
    this.windowCache = null
  }

  /** 丢弃窗口缓存（库更新后用）。 */
  invalidate() {
    this.windowCache = null
    this.universeCache = null
  }

  /** 库里最新交易日。 */
  async latestDate() {
    const db = await this.open('kline')
    const row = db.prepare('SELECT MAX(trade_date) AS d FROM daily').get()
    if (!row?.d) throw new DataError('daily 表为空', 'EMPTY')
    return String(row.d)
  }

  /** 截至 endDate（含）的最后 count 个交易日，升序。 */
  async tradeDates(endDate, count) {
    const db = await this.open('kline')
    const rows = db
      .prepare('SELECT DISTINCT trade_date FROM daily WHERE trade_date <= ? ORDER BY trade_date DESC LIMIT ?')
      .all(endDate, count)
    if (!rows.length) throw new DataError(`没有 ≤ ${endDate} 的交易日`, 'EMPTY')
    return rows.map((r) => String(r.trade_date)).reverse()
  }

  /** 全市场名录：ts_code -> { symbol, name, industry, market, list_date }。 */
  async universe() {
    if (this.universeCache) return this.universeCache
    const db = await this.open('ref')
    const map = new Map()
    try {
      for (const r of db.prepare('SELECT ts_code, symbol, name, industry, market, list_date FROM stock_basic').iterate()) {
        map.set(String(r.ts_code), {
          symbol: String(r.symbol || ''),
          name: String(r.name || ''),
          industry: String(r.industry || ''),
          market: String(r.market || ''),
          listDate: String(r.list_date || ''),
        })
      }
    } catch (error) {
      throw new DataError(`读 stock_basic 失败：${error?.message || error}`, 'DB_QUERY')
    }
    if (!map.size) throw new DataError('stock_basic 表为空', 'EMPTY')
    this.universeCache = map
    return map
  }

  /**
   * 取一段窗口的全部日线（原始价）+ 逐日复权因子。
   * @returns {{dates: string[], start: string, end: string, bars: Map, order: string[]}}
   */
  async window(endDate, lookback) {
    const key = `${endDate}|${lookback}`
    if (this.windowCache?.key === key) return this.windowCache.value
    const dates = await this.tradeDates(endDate, lookback)
    const start = dates[0]
    const end = dates[dates.length - 1]
    const index = new Map(dates.map((d, i) => [d, i]))
    const db = await this.open('kline')

    const bars = new Map()
    let current = null
    const flush = () => {
      if (!current) return
      const s = bars.get(current.code)
      s.t = toU16(current.t)
      s.h = toF64(current.h)
      s.l = toF64(current.l)
      s.c = toF64(current.c)
      s.v = toF64(current.v)
      s.amt = toF64(current.amt)
      s.adj = new Float64Array(current.t.length).fill(Number.NaN)
      current = null
    }

    for (const r of db
      .prepare(
        'SELECT ts_code, trade_date, high, low, close, vol, amount FROM daily WHERE trade_date >= ? AND trade_date <= ? ORDER BY ts_code, trade_date',
      )
      .iterate(start, end)) {
      const code = String(r.ts_code)
      if (!current || current.code !== code) {
        flush()
        current = { code, t: [], h: [], l: [], c: [], v: [], amt: [] }
        bars.set(code, current)
      }
      const di = index.get(String(r.trade_date))
      if (di === undefined) continue
      current.t.push(di)
      current.h.push(Number(r.high))
      current.l.push(Number(r.low))
      current.c.push(Number(r.close))
      current.v.push(Number(r.vol))
      current.amt.push(Number(r.amount))
    }
    flush()

    // 复权因子：adj_factor 是阶梯函数，逐段向后填充，避免停牌日缺行。
    const adjStmt = db.prepare(
      'SELECT ts_code, trade_date, adj_factor FROM adj_factor WHERE trade_date >= ? AND trade_date <= ? ORDER BY ts_code, trade_date',
    )
    let groupCode = null
    let groupRows = []
    const fill = () => {
      if (!groupCode) return
      const s = bars.get(groupCode)
      let bi = 0
      let prev = Number.NaN
      if (s) {
        for (const row of groupRows) {
          const di = index.get(String(row.trade_date))
          if (di === undefined) continue
          const f = Number(row.adj_factor)
          if (!Number.isFinite(f) || f <= 0) continue
          while (bi < s.t.length && s.t[bi] < di) {
            s.adj[bi] = Number.isFinite(prev) ? prev : f
            bi += 1
          }
          while (bi < s.t.length && s.t[bi] === di) {
            s.adj[bi] = f
            bi += 1
          }
          prev = f
        }
        while (bi < s.t.length) {
          s.adj[bi] = Number.isFinite(prev) ? prev : Number.NaN
          bi += 1
        }
      }
      groupCode = null
      groupRows = []
    }
    for (const r of adjStmt.iterate(start, end)) {
      const code = String(r.ts_code)
      if (code !== groupCode) {
        fill()
        groupCode = code
      }
      groupRows.push(r)
    }
    fill()

    // 一次性转前复权并就地释放复权数组：窗口对象被缓存复用，绝不能让下游二次复权。
    let adjusted = 0
    let badAdj = 0
    for (const s of bars.values()) {
      const last = s.adj[s.adj.length - 1]
      if (!Number.isFinite(last) || last <= 0) {
        s.badAdj = true
        s.adj = null
        badAdj += 1
        continue
      }
      let ok = true
      for (let i = 0; i < s.c.length; i += 1) {
        const f = s.adj[i]
        if (!Number.isFinite(f) || f <= 0) {
          ok = false
          break
        }
        const k = f / last
        s.h[i] *= k
        s.l[i] *= k
        s.c[i] *= k
      }
      if (!ok) s.badAdj = true
      else adjusted += 1
      s.adj = null
    }

    const order = [...bars.keys()].sort()
    const value = { dates, start, end, bars, order, index, adjusted, badAdj }
    this.windowCache = { key, value, at: Date.now() }
    return value
  }

  /** 某交易日的市值/换手/估值；取 ≤ endDate 的最近一个 daily_basic 快照。 */
  async basicSnapshot(endDate) {
    const db = await this.open('basic')
    const row = db.prepare('SELECT MAX(trade_date) AS d FROM daily_basic WHERE trade_date <= ?').get(endDate)
    if (!row?.d) return { date: '', map: new Map() }
    const date = String(row.d)
    const map = new Map()
    for (const r of db
      .prepare('SELECT ts_code, total_mv, circ_mv, turnover_rate, pe_ttm, pb, volume_ratio FROM daily_basic WHERE trade_date = ?')
      .iterate(date)) {
      map.set(String(r.ts_code), {
        totalMv: nullable(r.total_mv),
        circMv: nullable(r.circ_mv),
        turnover: nullable(r.turnover_rate),
        peTtm: nullable(r.pe_ttm),
        pb: nullable(r.pb),
        volumeRatio: nullable(r.volume_ratio),
      })
    }
    return { date, map }
  }

  async status() {
    const kline = await this.open('kline')
    const latest = await this.latestDate()
    const count = kline.prepare('SELECT COUNT(*) AS n FROM daily WHERE trade_date = ?').get(latest)
    const span = kline.prepare('SELECT MIN(trade_date) AS a, MAX(trade_date) AS b, COUNT(*) AS n FROM daily').get()
    const adjLatest = kline.prepare('SELECT MAX(trade_date) AS d FROM adj_factor').get()
    let basicDate = ''
    let refCount = 0
    try {
      const basic = await this.open('basic')
      basicDate = String(basic.prepare('SELECT MAX(trade_date) AS d FROM daily_basic').get()?.d || '')
    } catch {
      /* 估值库不可用不致命 */
    }
    try {
      refCount = (await this.universe()).size
    } catch {
      /* 名录库不可用不致命 */
    }
    return {
      paths: { ...this.paths },
      latest,
      latestBars: Number(count?.n || 0),
      first: String(span?.a || ''),
      totalBars: Number(span?.n || 0),
      adjLatest: String(adjLatest?.d || ''),
      basicDate,
      universe: refCount,
      cached: this.windowCache ? { key: this.windowCache.key, ageSec: Math.round((Date.now() - this.windowCache.at) / 1000) } : null,
    }
  }
}

/** ST / 退市 / 风险警示：按名称判定，与通达信「排除ST」一致。 */
export function isSt(name) {
  const n = String(name || '').toUpperCase()
  return n.includes('ST') || n.includes('退')
}

/** 北交所：.BJ 后缀或 market 标注。 */
export function isBj(code, market) {
  return String(code).endsWith('.BJ') || String(market || '').includes('北交')
}
