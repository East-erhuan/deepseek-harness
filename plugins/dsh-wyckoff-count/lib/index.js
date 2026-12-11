import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyzePair } from './pnf.js'
import { loadSeries, DataError } from './tushare.js'
import { buildChartFile } from './chartfile.js'

export const name = 'wyckoff-count'
export const inject = ['webServer', 'tools']

const BASE = '/wyckoff-count'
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
  createReadStream(file).pipe(res)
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

async function apiPnf(url, res) {
  const code = url.searchParams.get('code') || ''
  const days = intParam(url.searchParams.get('days'), 720, 90, 5000)
  const adj = url.searchParams.get('adj') === 'none' ? 'none' : 'qfq'
  const box = Number(url.searchParams.get('box')) || 0
  const reversal = intParam(url.searchParams.get('reversal'), 3, 1, 10)
  try {
    const series = await loadSeries(code, { days, adj })
    const { daily, weekly, resonance } = analyzePair(series.bars, { box, reversal })
    sendJson(res, 200, {
      ok: true,
      code: series.tsCode,
      name: series.info?.name || '',
      industry: series.info?.industry || '',
      adj,
      bars: series.bars.length,
      days,
      lastClose: daily.lastClose,
      analysis: daily,
      weekly,
      resonance,
    })
  } catch (error) {
    const status = error?.code === 'BAD_INPUT' ? 400 : error?.code === 'EMPTY' ? 404 : 502
    sendJson(res, status, { ok: false, error: error?.message || String(error), code: error?.code || 'ERROR' })
  }
}

// ---------------------------------------------------------------------------
// 保存点数图到本地文件夹
// ---------------------------------------------------------------------------

const PLUGIN_DIR = fileURLToPath(new URL('..', import.meta.url))
const DEFAULT_SAVE_DIR = process.env.WYCKOFF_SAVE_DIR || path.resolve(PLUGIN_DIR, '..', 'reports', '威科夫图')

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 40)

/** 只接受绝对路径，且必须能创建；相对路径一律按默认目录处理，避免写进插件包内。 */
async function resolveSaveDir(raw) {
  const dir = raw && path.isAbsolute(raw) ? path.resolve(raw) : DEFAULT_SAVE_DIR
  await fs.mkdir(dir, { recursive: true })
  const st = await fs.stat(dir)
  if (!st.isDirectory()) throw Object.assign(new Error(`不是文件夹：${dir}`), { code: 'BAD_INPUT' })
  return dir
}

async function saveChart({ code, days = 720, adj = 'qfq', box = 0, reversal = 3, dir = '', scheme = 'light', withJson = true }) {
  const series = await loadSeries(code, { days, adj })
  const { daily, weekly, resonance } = analyzePair(series.bars, { box, reversal })
  const outDir = await resolveSaveDir(dir)
  const stamp = String(daily.range?.endDate || '').replace(/-/g, '') || 'unknown'
  const base = `${safeName(series.tsCode.slice(0, 6))}-${safeName(series.info?.name || '')}-${stamp}`
  const file = buildChartFile(daily, {
    tsCode: series.tsCode,
    name: series.info?.name || '',
    adj,
    scheme,
    title: `${series.tsCode} ${series.info?.name || ''} 威科夫点数图`,
  })
  if (!file) throw Object.assign(new Error('点数图为空，无法保存'), { code: 'EMPTY' })

  const svgPath = path.join(outDir, `${base}.svg`)
  await fs.writeFile(svgPath, file.svg, 'utf8')
  const files = [{ kind: 'svg', path: svgPath, bytes: Buffer.byteLength(file.svg) }]

  if (withJson) {
    const jsonPath = path.join(outDir, `${base}.json`)
    const payload = {
      savedAt: new Date().toISOString(),
      code: series.tsCode,
      name: series.info?.name || '',
      industry: series.info?.industry || '',
      adj,
      box: daily.box,
      reversal: daily.reversal,
      width: file.width,
      height: file.height,
      summary: compact(series, daily, { weekly, resonance }),
    }
    await fs.writeFile(jsonPath, JSON.stringify(payload, null, 1), 'utf8')
    files.push({ kind: 'json', path: jsonPath, bytes: Buffer.byteLength(JSON.stringify(payload)) })
  }

  return { ok: true, dir: outDir, name: series.info?.name || '', code: series.tsCode, width: file.width, height: file.height, files }
}

