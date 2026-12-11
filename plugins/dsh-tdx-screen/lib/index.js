import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DataError, Store } from './db.js'
import { diagnose, runScreen } from './screen.js'
import { DEFAULT_PARAMS, STRATEGIES } from './strategies.js'

export const name = 'tdx-screen'
export const inject = ['webServer', 'tools']

const BASE = '/tdx-screen'
const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url))

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

const store = new Store()

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' })
  res.end(text)
}

async function serveFile(req, res, file) {
  const stat = await fs.stat(file).catch(() => null)
  if (!stat || !stat.isFile()) return sendText(res, 404, 'Not found')
  res.writeHead(200, {
    'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': 'no-cache',
  })
  if (req.method === 'HEAD') return res.end()
  return createReadStream(file).pipe(res)
}

/** 拒绝越界与点开头的路径段。 */
async function safeFile(dir, rel) {
  const clean = rel.split('/').filter((seg) => seg && seg !== '.' && !seg.startsWith('.'))
  if (!clean.length) return null
  const target = path.join(dir, ...clean)
  const real = await fs.realpath(target).catch(() => null)
  if (!real) return null
  const root = await fs.realpath(dir).catch(() => dir)
  if (!real.startsWith(root + path.sep)) return null
  return real
}

function intParam(raw, fallback, lo, hi) {
  const v = Number(raw)
  if (!Number.isFinite(v)) return fallback
  return Math.min(hi, Math.max(lo, Math.round(v)))
}

function boolParam(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback
  const text = String(raw).toLowerCase()
  if (['0', 'false', 'no', 'off'].includes(text)) return false
  if (['1', 'true', 'yes', 'on'].includes(text)) return true
  return fallback
}

function errorStatus(error) {
  if (error?.code === 'BAD_INPUT') return 400
  if (error?.code === 'EMPTY') return 404
  if (error?.code === 'NO_SQLITE' || error?.code === 'DB_OPEN') return 503
  return 500
}

// ---------------------------------------------------------------------------
// 请求 → 选项
// ---------------------------------------------------------------------------

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 256 * 1024) throw new DataError('请求体过大', 'BAD_INPUT')
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new DataError('JSON 解析失败', 'BAD_INPUT')
  }
}

