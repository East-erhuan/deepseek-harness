// Tushare 数据层：日线 + 复权因子 + 股票名称。
// 只用 Node 内置 fetch；不复用 MCP，因为插件要能在无会话上下文时独立取数。

const API = 'http://api.tushare.pro'
// 发布版不内置 token：请通过环境变量 WYCKOFF_TUSHARE_TOKEN 提供。
const FALLBACK_TOKEN = ''

export class DataError extends Error {
  constructor(message, code = 'DATA_ERROR') {
    super(message)
    this.name = 'DataError'
    this.code = code
  }
}

export function token() {
  const fromEnv = (process.env.WYCKOFF_TUSHARE_TOKEN || '').trim()
  const value = fromEnv || FALLBACK_TOKEN
  if (!value) {
    throw new DataError('缺少 Tushare token：请设置环境变量 WYCKOFF_TUSHARE_TOKEN', 'TUSHARE_TOKEN_MISSING')
  }
  return value
}

export async function call(apiName, params = {}, fields = '') {
  const body = { api_name: apiName, token: token(), params, fields }
  let lastError
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      })
      if (!res.ok) throw new DataError(`Tushare HTTP ${res.status}`)
      const json = await res.json()
      if (json.code !== 0) {
        throw new DataError(`Tushare ${apiName} 失败（${json.code}）：${json.msg || '未知错误'}`, 'TUSHARE_DENIED')
      }
      const names = json.data?.fields || []
      const rows = json.data?.items || []
      return rows.map((row) => Object.fromEntries(names.map((f, i) => [f, row[i]])))
    } catch (error) {
      lastError = error
      if (error instanceof DataError && error.code === 'TUSHARE_DENIED') throw error
      if (attempt === 1) break
    }
  }
  throw lastError instanceof DataError
    ? lastError
    : new DataError(`Tushare 请求失败：${lastError?.message || lastError}`, 'NETWORK')
}

/** 6 位数字 / 600519.SH / sh600519 都能识别。 */
export function normalizeCode(input) {
  const raw = String(input || '').trim().toUpperCase()
  if (!raw) throw new DataError('请输入股票代码，例如 600519', 'BAD_INPUT')
  let m = raw.match(/^(\d{6})\.(SH|SZ|BJ)$/)
  if (m) return `${m[1]}.${m[2]}`
  m = raw.match(/^(SH|SZ|BJ)\.?(\d{6})$/)
  if (m) return `${m[2]}.${m[1]}`
  m = raw.match(/^(\d{6})$/)
  if (m) return `${m[1]}.${marketOf(m[1])}`
  throw new DataError(`无法识别的代码：${input}（可用：600519、000001.SZ、sh600519）`, 'BAD_INPUT')
}

function marketOf(code) {
  if (code.startsWith('920')) return 'BJ'
  const head = code[0]
  if (head === '6' || head === '9' || head === '5') return 'SH'
  if (head === '0' || head === '3' || head === '1' || head === '2') return 'SZ'
  if (head === '4' || head === '8') return 'BJ'
  return 'SH'
}

const nameCache = new Map()

export async function basicInfo(tsCode) {
  if (nameCache.has(tsCode)) return nameCache.get(tsCode)
  const rows = await call('stock_basic', { ts_code: tsCode }, 'ts_code,name,industry,area,list_date')
  const info = rows[0] || { ts_code: tsCode, name: '', industry: '', area: '', list_date: '' }
  nameCache.set(tsCode, info)
  return info
}

const fmtDay = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
const dash = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`

/** 返回前复权（或原始）日线，按日期升序。 */
export async function fetchBars(tsCode, { days = 720, adj = 'qfq' } = {}) {
  const span = Math.min(6000, Math.max(30, Math.floor(days)))
  const end = new Date()
  const start = new Date(end.getTime() - span * 1.65 * 86_400_000)
  const params = { ts_code: tsCode, start_date: fmtDay(start), end_date: fmtDay(end) }

  const [dailyRows, adjRows] = await Promise.all([
    call('daily', params, 'ts_code,trade_date,open,high,low,close,pre_close,pct_chg,vol,amount'),
    adj === 'qfq' ? call('adj_factor', params, 'ts_code,trade_date,adj_factor') : Promise.resolve([]),
  ])

  if (!dailyRows.length) {
    throw new DataError('该股票在所选区间没有行情数据（可能停牌、退市或代码有误）', 'EMPTY')
  }

  const factorByDate = new Map(adjRows.map((r) => [r.trade_date, Number(r.adj_factor)]))
  const sorted = dailyRows.slice().sort((a, b) => (a.trade_date < b.trade_date ? -1 : 1))
  const lastFactor = adj === 'qfq'
    ? (factorByDate.get(sorted[sorted.length - 1].trade_date) || Number(adjRows[adjRows.length - 1]?.adj_factor) || 1)
    : 1

  const round = (v, p = 3) => Math.round(v * 10 ** p) / 10 ** p
  const bars = sorted.map((r) => {
    const f = adj === 'qfq' ? (factorByDate.get(r.trade_date) || lastFactor) : 1
    const k = adj === 'qfq' ? f / lastFactor : 1
    return {
      date: dash(r.trade_date),
      open: round(Number(r.open) * k),
      high: round(Number(r.high) * k),
      low: round(Number(r.low) * k),
      close: round(Number(r.close) * k),
      vol: Number(r.vol) || 0,
      amount: Number(r.amount) || 0,
      pctChg: Number(r.pct_chg) || 0,
    }
  }).filter((b) => Number.isFinite(b.high) && Number.isFinite(b.low) && b.high >= b.low)

  return {
    bars,
    adj,
    range: { startDate: bars[0].date, endDate: bars[bars.length - 1].date, days: bars.length },
  }
}

const seriesCache = new Map()
const CACHE_TTL = 10 * 60 * 1000

/** 给工具与页面共用的带缓存入口。 */
export async function loadSeries(input, { days = 720, adj = 'qfq' } = {}) {
  const tsCode = normalizeCode(input)
  const key = `${tsCode}|${days}|${adj}`
  const hit = seriesCache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.value
  const [info, series] = await Promise.all([basicInfo(tsCode), fetchBars(tsCode, { days, adj })])
  const value = { tsCode, info, ...series }
  seriesCache.set(key, { at: Date.now(), value })
  return value
}