async function apiSave(req, res, url) {
  let body = {}
  if (req.method === 'POST') {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 64 * 1024) {
        return sendJson(res, 413, { ok: false, error: '请求体过大', code: 'BAD_INPUT' })
      }
      chunks.push(chunk)
    }
    try {
      body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
    } catch {
      return sendJson(res, 400, { ok: false, error: 'JSON 解析失败', code: 'BAD_INPUT' })
    }
  }
  const pick = (k, fallback) => (body[k] ?? url.searchParams.get(k) ?? fallback)
  try {
    const result = await saveChart({
      code: String(pick('code', '')),
      days: intParam(pick('days', 720), 720, 90, 5000),
      adj: pick('adj', 'qfq') === 'none' ? 'none' : 'qfq',
      box: Number(pick('box', 0)) || 0,
      reversal: intParam(pick('reversal', 3), 3, 1, 10),
      dir: String(pick('dir', '') || ''),
      scheme: pick('scheme', 'light') === 'dark' ? 'dark' : 'light',
      withJson: String(pick('json', '1')) !== '0',
    })
    sendJson(res, 200, result)
  } catch (error) {
    const status = error?.code === 'BAD_INPUT' ? 400 : error?.code === 'EMPTY' ? 404 : 502
    sendJson(res, status, { ok: false, error: error?.message || String(error), code: error?.code || 'ERROR' })
  }
}

async function handler(req, res) {
  const url = new URL(req.url || '/', 'http://localhost')
  const rest = decodeURIComponent(url.pathname.slice(BASE.length)) || '/'
  if (rest === '/api/pnf') return apiPnf(url, res)
  if (rest === '/api/save') return apiSave(req, res, url)
  if (rest === '/api/health') {
    return sendJson(res, 200, { ok: true, token: Boolean(process.env.WYCKOFF_TUSHARE_TOKEN), base: BASE, saveDir: DEFAULT_SAVE_DIR })
  }
  const rel = rest === '/' || rest === '' ? 'index.html' : rest.replace(/^\/+/, '')
  const file = await safeFile(PUBLIC_DIR, rel)
  if (!file) return sendText(res, 404, 'Not found')
  return serveFile(req, res, file)
}

// ---------------------------------------------------------------------------
// 工具：给对话里的 agent 用，只回摘要，不回整张点数图（列数太多会吃掉上下文）
// ---------------------------------------------------------------------------

const r2 = (v) => Math.round(v * 100) / 100

function compact(series, analysis, extra = {}) {
  const a = analysis
  return {
    code: series.tsCode,
    name: series.info?.name || '',
    industry: series.info?.industry || '',
    range: `${a.range.startDate} → ${a.range.endDate}（${a.bars} 根日线）`,
    lastClose: a.lastClose,
    box: a.box,
    reversal: a.reversal,
    columns: a.totalColumns,
    phase: a.phase?.label || '',
    phaseCode: a.phase?.code || '',
    position: a.position ? { pct: a.position.pct, label: a.position.label } : null,
    support: a.horizontal?.support ?? null,
    resistance: a.horizontal?.resistance ?? null,
    horizontal: a.horizontal
      ? {
        width: a.horizontal.width,
        height: a.horizontal.height,
        count: a.horizontal.count,
        target: a.horizontal.target,
        direction: a.horizontal.direction,
        support: a.horizontal.support,
        resistance: a.horizontal.resistance,
        countLine: a.horizontal.countLine,
        breakoutUp: a.horizontal.breakoutUp,
        breakoutDown: a.horizontal.breakoutDown,
        baseRange: `${a.horizontal.startDate} → ${a.horizontal.endDate}`,
        narrow: a.horizontal.narrow,
        reliable: a.horizontal.reliable,
        beyondRange: Boolean(a.horizontal.beyondRange),
        note: a.horizontal.note,
      }
      : null,
    vertical: a.vertical
      ? { boxes: a.vertical.boxes, columns: a.vertical.legColumns, count: a.vertical.count, target: a.vertical.target, direction: a.vertical.direction, reliable: a.vertical.reliable }
      : null,
    plan: a.plan
      ? {
        direction: a.plan.direction,
        entry: a.plan.entry,
        stop: a.plan.stop,
        risk: a.plan.risk,
        target: a.plan.target,
        target2: a.plan.target2,
        riskPct: a.plan.riskPct,
        rewardPct: a.plan.rewardPct,
        rr: a.plan.rr,
        etaDays: a.plan.etaDays,
        volRatio: a.plan.volRatio,
        source: a.plan.source,
        conditional: a.plan.conditional,
        trigger: a.plan.trigger,
        stopClamped: Boolean(a.plan.stopClamped),
        note: a.plan.note,
      }
      : null,
    planNote: a.planNote || null,
    confidence: a.confidence,
    events: (a.events || []).map((e) => `${e.label}@${e.date}`),
    volume: a.volume
      ? {
        avgPerDay: a.volume.avgPerDay,
        lastPerDay: a.volume.lastPerDay,
        latestRatio: a.volume.latestRatio,
        verdict: a.volume.verdict,
        bearish: a.volume.bearish,
        bullish: a.volume.bullish,
        divergences: (a.volume.divergences || []).map((d) => ({ type: d.type, label: d.label, bias: d.bias, date: d.date, price: d.price, ratio: d.ratio, note: d.note })),
      }
      : null,
    volumeProfile: a.volumeProfile
      ? { poc: a.volumeProfile.poc, top: (a.volumeProfile.top || []).map((t) => ({ price: t.price, high: t.high, share: t.share })) }
      : null,
    weekly: extra.weekly || null,
    resonance: extra.resonance || null,
  }
}

