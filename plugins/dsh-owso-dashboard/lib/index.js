import { promises as fs, createReadStream } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

export const name = 'owso-dashboard'
// DSH 0.4.0-alpha.2 起 Timer 服务键迁到 `std:timer`（旧的 `timer` 注入会让插件一直 pending）。
// ctx.timeout() 等 helper 仍混入 ctx，但调用方必须先注入 `std:timer`。
export const inject = ['webServer', 'tools', 'std:timer']

// ---------------------------------------------------------------------------
// 路径：插件与 market-dashboard 同在工作区 05-选股策略 下，默认取同级目录。
// ---------------------------------------------------------------------------

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DEFAULT_DIR = path.resolve(PLUGIN_ROOT, '..', 'market-dashboard')
const BASE = '/owso'
const SNAPSHOT_RE = /^snapshot_(\d{8})\.json$/

const TEXT = {
  html: 'text/html; charset=utf-8',
  json: 'application/json; charset=utf-8',
  text: 'text/plain; charset=utf-8',
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': TEXT.json,
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': TEXT.text, 'cache-control': 'no-store' })
  res.end(text)
}

// ---------------------------------------------------------------------------
// 读看板快照：build.py 每次重算都会写 out/snapshot_<日期>.json，
// 它就是 out/index.html 内嵌 payload 的同源数据，所以面板读数与完整看板永远一致。
// ---------------------------------------------------------------------------

const cache = { key: '', doc: null }