async function collectOptions(req, url) {
  const body = req.method === 'POST' ? await readBody(req) : {}
  const pick = (key, fallback) => (body[key] !== undefined ? body[key] : url.searchParams.get(key) !== null ? url.searchParams.get(key) : fallback)
  return {
    strategies: pick('strategies', 'all'),
    endDate: pick('endDate', ''),
    lookback: intParam(pick('lookback', 200), 200, 120, 400),
    limit: intParam(pick('limit', 0), 0, 0, 20000),
    refresh: boolParam(pick('refresh', ''), false),
    params: body.params && typeof body.params === 'object' ? body.params : parseParamQuery(url.searchParams),
    filters: {
      excludeSt: boolParam(pick('excludeSt', ''), true),
      excludeBj: boolParam(pick('excludeBj', ''), true),
      minAmount: Number(pick('minAmount', 0)) || 0,
      minMv: Number(pick('minMv', 0)) || 0,
      maxMv: Number(pick('maxMv', 0)) || 0,
      maxDrop: Number(pick('maxDrop', 0)) || 0,
      maxAmp: Number(pick('maxAmp', 0)) || 0,
      aboveKx: boolParam(pick('aboveKx', ''), false),
      minBars: pick('minBars', 60),
      requireLatest: boolParam(pick('requireLatest', ''), true),
      boards: String(pick('boards', '') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
  }
}

function parseParamQuery(search) {
  const out = {}
  for (const key of Object.keys(DEFAULT_PARAMS)) {
    if (!search.has(key)) continue
    const v = Number(search.get(key))
    if (Number.isFinite(v)) out[key] = v
  }
  return out
}

async function apiScreen(req, res, url) {
  const opts = await collectOptions(req, url)
  if (opts.refresh) store.invalidate()
  const result = await runScreen(store, opts)
  sendJson(res, 200, result)
}

async function apiStock(req, res, url) {
  const body = req.method === 'POST' ? await readBody(req) : {}
  const pick = (key, fallback) => (body[key] !== undefined ? body[key] : url.searchParams.get(key) !== null ? url.searchParams.get(key) : fallback)
  const code = String(pick('code', '') || '')
  if (!code) throw new DataError('缺少 code', 'BAD_INPUT')
  const result = await diagnose(store, code, {
    endDate: pick('endDate', ''),
    lookback: intParam(pick('lookback', 200), 200, 120, 400),
    trail: intParam(pick('trail', 20), 20, 5, 60),
    params: body.params && typeof body.params === 'object' ? body.params : parseParamQuery(url.searchParams),
  })
  sendJson(res, 200, result)
}

/**
 * 同花顺自选股导入格式：一行一个 6 位代码。
 * 不加 BOM、不加名称、不加市场前缀 —— 多一个字符同花顺就会把该行判为无效。
 */
function watchlistText(rows) {
  const seen = new Set()
  const codes = []
  for (const row of rows) {
    const symbol = String(row.symbol || row.code || '').slice(0, 6)
    if (!/^\d{6}$/.test(symbol) || seen.has(symbol)) continue
    seen.add(symbol)
    codes.push(symbol)
  }
  return { codes, text: codes.length ? `${codes.join('\r\n')}\r\n` : '' }
}

async function apiExport(req, res, url) {
  const opts = await collectOptions(req, url)
  if (opts.refresh) store.invalidate()
  const result = await runScreen(store, opts)
  const { codes, text } = watchlistText(result.rows)
  if (!codes.length) {
    return sendJson(res, 404, { ok: false, error: '没有命中标的，无法导出', code: 'EMPTY', endDate: result.endDate })
  }
  const name = `tdx-watchlist-${result.endDate || 'latest'}-${codes.length}.txt`
  res.writeHead(200, {
    'content-type': 'text/plain; charset=utf-8',
    'content-disposition': `attachment; filename="${name}"`,
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
    'x-tdx-count': String(codes.length),
  })
  res.end(text)
}

async function apiStatus(_req, res) {
  sendJson(res, 200, {
    ok: true,
    strategies: STRATEGIES.map((s) => ({
      id: s.id,
      family: s.family,
      name: s.name,
      formula: s.formula,
      note: s.note,
      describe: s.describe(DEFAULT_PARAMS),
      params: Object.fromEntries(
        Object.entries(DEFAULT_PARAMS).filter(([key]) =>
          ({ jMax: true, volRatio: true, b2MinPct: true, shrinkMaxAmp: true, brickRatio: true })[key] === true,
        ),
      ),
    })),
    params: DEFAULT_PARAMS,
    db: await store.status(),
  })
}

async function handler(req, res) {
  const url = new URL(req.url || '/', 'http://localhost')
  const rest = decodeURIComponent(url.pathname.slice(BASE.length)) || '/'
  try {
    if (rest === '/api/status') return await apiStatus(req, res)
    if (rest === '/api/screen') return await apiScreen(req, res, url)
    if (rest === '/api/stock') return await apiStock(req, res, url)
    if (rest === '/api/export.txt') return await apiExport(req, res, url)
    if (rest === '/api/health') return sendJson(res, 200, { ok: true, base: BASE })
  } catch (error) {
    return sendJson(res, errorStatus(error), { ok: false, error: error?.message || String(error), code: error?.code || 'ERROR' })
  }
  const rel = rest === '/' || rest === '' ? 'index.html' : rest.replace(/^\/+/, '')
  const file = await safeFile(PUBLIC_DIR, rel)
  if (!file) return sendText(res, 404, 'Not found')
  return serveFile(req, res, file)
}

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------

const SHORT = { b1: 'B1', b1_pullback: 'B1回', b1_vol: 'B1量', b1_shrink: 'B1缩', b2: 'B2', brick: '砖' }
const pctText = (v) => (Number.isFinite(v) ? `${v > 0 ? '+' : ''}${v.toFixed(2)}%` : '—')
const numText = (v, digit = 2) => (Number.isFinite(v) ? v.toFixed(digit) : '—')

function renderScreen(value, maxRows) {
  const note = value.notice?.length ? `\n⚠ ${value.notice.join('；')}` : ''
  const head = `**${value.endDate}** 全市场扫描：${value.universe} 只候选 / 实算 ${value.scanned} 只 / **命中 ${value.hits} 只** / 用时 ${(value.elapsedMs / 1000).toFixed(1)} s${note}`
  const win = value.windowStart && value.windowStart !== value.endDate ? `\n窗口 ${value.windowStart} ~ ${value.endDate}（${value.lookback} 根）· 市值快照 ${value.basicDate || '—'}` : ''
  const strat = `\n策略命中：${value.strategies.map((s) => `${s.name} ${s.count}`).join(' / ')}`
  if (!value.hits) {
    const sk = value.skip || {}
    return [
      {
        type: 'text',
        text: `${head}${win}${strat}\n\n今日无标的命中。过滤统计：无日线 ${sk.noBar || 0}、ST ${sk.st || 0}、北交所 ${sk.bj || 0}、停牌 ${sk.stale || 0}、K 线不足 ${sk.fewBars || 0}、复权缺失 ${sk.badAdj || 0}、成交额不足 ${sk.amount || 0}、市值不符 ${sk.mv || 0}、跌幅超限 ${sk.drop || 0}。`,
      },
    ]
  }
  const rows = value.rows.slice(0, maxRows)
  const lines = rows.map(
    (r) =>
      `| ${r.rank} | ${r.code} | ${r.name} | ${r.industry || '—'} | ${numText(r.close)} | ${pctText(r.pct)} | ${r.hits.map((h) => SHORT[h] || h).join('+')} | ${numText(r.j, 1)} | ${numText(r.brick, 1)} | ${numText(r.amountYi, 2)} | ${numText(r.totalMvYi, 0)} |`,
  )
  const more = value.hits > rows.length ? `\n\n只显示前 ${rows.length} 只，完整 ${value.hits} 只请打开面板「通达信选股」或调大 limit。` : ''
  const table = '| # | 代码 | 名称 | 行业 | 收盘 | 涨跌 | 信号 | J | 砖高 | 成交额亿 | 总市值亿 |\n|---|---|---|---|---|---|---|---|---|---|---|'
  return [{ type: 'text', text: `${head}${win}${strat}\n\n${table}\n${lines.join('\n')}${more}` }]
}

function renderStock(value) {
  const m = value.metrics
  const lines = [
    `**${value.code} ${value.name}**${value.industry ? `（${value.industry}）` : ''} · ${value.endDate}${value.stale ? `（⚠ 最后一根是 ${value.lastBarDate}，已停牌）` : ''}`,
    `收盘 ${numText(value.quote.close)} / 涨跌 ${pctText(value.quote.pct)} / 振幅 ${numText(value.quote.amp)}% / 成交额 ${numText(value.quote.amountYi)} 亿 / 总市值 ${numText(value.quote.totalMvYi, 0)} 亿`,
    '',
    `指标：J ${numText(m.j)} （K ${numText(m.k)} / D ${numText(m.d)}）· ZXDQ10 ${numText(m.zxdq10)} / ZXDQ13 ${numText(m.zxdq13)} / ZXDKX ${numText(m.zxdkx)} · DIF ${numText(m.dif)} · AVGHIGH/AVGLOW ${numText(m.volRatio)}× · BRICK ${numText(m.brick)}（前值 ${numText(m.brickPrev)} / ${numText(m.brickPrev2)}）`,
    '',
    value.hits.length ? `**命中 ${value.hits.map((h) => SHORT[h] || h).join(' + ')}**` : '五个策略全部不命中。',
    '',
    '| 策略 | 判定 | 逐条检查 |',
    '|---|---|---|',
    ...value.strategy.map((s) => {
      const checks = s.checks.length
        ? s.checks.map((c) => `${c.ok ? '✅' : '❌'}${c.label}=${c.value ?? '—'}`).join(' ')
        : '（K 线不足）'
      return `| ${s.name} | ${s.hit ? '✅' : '❌'} | ${checks} |`
    }),
  ]
  if (value.trail?.length) {
    const recent = value.trail.slice(-10)
    lines.push('', '近 10 日信号：')
    lines.push('| 日期 | 收盘 | 涨跌 | J | 砖 | 命中 |', '|---|---|---|---|---|---|')
    for (const t of recent) {
      lines.push(
        `| ${t.date} | ${numText(t.close)} | ${pctText(t.pct)} | ${numText(t.j, 1)} | ${numText(t.brick, 1)} | ${t.hits.length ? t.hits.map((h) => SHORT[h] || h).join('+') : '—'} |`,
      )
    }
  }
  return [{ type: 'text', text: lines.join('\n') }]
}

function renderStatus(value) {
  const paths = value.paths || {}
  const lines = [
    '| 项 | 值 |',
    '|---|---|',
    `| 日线库最新交易日 | ${value.latest || '—'} |`,
    `| 当日行数 | ${value.latestBars} |`,
    `| 全库区间 | ${value.first || '—'} ~ ${value.latest || '—'}（${value.totalBars.toLocaleString('en-US')} 行） |`,
    `| 复权因子最新 | ${value.adjLatest || '—'} |`,
    `| 市值快照 | ${value.basicDate || '—'} |`,
    `| 股票名录 | ${value.universe} 只 |`,
    `| 日线库 | ${paths.kline || '—'} |`,
    `| 名录库 | ${paths.ref || '—'} |`,
    `| 估值库 | ${paths.basic || '—'} |`,
    `| 内存缓存 | ${value.cached ? `${value.cached.key}，${value.cached.ageSec}s 前` : '无'} |`,
  ]
  return [{ type: 'text', text: lines.join('\n') }]
}

const SCREEN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    strategies: { type: 'string', description: '策略 id，逗号分隔：b1 / b1_pullback / b1_vol / b1_shrink / b2 / brick；b1all = 四个 B1 口径；默认 all。b1_cross 已并入 b1（仍可传，会自动路由并在输出里提示）' },
    endDate: { type: 'string', description: '截至交易日 YYYYMMDD，默认库里最新交易日' },
    lookback: { type: 'number', description: '回看交易日数，默认 200（范围 120–400）' },
    limit: { type: 'number', description: '返回行数上限，默认 0 = 全部' },
    excludeSt: { type: 'boolean', description: '排除 ST/退市，默认 true' },
    excludeBj: { type: 'boolean', description: '排除北交所，默认 true' },
    minAmount: { type: 'number', description: '最小当日成交额（亿元），默认 0' },
    minMv: { type: 'number', description: '最小总市值（亿元），默认 0' },
    maxMv: { type: 'number', description: '最大总市值（亿元），默认 0 = 不限' },
    maxDrop: {
      type: 'number',
      description:
        '允许的最大当日跌幅（百分比的绝对值）：填 7 = 把今天跌了 7% 及以上的剔除掉（只留涨跌幅 > -7），默认 0 = 不过滤。用于避开正在杀跌的票',
    },
    maxAmp: {
      type: 'number',
      description:
        '振幅上限（%）：今天振幅超过它的剔除掉，默认 0 = 不过滤。walk-forward 实测这是唯一在多种切法下都为正号的维度（振幅≤4 时 20 日超额 +0.18pp），但它每天会选中全市场一半以上，当过滤器用，别当选股信号',
    },
    requireLatest: { type: 'boolean', description: '只算当日有成交的股票（跳过停牌），默认 true' },
    aboveKx: {
      type: 'boolean',
      description: '只保留「收盘 > 知行多空线」的票（即原「B1 原始版」额外的那条 C>ZXDKX），默认 false。它是过滤器，对所有策略生效',
    },
    params: {
      type: 'object',
      description: `策略参数覆盖：${Object.keys(DEFAULT_PARAMS).join(' / ')}`,
    },
    refresh: { type: 'boolean', description: '丢弃内存缓存，强制重扫数据库' },
  },
}