function renderReport(v) {
  const L = []
  L.push(`**${v.code} ${v.name || ''}${v.industry ? `（${v.industry}）` : ''}** · 前复权 · ${v.range}`)
  L.push(`点数图：格子 ${v.box} 元 / ${v.reversal} 格反转 / 共 ${v.columns} 列 · 最新收盘 ${v.lastClose}`)
  if (!v.horizontal) {
    L.push('', `结构不足：${v.confidence?.reasons?.join('；') || '点数图列数太少'}`)
    return [{ type: 'text', text: L.join('\n') }]
  }
  L.push('', `**阶段**：${v.phase}${v.position ? `｜价格处于${v.position.label}（${v.position.pct}%）` : ''}`)
  const h = v.horizontal
  L.push(`**区间**：支撑 ${h.support} / 阻力 ${h.resistance}（计数线 ${h.countLine}，宽 ${h.width} 列 × 高 ${h.height} 格，${h.baseRange}）`)
  const targetTxt = h.target === null ? '不可用' : `**${h.target}**`
  L.push(`**水平计数**：${h.width} 列 × ${v.reversal} × ${v.box} = ${r2(h.count)} 元 → 目标 ${targetTxt}`)
  if (h.note) L.push(`> ${h.note}`)
  if (v.vertical) L.push(`**垂直计数**：${v.vertical.boxes} 格 × ${v.reversal} × ${v.box} = ${r2(v.vertical.count)} 元 → 目标 **${v.vertical.target}**`)
  if (v.plan) {
    const up = v.plan.direction === 'up'
    const eta = v.plan.etaDays > 250 ? '> 1 年' : `约 ${v.plan.etaDays} 个交易日`
    L.push('', `**交易计划**（${up ? '做多' : '做空'}，${v.plan.conditional ? `条件单：${v.plan.trigger}` : '已触发'}，目标来自${v.plan.source === 'horizontal' ? '水平计数' : '垂直计数'}）`)
    L.push(`- 入场 ${v.plan.entry}｜止损 ${v.plan.stop}（${up ? '-' : '+'}${v.plan.riskPct}%）`)
    L.push(`- 目标 ${v.plan.target}（${up ? '+' : '-'}${v.plan.rewardPct}%）｜盈亏比 ${v.plan.rr}`)
    if (v.plan.target2) L.push(`- 第二目标 ${v.plan.target2}`)
    L.push(`- 参考用时 ${eta}｜近 5 日量比 ${v.plan.volRatio}×`)
    if (v.plan.note) L.push(`- ${v.plan.note}`)
  } else {
    L.push('', `**交易计划**：${v.planNote || '无有效计数目标，不给计划——这种结构更适合等区间重新成形。'}`)
  }
  if (v.events?.length) L.push('', `**信号**：${v.events.join('、')}`)
  L.push('', `**置信度**：${v.confidence.score}/100（${v.confidence.grade}）—— ${v.confidence.reasons.join('；')}`)
  if (v.weekly) {
    const w = v.weekly
    L.push('', `**周线**（格子 ${w.box} 元 / ${w.columns} 列 / ${w.bars} 根周线）：${w.phase}${w.position ? `｜${w.position.label}（${w.position.pct}%）` : ''}`)
    L.push(`- 支撑 ${w.support ?? '—'} / 阻力 ${w.resistance ?? '—'}（宽 ${w.width ?? '—'} 列 × 高 ${w.height ?? '—'} 格）｜周线计数目标 ${w.target ?? '不可用'}${w.targetDirection ? `（${w.targetDirection === 'up' ? '向上' : '向下'}）` : ''}`)
  }
  if (v.resonance) L.push(`**周期共振**：${v.resonance.label} — ${v.resonance.note}`)
  if (v.volume) {
    L.push('', `**量价**：最近一列日均量 ${v.volume.latestRatio}× 样本均量｜${v.volume.verdict.label} — ${v.volume.verdict.note}`)
    for (const d of (v.volume.divergences || []).slice(-3)) {
      L.push(`- ${d.date} ${d.label}（${d.price}，日均量 ${Math.round(d.ratio * 100)}%）：${d.note}`)
    }
  }
  if (v.volumeProfile?.poc != null) {
    L.push(`**成交量分布**：POC ${v.volumeProfile.poc}（占 ${v.volumeProfile.top?.[0]?.share ?? '—'}%）；高量档 ${(v.volumeProfile.top || []).map((t) => t.price).join(' / ')}`)
  }
  L.push('', '数据：Tushare daily + adj_factor（手动前复权）。威科夫计数给出的是量度目标，不是保证，止损纪律优先。')
  return [{ type: 'text', text: L.join('\n') }]
}