async function listSnapshots(dir) {
  const outDir = path.join(dir, 'out')
  let names = []
  try {
    names = await fs.readdir(outDir)
  } catch {
    return { outDir, files: [] }
  }
  const files = names
    .map((n) => ({ n, m: SNAPSHOT_RE.exec(n) }))
    .filter((x) => x.m)
    .map((x) => ({ name: x.n, date: x.m[1] }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  return { outDir, files }
}

async function readLatest(dir) {
  const { outDir, files } = await listSnapshots(dir)
  if (!files.length) {
    throw Object.assign(new Error('还没有看板快照，先跑一次更新（build.py 会写 out/snapshot_*.json）'), {
      code: 'NO_SNAPSHOT',
    })
  }
  const file = path.join(outDir, files[0].name)
  const stat = await fs.stat(file)
  const key = `${file}|${stat.mtimeMs}`
  if (cache.key === key && cache.doc) return cache.doc
  const raw = await fs.readFile(file, 'utf8')
  const doc = { payload: JSON.parse(raw), file, mtime: stat.mtimeMs, snapshots: files }
  cache.key = key
  cache.doc = doc
  return doc
}

// ---------------------------------------------------------------------------
// 摘要：面板只需要读数，不要把 760 天全量序列塞给浏览器
// ---------------------------------------------------------------------------

function stripHtml(v) {
  return String(v)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function tone(cls) {
  if (cls === 'red') return 'up'
  if (cls === 'grn') return 'down'
  return 'flat'
}

function ymd(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`
}

function tail(arr, n) {
  return Array.isArray(arr) ? arr.slice(-n) : []
}

// DSH 0.4 校验 tool output 为 lossless JSON：-0 经 JSON 往返会变成 0，会被判为有损。
// Python 的 round(-0.001, 2) 会写出 -0.0，这里在 compact() 输出前统一归一（连同嵌套数组/对象）。
function lossless(v) {
  if (typeof v === 'number') return Object.is(v, -0) ? 0 : v
  if (Array.isArray(v)) return v.map(lossless)
  if (v && typeof v === 'object') {
    const o = {}
    for (const k of Object.keys(v)) o[k] = lossless(v[k])
    return o
  }
  return v
}

const KPI_PICK = [
  '0AMV 活跃市值',
  '上证指数',
  '深证成指',
  '沪深300',
  '创业板指',
  '科创综指',
  '科创50',
  '全 A 中位涨幅',
  '上涨 / 下跌',
  '站上 MA20',
  '成交额',
  '涨停 / 跌停',
  '两融余额',
]

// 国家队宽基 ETF 分组（与 market-dashboard/build.py 的 NT_ETF 对应）
const ETF_GROUPS = [
  { name: '沪深300', codes: ['510300.SH', '510310.SH', '510330.SH', '159919.SZ'] },
  { name: '上证50', codes: ['510050.SH'] },
  { name: '中证500', codes: ['510500.SH'] },
  { name: '中证1000', codes: ['512100.SH', '159845.SZ', '560010.SH', '159629.SZ'] },
  { name: '创业板', codes: ['159915.SZ'] },
  { name: '科创板', codes: ['588000.SH', '588080.SH', '588060.SH', '588220.SH'] },
]

function rollingMean(values, win) {
  const out = []
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i] || 0
    if (i >= win) sum -= values[i - win] || 0
    out.push(i >= win - 1 ? sum / win : null)
  }
  return out
}

// 成交额 → 当日 ÷ 20 日均值（放量倍数），再取尾部 N 天给面板画图
function etfBlock(nt, tailN = 90) {
  if (!nt || !Array.isArray(nt.total) || !nt.total.length) return null
  const days = nt.d || []
  const n = days.length
  const raw = Array.isArray(nt.series) ? nt.series : []
  const mean = (a) => (a.length ? a.reduce((s, x) => s + (x || 0), 0) / a.length : 0)
  const pack = (v) => {
    const ma = rollingMean(v, 20)
    const ratio = ma.map((m, i) => (m && m > 0 ? v[i] / m : null))
    const from = Math.max(0, n - tailN)
    return {
      v: v.slice(from).map((x) => Math.round(x || 0)),
      ma: ma.slice(from).map((x) => (x == null ? null : Math.round(x))),
      ratio: ratio.slice(from).map((x) => (x == null ? null : Number(x.toFixed(2)))),
      rawRatio: ratio,
    }
  }
  const group = (codes) => {
    const v = new Array(n).fill(0)
    for (const code of codes) {
      const s = raw.find((x) => x.code === code)
      const arr = s?.v || []
      for (let i = 0; i < n; i++) v[i] += Number.isFinite(arr[i]) ? arr[i] : 0
    }
    return v
  }
  const tot = pack(nt.total.map((x) => Number(x) || 0))
  const last = n - 1
  const base60 = mean(tot.v.slice(-65, -5)) || mean(tot.ma.filter((x) => x != null)) || 0
  const cur = Math.round(nt.total[last] || 0)
  const curR = tot.rawRatio[last] == null ? null : Number(tot.rawRatio[last].toFixed(2))
  const r5 = base60 ? Number((mean(tot.v.slice(-5)) / base60).toFixed(2)) : null
  return {
    d: days.slice(Math.max(0, n - tailN)),
    total: tot.v,
    ma20: tot.ma,
    ratio: tot.ratio,
    flags: tot.ratio.map((x) => x != null && x >= 1.8),
    cur,
    curR,
    r5,
    hot: nt.hot ?? null,
    p300: nt.p300 ?? null,
    judge: nt.judge || '',
    tag: nt.tag || '',
    groups: ETF_GROUPS.map((g) => {
      const v = group(g.codes)
      const p2 = pack(v)
      const b = mean(v.slice(-65, -5)) || 0
      return {
        name: g.name,
        n: g.codes.length,
        cur: Math.round(v[last] || 0),
        ratio: p2.rawRatio[last] == null ? null : Number(p2.rawRatio[last].toFixed(2)),
        r5: b ? Number((mean(v.slice(-5)) / b).toFixed(2)) : null,
        ratio_series: p2.ratio,
      }
    }),
  }
}

function compact(dir, doc) {
  const p = doc.payload
  const st = p.state || {}
  const gen = p.gen || ''
  const genAt = gen ? new Date(gen.replace(/-/g, '/')) : new Date(doc.mtime)
  const ageMin = Number.isFinite(genAt.getTime())
    ? Math.max(0, Math.round((Date.now() - genAt.getTime()) / 60000))
    : null

  const nowDate = ymd(new Date())
  const now = new Date()
  const weekday = now.getDay()
  const afterClose = now.getHours() * 60 + now.getMinutes() >= 19 * 60 + 30
  const tradingDay = weekday >= 1 && weekday <= 5
  // 收盘后（19:30 之后）仍是上一个交易日的数据，就算没跟上
  const stale = tradingDay && afterClose && p.date !== nowDate

  const kpiByName = new Map((p.kpi || []).map((k) => [k.t, k]))
  const kpi = KPI_PICK.map((n) => kpiByName.get(n)).filter(Boolean).map((k) => ({
    t: k.t,
    sub: k.sub || '',
    v: k.v,
    d: k.d || '',
    s: k.s || '',
    tone: tone(k.cls),
    dtone: tone(k.dcls),
    cls: k.cls || '',
    dcls: k.dcls || '',
  }))

  const amv = p.amv || {}
  const breadth = p.breadth || {}
  const limit = p.limit || {}
  const risk = (p.risk?.items || []).map((r) => ({
    t: stripHtml(r.t),
    v: r.v,
    p: typeof r.p === 'number' ? r.p : null,
    q: r.q || '',
    s: stripHtml(r.s || ''),
    color: r.color || '',
  }))

  const ind = (p.industry || []).filter((x) => typeof x.r20 === 'number')
  const byR20 = [...ind].sort((a, b) => b.r20 - a.r20)

  // 面板上的时间轴从 2024-09-24（924 行情起点）开始，两个主图共用同一个起点
  const START = '20240924'
  const since = (dates) => {
    if (!Array.isArray(dates)) return 0
    const i = dates.findIndex((x) => x >= START)
    return i < 0 ? 0 : i
  }
  const win = (arr, from) => (Array.isArray(arr) ? arr.slice(from) : [])
  const amvFrom = since(amv.d)
  const amvAbove = win(amv.above, amvFrom).map((x) => Boolean(x))

  const k = p.kline || null
  const klFrom = k ? since(k.d) : 0
  const kline = k
    ? {
        d: win(k.d, klFrom),
        o: win(k.o, klFrom),
        h: win(k.h, klFrom),
        l: win(k.l, klFrom),
        c: win(k.c, klFrom),
        amt: win(k.amt, klFrom),
        ma20: win(k.ma20, klFrom),
      }
    : null

  return lossless({
    ok: true,
    source: 'market-dashboard',
    dir,
    file: doc.file,
    date: p.date,
    weekday: p.weekday,
    gen,
    genAt: genAt.toISOString(),
    ageMin,
    stale,
    state: {
      name: st.name,
      pos: st.pos,
      score: st.score,
      fund: st.fund ? 1 : 0,
      breadth: typeof st.breadth === 'number' ? st.breadth : null,
      color: st.color,
    },
    kpi,
    read: (p.read || []).map(stripHtml).filter(Boolean),
    readHtml: p.read || [],
    foot: p.foot || '',
    amv: {
      d: win(amv.d, amvFrom),
      v: win(amv.v, amvFrom),
      ma13: win(amv.ma13, amvFrom),
      eq: win(amv.eq, amvFrom),
      above: amvAbove,
      from: START,
      tag: amv.tag || '',
      lastAbove: Boolean(amv.lastAbove),
    },
    kline,
    breadth: { d: tail(breadth.d, 120), v: tail(breadth.v, 120) },
    dist: p.dist
      ? { labels: p.dist.labels || [], vals: p.dist.vals || [], colors: p.dist.colors || [] }
      : null,
    limit: {
      up: limit.up ?? null,
      down: limit.down ?? null,
      broken: limit.broken ?? null,
      touched: limit.touched ?? null,
      ladder: (limit.ladder || []).map((x) => ({
        s: x.s,
        n: x.n,
        names: Array.isArray(x.names) ? x.names.slice(0, 6) : [],
      })),
    },
    lim: p.lim && Array.isArray(p.lim.sectors)
      ? {
          d: p.lim.d,
          up: p.lim.up ?? null,
          down: p.lim.down ?? null,
          broken: p.lim.broken ?? null,
          maxb: p.lim.maxb ?? null,
          seal: p.lim.seal ?? null,
          ladder: (p.lim.ladder || []).map((x) => ({
            b: x.b,
            n: x.n,
            names: Array.isArray(x.names) ? x.names.slice(0, 8) : [],
          })),
          sectors: (p.lim.sectors || []).slice(0, 12).map((s) => ({
            name: s.name,
            n: s.n,
            maxb: s.maxb,
            nb2: s.nb2,
            score: s.score,
            first: s.first ?? null,
            ot: s.ot ?? null,
            stocks: (s.stocks || []).slice(0, 10).map((k) => ({
              n: k.name || k.n,
              b: k.b,
              i: k.i || k.industry || '',
              s: k.s || '',
              t: k.t ?? null,
              o: k.o ?? 0,
              a: k.a ?? null,
              c: k.c ?? null,
            })),
          })),
        }
      : null,
    risk,
    size: p.size?.ok
      ? {
          d20: p.size.d20,
          d60: p.size.d60,
          big20: p.size.big20,
          small20: p.size.small20,
          big60: p.size.big60,
          small60: p.size.small60,
          d: tail(p.size.d, 160),
          v: tail(p.size.v, 160),
        }
      : null,
    style: (p.style?.quad || []).map((q) => ({ name: q.name, x: q.x, y: q.y, r20: q.r20 })),
    valuation: {
      erp: p.erp ? { cur: p.erp.cur, pct: p.erp.pct, tag: stripHtml(p.erp.tag || '') } : null,
      hspe: p.hspe ? { cur: p.hspe.cur, pct: p.hspe.pct, tag: stripHtml(p.hspe.tag || '') } : null,
    },
    etf: etfBlock(p.ntetf),
    // 国家队宽基 ETF 申购（份额变动折算净申赎）：排在 etf（宽基放量）之前展示
    ntaum: p.ntaum
      ? {
          d: tail(p.ntaum.d, 120),
          aum: tail(p.ntaum.aum, 120),
          flow: tail(p.ntaum.flow, 120),
          cur: p.ntaum.cur, f20: p.ntaum.f20, f5: p.ntaum.f5,
          chg20: p.ntaum.chg20, judge: p.ntaum.judge, tag: p.ntaum.tag,
          ld: p.ntaum.ld ?? null, lf: p.ntaum.lf ?? null,
          base20: p.ntaum.base20 ?? null, vol5: p.ntaum.vol5 ?? null,
          pct5: p.ntaum.pct5 ?? null, sig: p.ntaum.sig || '',
        }
      : null,
    review7: p.review7
      ? {
          d: p.review7.d || [],
          ind: (p.review7.ind || []).map((x) => ({
            n: x.n, p: x.p, f: x.f, z: x.z, cum: x.cum, fs: x.fs, zs: x.zs,
          })),
          days: (p.review7.days || []).map((x) => ({
            d: x.d, zt: x.zt, dt: x.dt, brk: x.brk, ms: x.ms, lb2: x.lb2,
            top: x.top || [], flow: x.flow || [], lead: x.lead || [],
          })),
          emo: (p.review7.emo || []).map((x) => ({
            d: x.d, zt: x.zt, dt: x.dt, brk: x.brk, seal: x.seal,
            p1: x.p1, pl: x.pl, yz: x.yz, yl: x.yl,
            yi: x.yi, early: x.early, late: x.late, zta: x.zta,
          })),
          theme: (p.review7.theme || []).map((x) => ({
            n: x.n, z: x.z || [], tot: x.tot, td: x.td,
          })),
          mf: p.review7.mf
            ? { d: p.review7.mf.d, in: p.review7.mf.in || [], out: p.review7.mf.out || [] }
            : null,
        }
      : null,
    // 短线增强：同花顺涨停池 / 人气榜 / 概念指数 + 本地龙虎榜（build.py → short_term.py）
    short: p.short || null,
    margin: p.margin
      ? {
          d: tail(p.margin.d, 250),
          v: tail(p.margin.v, 250),
          ma20: tail(p.margin.ma20, 250),
        }
      : null,
    industry: {
      all: ind
        .map((x) => ({ name: x.name, r1: x.r1, r20: x.r20, share: x.share, lu: x.lu || 0 }))
        .sort((a, b) => b.r1 - a.r1),
      strong: byR20.slice(0, 5).map((x) => ({ name: x.name, r20: x.r20 })),
      weak: byR20.slice(-5).reverse().map((x) => ({ name: x.name, r20: x.r20 })),
    },
    snapshots: doc.snapshots.slice(0, 10).map((s) => s.date),
    links: { dashboard: `${BASE}/dashboard` },
  })
}

// ---------------------------------------------------------------------------
// 更新：串行执行 python auto_update.py，避免点两下就跑两份
// ---------------------------------------------------------------------------

const pad2 = (n) => String(n).padStart(2, '0')

// 解释器优先级：config.python → OWSO_PYTHON → 看板工程上的既有 venv → PATH 里的 python。
// 计划任务 owso-dashboard-daily 用的是 02-量化环境 那个 venv（tushare 装在那里），
// PATH 上的 python 反而未必有依赖，所以 venv 必须排在 PATH 前面。
async function findPython(dir) {
  const roots = [
    path.resolve(dir, '..', '..', '02-量化环境', '.venv', 'Scripts', 'python.exe'),
    path.resolve(dir, '..', '.venv', 'Scripts', 'python.exe'),
    path.resolve(dir, '..', '..', '02-量化环境', '.venv', 'bin', 'python3'),
    path.resolve(dir, '..', '.venv', 'bin', 'python3'),
  ]
  for (const file of roots) {
    try {
      await fs.access(file)
      return file
    } catch {
      /* 下一个候选 */
    }
  }
  const names = process.platform === 'win32' ? ['python.exe', 'python3.exe'] : ['python3', 'python']
  const dirs = String(process.env.PATH || process.env.Path || '')
    .split(path.delimiter)
    .filter(Boolean)
  for (const dirName of dirs) {
    for (const name of names) {
      const file = path.join(dirName, name)
      try {
        await fs.access(file)
        return file
      } catch {
        /* 下一个 */
      }
    }
  }
  return 'python'
}

async function readTail(file, bytes = 6000) {
  try {
    const handle = await fs.open(file, 'r')
    try {
      const { size } = await handle.stat()
      const len = Math.min(bytes, size)
      const buf = Buffer.alloc(len)
      await handle.read(buf, 0, len, size - len)
      return buf.toString('utf8')
    } finally {
      await handle.close()
    }
  } catch {
    return ''
  }
}

// 子进程用「日志文件 fd」而不是管道接 stdout/stderr：
// 受限沙箱下 pipe 会 spawn EPERM，文件 fd 在沙箱内外都能跑，且顺手留下可追溯日志。
async function runUpdate(dir, pythonSetting, force, timeoutMs = 300_000) {
  const argv = ['auto_update.py']
  if (force) argv.push('--force')
  const exe = pythonSetting || (await findPython(dir))
  const started = Date.now()
  const now = new Date()
  const logDir = path.join(dir, 'logs')
  const logFile = path.join(logDir, `plugin_update_${now.getFullYear()}${pad2(now.getMonth() + 1)}.log`)
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`

  let handle = null
  let stdio = 'ignore'
  try {
    await fs.mkdir(logDir, { recursive: true })
    handle = await fs.open(logFile, 'a')
    await handle.appendFile(`\n===== ${stamp} plugin refresh${force ? ' --force' : ''} =====\n`)
    stdio = ['ignore', handle.fd, handle.fd]
  } catch {
    handle = null
    stdio = 'ignore'
  }

  const settle = async (result) => {
    if (handle) {
      await handle.close().catch(() => {})
      handle = null
    }
    return {
      ...result,
      logFile,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      log: await readTail(logFile),
    }
  }

  return await new Promise((resolve) => {
    let settled = false
    let child
    const finish = async (result) => {
      if (settled) return
      settled = true
      resolve(await settle(result))
    }
    try {
      child = spawn(exe, argv, {
        cwd: dir,
        windowsHide: true,
        stdio,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      })
    } catch (error) {
      finish({ code: -1, ok: false, error: `无法启动 ${exe}: ${error?.message || error}` })
      return
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        /* 已退出 */
      }
      finish({ code: -2, ok: false, error: `更新超时（${Math.round(timeoutMs / 1000)}s），已中止` })
    }, timeoutMs)
    child.on('error', (error) => {
      clearTimeout(timer)
      finish({ code: -1, ok: false, error: `无法启动 ${exe}: ${error?.message || error}` })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      finish({ code, ok: code === 0 })
    })
  })
}

// ---------------------------------------------------------------------------
// 插件
// ---------------------------------------------------------------------------

export function apply(ctx, config = {}) {
  const dir = config?.dir ? path.resolve(String(config.dir)) : DEFAULT_DIR
  const python = config?.python || process.env.OWSO_PYTHON || ''
  let running = null
  let nextRun = null

  const refresh = async (force) => {
    if (running) return { ok: false, busy: true, message: '已有一次更新在跑，等它结束', startedAt: running }
    running = new Date().toISOString()
    try {
      const result = await runUpdate(dir, python, force)
      let summary = null
      try {
        summary = compact(dir, await readLatest(dir))
      } catch {
        /* 更新失败时快照可能是旧的，摘要仍尽量给 */
      }
      return { ...result, summary }
    } finally {
      running = null
    }
  }

  async function handler(req, res) {
    const url = new URL(req.url || '/', 'http://localhost')
    const rest = decodeURIComponent(url.pathname.slice(BASE.length)) || '/'

    if (rest === '/api/summary') {
      try {
        return sendJson(res, 200, compact(dir, await readLatest(dir)))
      } catch (error) {
        return sendJson(res, error?.code === 'NO_SNAPSHOT' ? 404 : 500, {
          ok: false,
          error: error?.message || String(error),
          code: error?.code || 'ERROR',
          dir,
        })
      }
    }

    if (rest === '/api/refresh') {
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST')
        return sendJson(res, 405, { ok: false, error: '用 POST 触发更新' })
      }
      const force = url.searchParams.get('force') !== '0'
      const result = await refresh(force)
      return sendJson(res, 200, result)
    }

    if (rest === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        dir,
        python: python || (await findPython(dir)),
        running: Boolean(running),
        nextRun,
      })
    }

    if (rest === '/dashboard' || rest === '/dashboard/') {
      const file = path.join(dir, 'out', 'index.html')
      const stat = await fs.stat(file).catch(() => null)
      if (!stat || !stat.isFile()) return sendText(res, 404, '还没有生成看板：out/index.html 不存在')
      res.writeHead(200, {
        'content-type': TEXT.html,
        'content-length': stat.size,
        'cache-control': 'no-cache',
      })
      if (req.method === 'HEAD') return res.end()
      return createReadStream(file).pipe(res)
    }

    return sendJson(res, 404, { ok: false, error: 'not found', base: BASE })
  }

  const registerRoute = () => ctx.webServer.register({ kind: 'prefix', path: BASE, handler })
  if (typeof ctx.effect === 'function') ctx.effect(registerRoute)
  else registerRoute()

  // ------------------------------------------------------------------ tools
  const statusTool = {
    name: 'owso_status',
    description: '读 owso 市场看板的最新读数（数据日期、状态机仓位上限、0AMV 活筹、广度、涨停梯队、同花顺涨停池/连板晋级/强势概念/人气榜/龙虎榜、风险水位、申万强弱等）。只读，不触发更新。用户问“看板现在什么状态”“仓位多少”“0AMV 怎么样”“市场广度多少”“龙虎榜、连板、强势板块”时使用。',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    timeoutMs: 30_000,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_a, v) => [{ type: 'text', text: renderStatus(v) }],
    },
    async execute() {
      try {
        return compact(dir, await readLatest(dir))
      } catch (error) {
        return { ok: false, error: error?.message || String(error), dir }
      }
    },
  }

  const refreshTool = {
    name: 'owso_refresh',
    description: '重跑 owso 看板日更（python auto_update.py）：补本地 K 线缺口 → 拉 Tushare/新浪数据（含龙虎榜）→ 重算 0AMV 与五层指标 + 同花顺短线增强 → 重写 out/index.html 与快照。默认 force=true 跳过“看板已是最新”的短路强制重跑；但 19:00 前仍只按上一交易日处理，不会把盘中价当收盘。用户说“刷新看板”“更新数据”“把今天的行情补上”时使用。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        force: { type: 'boolean', description: '默认 true：跳过“看板已是最新”的短路强制重跑；19:00 前仍只处理上一交易日' },
        timeoutSec: { type: 'number', minimum: 30, maximum: 900, description: '超时秒数，默认 300，最大 900' },
      },
    },
    timeoutMs: 920_000,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_a, v) => [{ type: 'text', text: renderRefresh(v) }],
    },
    async execute(args) {
      const force = args?.force !== false
      const sec = Math.min(900, Math.max(30, Number(args?.timeoutSec) || 300))
      const result = await refreshWithTimeout(force, sec * 1000)
      return result
    },
  }

  async function refreshWithTimeout(force, timeoutMs) {
    if (running) return { ok: false, busy: true, error: '已有一次更新在跑', startedAt: running }
    running = new Date().toISOString()
    try {
      const result = await runUpdate(dir, python, force, timeoutMs)
      let summary = null
      try {
        summary = compact(dir, await readLatest(dir))
      } catch {
        /* 忽略：返回 log 让用户看 */
      }
      return { ...result, summary }
    } finally {
      running = null
    }
  }

  for (const tool of [statusTool, refreshTool]) ctx.tools.register(tool)

  // ------------------------------------------------------------------ timer
  // 默认 19:40，比 Windows 计划任务 owso-dashboard-daily（19:30）晚 10 分钟：
  // 任务正常跑完时这里只会「看板已是最新，无需更新」空转 1 秒；
  // 任务没跑（机器休眠、Tushare 当时抽风、任务被停用）时由这里补上。
  const schedule = config?.schedule
  if (schedule !== false) {
    const at = String(config?.time || '19:40')
    const [hh, mm] = at.split(':').map((x) => Number(x) || 0)
    const weekdays = Array.isArray(config?.weekdays) ? config.weekdays : [1, 2, 3, 4, 5]
    const arm = (ctx2) => {
      const now = new Date()
      let target = null
      for (let i = 0; i < 8 && !target; i += 1) {
        const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hh, mm, 0, 0)
        if (t > now && weekdays.includes(t.getDay())) target = t
      }
      if (!target) target = new Date(now.getTime() + 86400_000)
      const delay = Math.max(1000, target.getTime() - now.getTime())
      nextRun = `${target.getFullYear()}-${pad2(target.getMonth() + 1)}-${pad2(target.getDate())} ${pad2(target.getHours())}:${pad2(target.getMinutes())}`
      const dispose = ctx2.timeout(() => {
        refresh(false).catch(() => {})
        arm(ctx2)
      }, delay)
      return { target, dispose }
    }
    ctx.effect(() => {
      let handle = arm(ctx)
      return () => {
        try {
          handle.dispose()
        } catch {
          /* 已释放 */
        }
      }
    })
  }
}