const TOOLS = [
  {
    name: 'tdx_screen',
    description:
      '用整合后的通达信策略在本地行情库上跑全市场选股（B1 四种口径 / B2 强势反包 / 砖型图红柱）。前复权按 qfq=原价×adj_factor÷最新 adj_factor 计算，排除 ST 与北交所，可按成交额、市值、停牌过滤，结果按命中数→评分→成交额排序。用户说「今天有没有 B1/B2/砖型图的票」「帮我选股」「跑一遍策略」时使用。',
    parameters: { type: 'object', additionalProperties: false, properties: SCREEN_SCHEMA.properties },
    timeoutMs: 180_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        required: ['endDate', 'hits', 'rows'],
        properties: {
          ok: { type: 'boolean' },
          endDate: { type: 'string' },
          windowStart: { type: 'string' },
          lookback: { type: 'number' },
          universe: { type: 'number' },
          scanned: { type: 'number' },
          hits: { type: 'number' },
          elapsedMs: { type: 'number' },
          basicDate: { type: 'string' },
          strategies: { type: 'array', items: { type: 'object' } },
          skip: { type: 'object' },
          rows: { type: 'array', items: { type: 'object' } },
        },
      },
      render: (_args, value) => renderScreen(value, 40),
    },
    async execute(args) {
      const a = args || {}
      if (a.refresh) store.invalidate()
      return runScreen(store, {
        strategies: a.strategies ?? 'all',
        endDate: a.endDate || '',
        lookback: intParam(a.lookback, 200, 120, 400),
        limit: intParam(a.limit, 0, 0, 20000),
        params: a.params,
        filters: {
          excludeSt: a.excludeSt !== false,
          excludeBj: a.excludeBj !== false,
          minAmount: Number(a.minAmount) || 0,
          minMv: Number(a.minMv) || 0,
          maxMv: Number(a.maxMv) || 0,
          maxDrop: Number(a.maxDrop) || 0,
          maxAmp: Number(a.maxAmp) || 0,
          aboveKx: a.aboveKx === true,
          minBars: 60,
          requireLatest: a.requireLatest !== false,
        },
      })
    },
  },
  {
    name: 'tdx_stock',
    description:
      '对单只 A 股跑整套通达信策略诊断：同时给出 B1 四个口径、B2、砖型图六条策略的逐条检查项（命中/未命中及其实测值）、KDJ/ZXDQ/ZXDKX/DIF/成交量三高/BRICK 指标快照，以及近若干日的信号轨迹。用户问「这只票符合 B1 吗」「拿 600519 试一下策略」「为什么没选上它」时使用。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['code'],
      properties: {
        code: { type: 'string', description: '股票代码，如 600519、600519.SH、sh600519' },
        endDate: { type: 'string', description: '截至交易日 YYYYMMDD，默认库里最新交易日' },
        lookback: { type: 'number', description: '回看交易日数，默认 200' },
        trail: { type: 'number', description: '回看的信号天数，默认 20（范围 5–60）' },
        params: { type: 'object', description: '策略参数覆盖' },
      },
    },
    timeoutMs: 120_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        required: ['code', 'hits'],
        properties: {
          ok: { type: 'boolean' },
          code: { type: 'string' },
          name: { type: 'string' },
          industry: { type: 'string' },
          endDate: { type: 'string' },
          hits: { type: 'array', items: { type: 'string' } },
          strategy: { type: 'array', items: { type: 'object' } },
          metrics: { type: 'object' },
          quote: { type: 'object' },
          trail: { type: 'array', items: { type: 'object' } },
        },
      },
      render: (_args, value) => renderStock(value),
    },
    async execute(args) {
      const a = args || {}
      if (!a.code) throw new DataError('code 不能为空', 'BAD_INPUT')
      return diagnose(store, a.code, {
        endDate: a.endDate || '',
        lookback: intParam(a.lookback, 200, 120, 400),
        trail: intParam(a.trail, 20, 5, 60),
        params: a.params,
      })
    },
  },
  {
    name: 'tdx_db_status',
    description:
      '查看通达信选股插件依赖的本地数据是否新鲜：日线库最新交易日与当日行数、全库区间、复权因子最新日期、市值快照日期、股票名录数量，以及三个库的文件路径与内存缓存状态。用户问「数据更新到哪天」「能不能选股」「库里有没有今天的行情」时使用。',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    timeoutMs: 60_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        required: ['latest'],
        properties: {
          latest: { type: 'string' },
          latestBars: { type: 'number' },
          first: { type: 'string' },
          totalBars: { type: 'number' },
          adjLatest: { type: 'string' },
          basicDate: { type: 'string' },
          universe: { type: 'number' },
          paths: { type: 'object' },
          cached: {},
        },
      },
      render: (_args, value) => renderStatus(value),
    },
    async execute() {
      return store.status()
    },
  },
]

export function apply(ctx) {
  for (const tool of TOOLS) ctx.tools.register(tool)
  const register = () =>
    ctx.webServer.register({
      kind: 'prefix',
      path: BASE,
      handler,
    })
  if (typeof ctx.effect === 'function') ctx.effect(register)
  else register()

  // 卸载/重载插件时立刻放掉 local_kline.db 的句柄，避免锁住数据库文件
  const dispose = () => {
    Promise.resolve()
      .then(() => store.close())
      .catch(() => {})
  }
  if (typeof ctx.effect === 'function') ctx.effect(() => dispose)
  else if (typeof ctx.on === 'function') ctx.on('dispose', dispose)
}