function pickArgs(args, spec) {
  const out = {}
  for (const [key, rule] of Object.entries(spec)) {
    const raw = args?.[key]
    if (raw === undefined || raw === null || raw === '') {
      if (rule.required) throw new DataError(`缺少参数 ${key}`, 'BAD_INPUT')
      continue
    }
    if (rule.type === 'number') {
      const n = Number(raw)
      if (!Number.isFinite(n)) throw new DataError(`参数 ${key} 必须是数字`, 'BAD_INPUT')
      out[key] = n
    } else {
      out[key] = String(raw)
    }
  }
  return out
}

const ANALYZE_SCHEMA = {
  code: { type: 'string', required: true },
  days: { type: 'number' },
  adj: { type: 'string' },
  box: { type: 'number' },
  reversal: { type: 'number' },
}

async function runAnalyze(args) {
  const a = pickArgs(args, ANALYZE_SCHEMA)
  const days = intParam(a.days, 720, 90, 5000)
  const adj = a.adj === 'none' ? 'none' : 'qfq'
  const reversal = intParam(a.reversal, 3, 1, 10)
  const series = await loadSeries(a.code, { days, adj })
  const { daily, weekly, resonance } = analyzePair(series.bars, { box: a.box || 0, reversal })
  const value = compact(series, daily, { weekly, resonance })
  value.grade = daily.confidence.grade
  return value
}