// ---------------------------------------------------------------------------
// 对话里的渲染
// ---------------------------------------------------------------------------

function pct(v, digits = 1) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—'
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`
}

function renderStatus(v) {
  if (!v || v.ok === false) return `读不到看板：${v?.error || '未知错误'}（目录 ${v?.dir || '—'}）`
  const s = v.state || {}
  const L = []
  L.push(`**owso 看板 · ${v.date}（${v.weekday}）** · 生成 ${v.gen}${v.stale ? ' · ⚠️ 今日尚未更新' : ''}`)
  const brTxt = typeof s.breadth === 'number' && Number.isFinite(s.breadth)
    ? `${(s.breadth * 100).toFixed(1)}%`
    : '—'
  L.push(`**状态机：${s.name}** ｜ 仓位上限 ${s.pos}（${s.score}）｜ 资金轴 0AMV ${s.fund ? '在 MA13 上方' : '在 MA13 下方'} ｜ 广度轴 站上 MA20 ${brTxt}`)
  if (v.read?.length) L.push('', ...v.read.map((r) => `- ${r}`))
  L.push('')
  for (const k of v.kpi || []) L.push(`- ${k.t}：**${k.v}** ${k.d ? `（${k.d}）` : ''}${k.s ? ` · ${k.s}` : ''}`)
  const lim = v.limit || {}
  if (lim.up != null) {
    const lad = (lim.ladder || []).map((x) => `${x.s}板${x.n}`).join(' / ')
    L.push('', `**涨停 ${lim.up} / 跌停 ${lim.down}**，炸板率 ${lim.touched ? Math.round((lim.broken / lim.touched) * 100) : 0}%${lad ? `，梯队 ${lad}` : ''}`)
  }
  const SH = v.short
  if (SH && (SH.pool || SH.lhb)) {
    const fmtD = (x) => (x && String(x).length >= 8 ? `${String(x).slice(4, 6)}/${String(x).slice(6, 8)}` : (x || '—'))
    const ths = SH.thsD ? `${fmtD(SH.thsD)}${SH.lag ? `（落后 ${SH.lag} 个交易日）` : ''}` : '—'
    L.push('', `**短线增强 · 同花顺 ${ths}**`)
    if (SH.pool) {
      L.push(`- 涨停池 **${SH.pool.n}** 只（ST ${SH.pool.st}），封单合计 ${SH.pool.seal} 亿；最高 **${SH.ladder?.maxb ?? '—'} 连板**`)
    }
    if (SH.ladder) {
      const L2 = SH.ladder
      L.push(`- 连板晋级：1进2 **${L2.p1 == null ? '—' : L2.p1 + '%'}**（${L2.c1}/${L2.b1}）· 连板晋级 **${L2.pl == null ? '—' : L2.pl + '%'}**（${L2.cl}/${L2.b2}）· 昨停溢价 **${L2.yz == null ? '—' : (L2.yz > 0 ? '+' : '') + L2.yz + '%'}**（红盘率 ${L2.red ?? '—'}%）`)
      if (L2.lianban?.length) L.push(`- 连板核心：${L2.lianban.slice(0, 8).map((x) => `${x.n} ${x.b}板`).join('、')}`)
    }
    if (SH.sectors?.concepts?.length) {
      L.push(`- 强势概念（THS 5日）：${SH.sectors.concepts.slice(0, 6).map((x) => `${x.n} ${pct(x.r5)}${x.lu ? `（${x.lu}涨停）` : ''}`).join('、')}`)
    }
    if (SH.hot?.rows?.length) {
      L.push(`- 人气榜：${SH.hot.rows.slice(0, 6).map((x) => `${x.r}.${x.n} ${pct(x.p)}`).join('、')}（涨停 ${SH.hot.lu} · 新进 ${SH.hot.new}）`)
    }
    if (SH.lhb) {
      const H = SH.lhb
      L.push(`- 龙虎榜 ${fmtD(H.d)}：${H.n} 只上榜 · 净买 ${H.net > 0 ? '+' : ''}${H.net} 亿 · 机构 ${H.inst > 0 ? '+' : ''}${H.inst} 亿 · 净买 ${H.pos} 只` + (H.buy?.[0] ? `；买一 ${H.buy[0].n} ${H.buy[0].net > 0 ? '+' : ''}${H.buy[0].net} 亿` : ''))
    }
  }
  if (v.ntaum && v.ntaum.cur) {
    const N = v.ntaum
    const dd = (x) => (x ? `${String(x).slice(4, 6)}/${String(x).slice(6, 8)}` : '—')
    const yi = (x) => (x == null ? '—' : `${x > 0 ? '+' : ''}${Math.round(x).toLocaleString()} 亿`)
    L.push('', `**国家队宽基 ETF 申购**（份额 T+1，截至 ${dd(N.ld)}）：最新 ${N.lf == null ? '—' : `${N.lf > 0 ? '+' : ''}${N.lf} 亿`}`
      + ` · 5日 ${yi(N.f5)} · 20日 ${yi(N.f20)} · ${N.judge || '—'}`
      + ` · 5日申购强度 ${N.vol5 == null ? '—' : N.vol5.toFixed(2) + '×'}${N.pct5 == null ? '' : ` · 5日净申赎历史分位 ${N.pct5}%`} · ${N.sig || '—'}`
      + ` · 规模 ${Math.round(N.cur).toLocaleString()} 亿`)
  }
  if (v.risk?.length) {
    L.push('', '**风险水位**')
    for (const r of v.risk) L.push(`- ${r.t}：${r.v}${r.p != null ? `（${Math.round(r.p * 100)}% 分位）` : ''} → ${r.q}`)
  }
  if (v.industry?.strong?.length) {
    L.push('', `**20 日最强**：${v.industry.strong.map((x) => `${x.name} ${pct(x.r20)}`).join('、')}`)
    L.push(`**20 日最弱**：${v.industry.weak.map((x) => `${x.name} ${pct(x.r20)}`).join('、')}`)
  }
  if (v.size) L.push('', `**大小盘**：上证50 相对中证1000，20 日 ${v.size.d20 > 0 ? '+' : ''}${v.size.d20.toFixed(2)}pp · 60 日 ${v.size.d60 > 0 ? '+' : ''}${v.size.d60.toFixed(2)}pp`)
  if (v.valuation?.erp) L.push(`**股债性价比**：${v.valuation.erp.tag}`)
  if (v.valuation?.hspe) L.push(`**沪深300 估值**：${v.valuation.hspe.tag}`)
  L.push('', `完整看板：${v.links?.dashboard || '/owso/dashboard'}（浏览器打开）`)
  return L.join('\n')
}

function renderRefresh(v) {
  if (!v) return '更新没有返回结果'
  if (v.busy) return '已有一次更新在跑，稍等再试'
  const head = v.ok ? `✅ 更新完成，用时 ${v.seconds}s` : `❌ 更新失败（exit ${v.code}）${v.error ? `：${v.error}` : ''}`
  const L = [head]
  if (v.summary?.ok) {
    const s = v.summary.state
    L.push('', `数据日期 **${v.summary.date}（${v.summary.weekday}）** · 状态 **${s.name}** · 仓位上限 ${s.pos}`)
  }
  if (v.log) L.push('', '```', v.log.trim().split('\n').slice(-14).join('\n'), '```')
  return L.join('\n')
}

export { compact }