const TOOLS = [
  {
    name: 'wyckoff_pnf_analyze',
    description: '用威科夫点数图（P&F）计数法分析一只 A 股：拉取 Tushare 前复权日线，自动选格子大小，画出点数图结构，给出阶段判定、支撑阻力、水平计数与垂直计数目标价、止损与盈亏比、置信度；附带每列成交量与量价背离判定、成交量分布（POC），以及周线/日线双周期共振过滤。用户给出股票代码并问目标价/点数图/威科夫计数/量价背离/多周期共振时使用。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['code'],
      properties: {
        code: { type: 'string', description: '股票代码，如 600519、000001.SZ、sh600519' },
        days: { type: 'number', description: '回看自然日数，默认 720（约 2 年），范围 90–5000' },
        adj: { type: 'string', enum: ['qfq', 'none'], description: 'qfq=前复权（默认），none=不复权' },
        box: { type: 'number', description: '格子大小（元）；不填则按 ATR 自动选择' },
        reversal: { type: 'number', description: '反转格数，默认 3，常用 1/2/3/5' },
      },
    },
    timeoutMs: 120_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        required: ['code', 'phase', 'confidence'],
        properties: {
          code: { type: 'string' },
          name: { type: 'string' },
          industry: { type: 'string' },
          phase: { type: 'string' },
          lastClose: { type: 'number' },
          box: { type: 'number' },
          reversal: { type: 'number' },
          columns: { type: 'number' },
          position: {},
          horizontal: {},
          vertical: {},
          plan: {},
          confidence: {},
          weekly: {},
          resonance: {},
          volume: {},
          volumeProfile: {},
          events: { type: 'array' },
        },
      },
      render: (_args, value) => renderReport(value),
    },
    async execute(args) {
      return runAnalyze(args)
    },
  },
  {
    name: 'wyckoff_pnf_batch',
    description: '对一组 A 股代码批量跑威科夫点数图计数，返回每只票的阶段、水平计数目标价、盈亏比与置信度，用于比较谁的目标空间更大。最多 12 只。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['codes'],
      properties: {
        codes: { type: 'array', items: { type: 'string' }, description: '股票代码数组，最多 12 个' },
        days: { type: 'number', description: '回看自然日数，默认 720' },
        reversal: { type: 'number', description: '反转格数，默认 3' },
      },
    },
    timeoutMs: 180_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        required: ['rows'],
        properties: {
          rows: { type: 'array', items: { type: 'object' } },
          errors: { type: 'array', items: { type: 'object' } },
        },
      },
      render: (_args, value) => {
        const head = '| 代码 | 名称 | 阶段 | 计数(元) | 目标 | 现价 | 空间 | 盈亏比 | 置信度 |\n|---|---|---|---|---|---|---|---|---|'
        const rows = value.rows.map((r) => {
          const upside = r.plan && r.lastClose ? `${(((r.plan.target - r.lastClose) / r.lastClose) * 100).toFixed(1)}%` : '—'
          return `| ${r.code} | ${r.name || ''} | ${r.phase || '—'} | ${r.horizontal?.count ?? '—'} | ${r.plan?.target ?? '—'} | ${r.lastClose} | ${upside} | ${r.plan?.rr ?? '—'} | ${r.confidence.score}${r.confidence.grade} |`
        })
        const errs = value.errors?.length ? `\n\n失败：${value.errors.map((e) => `${e.code}（${e.error}）`).join('；')}` : ''
        return [{ type: 'text', text: `${head}\n${rows.join('\n')}${errs}` }]
      },
    },
    async execute(args) {
      const codes = Array.isArray(args?.codes) ? args.codes.slice(0, 12) : []
      if (!codes.length) throw new DataError('codes 不能为空', 'BAD_INPUT')
      const days = intParam(args?.days, 720, 90, 5000)
      const reversal = intParam(args?.reversal, 3, 1, 10)
      const rows = []
      const errors = []
      for (const code of codes) {
        try {
          const series = await loadSeries(code, { days, adj: 'qfq' })
          const { daily, weekly, resonance } = analyzePair(series.bars, { reversal })
          rows.push({ ...compact(series, daily, { weekly, resonance }), grade: daily.confidence.grade })
        } catch (error) {
          errors.push({ code: String(code), error: error?.message || String(error) })
        }
      }
      rows.sort((x, y) => (y.confidence?.score || 0) - (x.confidence?.score || 0))
      return { rows, errors }
    },
  },
  {
    name: 'wyckoff_pnf_save',
    description: '把一只 A 股的威科夫点数图保存到本地文件夹：生成独立 SVG（带页眉、阶段带、基数区间、计数目标与成交量带）以及同名 JSON 摘要。用户说「保存点数图」「导出这张图到本地」「把图存下来」时使用。默认存到插件同级的 reports/威科夫图 目录，可用 dir 指定其它绝对路径。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['code'],
      properties: {
        code: { type: 'string', description: '股票代码，如 600519、000001.SZ' },
        days: { type: 'number', description: '回看自然日数，默认 720' },
        adj: { type: 'string', enum: ['qfq', 'none'], description: 'qfq=前复权（默认）' },
        box: { type: 'number', description: '格子大小（元）；不填按 ATR 自动选' },
        reversal: { type: 'number', description: '反转格数，默认 3' },
        dir: { type: 'string', description: '保存目录的绝对路径；不填则用默认目录' },
        scheme: { type: 'string', enum: ['light', 'dark'], description: '配色，默认 light' },
        json: { type: 'boolean', description: '是否同时保存 JSON 摘要，默认 true' },
      },
    },
    timeoutMs: 120_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        required: ['ok', 'dir', 'files'],
        properties: {
          ok: { type: 'boolean' },
          dir: { type: 'string' },
          code: { type: 'string' },
          name: { type: 'string' },
          width: { type: 'number' },
          height: { type: 'number' },
          files: { type: 'array', items: { type: 'object' } },
        },
      },
      render: (_args, value) => {
        const lines = [
          `已保存 ${value.code || ''} ${value.name || ''} 的点数图`,
          `目录：${value.dir}`,
          ...(value.files || []).map((f) => `- ${String(f.kind).toUpperCase()}：${f.path}（${Math.round((f.bytes || 0) / 1024)} KB）`),
        ]
        if (value.width) lines.push('', `尺寸：${value.width}×${value.height}px，可直接用浏览器或看图工具打开。`)
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(args) {
      const a = pickArgs(args, { ...ANALYZE_SCHEMA, dir: { type: 'string' }, scheme: { type: 'string' } })
      return saveChart({
        code: a.code,
        days: intParam(a.days, 720, 90, 5000),
        adj: a.adj === 'none' ? 'none' : 'qfq',
        box: a.box || 0,
        reversal: intParam(a.reversal, 3, 1, 10),
        dir: a.dir || '',
        scheme: a.scheme === 'dark' ? 'dark' : 'light',
        withJson: args?.json !== false,
      })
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
}
