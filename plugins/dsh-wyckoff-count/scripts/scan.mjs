#!/usr/bin/env node
// 全市场威科夫点数图扫描（只算不画图）
//
// 数据：本地 SQLite（E:\Quant\db\local_kline.db，daily + adj_factor）+ Tushare stock_basic / daily_basic
// 算法：与插件同一份引擎 lib/pnf.js 的 analyzePair（日线 + 周线共振）
//
// 用法：
//   node scripts/scan.mjs                       # 默认 600 日线窗口，输出 reports/全市场威科夫扫描.html/.csv/.json
//   node scripts/scan.mjs --days 720 --min-conf 60 --top 30
//   node scripts/scan.mjs --codes 603606,600519 # 只跑指定代码（调试用）
//   node scripts/scan.mjs --apply-charts 8      # 额外把前 8 名画成 HTML 图（调用 scripts/report.mjs）

import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { analyzePair } from '../lib/pnf.js'
import { call, normalizeCode } from '../lib/tushare.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const REPORTS = path.resolve(ROOT, '..', 'reports')
const DB_FILE = process.env.WYCKOFF_DB || 'E:/Quant/db/local_kline.db'

/* ---------------- 参数 ---------------- */
const argv = process.argv.slice(2)
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`)
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1]
  const inline = argv.find((a) => a.startsWith(`--${name}=`))
  return inline ? inline.slice(name.length + 3) : dflt
}
const DAYS = Number(arg('days', 600))
const REVERSAL = Number(arg('reversal', 3))
const MIN_CONF = Number(arg('min-conf', 55))
const MIN_RR = Number(arg('min-rr', 1.2))
const MIN_AMOUNT = Number(arg('min-amount', 30000)) // 千元，= 3000 万元日均成交额
const MIN_CIRC_MV = Number(arg('min-mv', 150000)) // 万元，= 15 亿流通市值
const TOP = Number(arg('top', 40))
const APPLY_CHARTS = Number(arg('apply-charts', 0))
const ONLY = arg('codes', '')
const OUT = arg('out', path.join(REPORTS, '全市场威科夫扫描.html'))

const t0 = Date.now()
const log = (...a) => console.log(...a)

/* ---------------- 1. 基础信息 ---------------- */
log('① 读取股票列表与市值 …')
const basics = await call('stock_basic', { list_status: 'L' }, 'ts_code,name,industry,market,list_date,area')
const info = new Map(basics.map((b) => [b.ts_code, b]))
log(`   stock_basic：${basics.length} 只在市`)

const latestDate = (() => {
  const db = new DatabaseSync(DB_FILE, { readOnly: true })
  const r = db.prepare('SELECT MAX(trade_date) d FROM daily').get()
  db.close()
  return r.d
})()
log(`   本地库最新交易日：${latestDate}`)

let dailyBasic = []
try {
  dailyBasic = await call('daily_basic', { trade_date: latestDate }, 'ts_code,close,total_mv,circ_mv,turnover_rate,pe_ttm')
} catch (e) {
  log(`   ! daily_basic 取数失败（${e.message}），市值过滤降级为只用成交额`)
}
const mvOf = new Map(dailyBasic.map((d) => [d.ts_code, d]))
log(`   daily_basic：${dailyBasic.length} 行`)

/* ---------------- 2. 逐票计算 ---------------- */
const since = (() => {
  const d = new Date(`${latestDate.slice(0, 4)}-${latestDate.slice(4, 6)}-${latestDate.slice(6, 8)}T00:00:00+08:00`)
  d.setDate(d.getDate() - Math.ceil(DAYS * 1.55))
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
})()

const db = new DatabaseSync(DB_FILE, { readOnly: true })
const qBars = db.prepare(`SELECT d.trade_date, d.open, d.high, d.low, d.close, d.vol, d.amount, a.adj_factor
  FROM daily d LEFT JOIN adj_factor a ON a.ts_code = d.ts_code AND a.trade_date = d.trade_date
  WHERE d.ts_code = ? AND d.trade_date >= ? ORDER BY d.trade_date`)

const want = ONLY ? ONLY.split(/[,，\s]+/).filter(Boolean).map((c) => normalizeCode(c)) : null
const codeList = want
  ? want
  : db.prepare('SELECT DISTINCT ts_code FROM daily WHERE trade_date >= ?').all(since).map((r) => r.ts_code).sort()

log(`② 逐票计算 ${codeList.length} 只（窗口 ${DAYS} 个交易日，反转 ${REVERSAL} 格）…`)

const skip = { bj: 0, st: 0, new: 0, short: 0, price: 0, amount: 0, mv: 0, nobars: 0, err: 0 }
const rows = []
let done = 0

for (const code of codeList) {
  done += 1
  if (done % 500 === 0) {
    const el = ((Date.now() - t0) / 1000).toFixed(0)
    log(`   ${done}/${codeList.length}  用时 ${el}s  命中 ${rows.length}`)
  }
  const b = info.get(code)
  if (!want) {
    if (code.endsWith('.BJ')) { skip.bj += 1; continue }
    if (!b) { skip.nobars += 1; continue }
    if (/ST|\*|退/.test(b.name)) { skip.st += 1; continue }
    const listed = b.list_date ? Number(b.list_date) : 0
    if (listed && listed > Number(since)) { skip.new += 1; continue }
  }

  const raw = qBars.all(code, since)
  if (raw.length < 250) { skip.short += 1; continue }
  const last = raw[raw.length - 1]
  const lastAdj = raw.findLast?.((r) => r.adj_factor)?.adj_factor ?? raw.filter((r) => r.adj_factor).at(-1)?.adj_factor
  if (!lastAdj) { skip.nobars += 1; continue }

  const bars = raw
    .filter((r) => r.close > 0 && r.high >= r.low)
    .map((r) => {
      const k = r.adj_factor ? r.adj_factor / lastAdj : 1
      return {
        date: r.trade_date,
        open: +(r.open * k).toFixed(3),
        high: +(r.high * k).toFixed(3),
        low: +(r.low * k).toFixed(3),
        close: +(r.close * k).toFixed(3),
        vol: r.vol || 0,
        amount: r.amount || 0,
      }
    })
  const tail = bars.slice(-DAYS)
  if (tail.length < 250) { skip.short += 1; continue }

  const close = tail.at(-1).close
  if (!want && close < 2) { skip.price += 1; continue }
  const avgAmount = tail.slice(-20).reduce((s, x) => s + (x.amount || 0), 0) / Math.min(20, tail.length)
  if (!want && avgAmount < MIN_AMOUNT) { skip.amount += 1; continue }
  const mv = mvOf.get(code)
  if (!want && mv && mv.circ_mv != null && Number(mv.circ_mv) < MIN_CIRC_MV) { skip.mv += 1; continue }

  let pair
  try {
    pair = analyzePair(tail, { reversal: REVERSAL })
  } catch (e) {
    skip.err += 1
    continue
  }
  const a = pair.daily
  const h = a.horizontal
  const p = a.plan
  const vol = a.volume
  const res = pair.resonance

  const dirUp = p ? p.direction === 'up' : a.bias === 'up'
  const volAgree = vol ? (dirUp ? vol.bullish > vol.bearish : vol.bearish > vol.bullish) : false

  const reward = p?.rewardPct ?? 0
  const triggerGap = p ? Math.abs(p.entry - close) / Math.max(1e-9, close) : 1
  // 「机会大」= 判断可信 + 离触发不远 + 量价配合 + 目标幅度不过分。
  // 盈亏比在条件单里会被 12% 风险上限稀释成目标/12，所以只给小权重。
  let score = a.confidence.score * 0.5
  score += Math.min(Math.max(reward, 0), 60) * 0.3
  score += Math.min(p?.rr ?? 0, 4) * 2
  if (res.code.startsWith('aligned')) score += 6
  else if (res.code === 'pullback') score += 2
  if (volAgree) score += 4
  if (a.phase?.code === 'markup') score += 8
  else if (a.phase?.code === 'accumulation-late') score += 5
  score += triggerGap <= 0.03 ? 10 : triggerGap <= 0.08 ? 6 : triggerGap <= 0.15 ? 3 : 0
  if (reward > 100) score -= 10
  if (p && p.riskPct > 14) score -= 3

  const quality = h && h.reliable ? '可靠' : h && h.width >= 6 && h.height <= 16 ? '参考' : '偏弱'
  const tradeable = Boolean(
    p &&
    h &&
    quality !== '偏弱' &&
    p.target != null &&
    !h.beyondRange &&
    p.rewardPct >= 15 &&
    p.rewardPct <= 90 &&
    p.riskPct <= 16 &&
    !res.code.startsWith('counter') &&
    a.confidence.score >= MIN_CONF &&
    p.rr >= MIN_RR,
  )

  rows.push({
    code,
    name: b?.name || '',
    industry: b?.industry || '',
    close,
    bars: tail.length,
    range: `${a.range.startDate}→${a.range.endDate}`,
    phase: a.phase?.label || '',
    phaseCode: a.phase?.code || '',
    positionPct: a.position?.pct ?? null,
    positionLabel: a.position?.label || '',
    box: a.box,
    columns: a.totalColumns,
    support: h?.support ?? null,
    resistance: h?.resistance ?? null,
    baseRange: h ? `${h.startDate}→${h.endDate}` : '',
    width: h?.width ?? null,
    height: h?.height ?? null,
    countLine: h?.countLine ?? null,
    hTarget: h?.target ?? null,
    hReliable: h?.reliable ?? false,
    quality,
    hNarrow: h?.narrow ?? false,
    beyondRange: Boolean(h?.beyondRange),
    vTarget: a.vertical?.target ?? null,
    direction: p?.direction ?? (a.bias === 'up' ? 'up' : 'down'),
    entry: p?.entry ?? null,
    stop: p?.stop ?? null,
    riskPct: p?.riskPct ?? null,
    target: p?.target ?? null,
    target2: p?.target2 ?? null,
    rewardPct: p?.rewardPct ?? null,
    triggerGap: p ? Math.round((Math.abs(p.entry - close) / Math.max(1e-9, close)) * 1000) / 10 : null,
    rr: p?.rr ?? null,
    etaDays: p?.etaDays ?? null,
    conditional: Boolean(p?.conditional),
    trigger: p?.trigger || '',
    stopClamped: Boolean(p?.stopClamped),
    source: p?.source || '',
    resonance: res.code,
    resonanceLabel: res.label,
    volVerdict: vol?.verdict?.label || '',
    volVerdictCode: vol?.verdict?.code || '',
    latestRatio: vol?.latestRatio ?? null,
    volAgree,
    poc: a.volumeProfile?.poc ?? null,
    conf: a.confidence.score,
    grade: a.confidence.grade,
    score: Math.round(score * 10) / 10,
    tradeable,
    avgAmountWan: Math.round(avgAmount / 10), // 千元 → 万元
    circMvYi: mv?.circ_mv != null ? Math.round(Number(mv.circ_mv) / 10000) : null,
    peTtm: mv?.pe_ttm != null ? Number(mv.pe_ttm) : null,
  })
}
db.close()

const picked = rows.filter((r) => r.tradeable).sort((x, y) => y.score - x.score)
log('')
log(`③ 完成：扫描 ${rows.length} 只，可交易机会 ${picked.length} 只（门槛：置信≥${MIN_CONF}、盈亏比≥${MIN_RR}、计数可靠、共振非逆势）`)
log(`   跳过统计 ${JSON.stringify(skip)}`)
log(`   总用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`)

/* ---------------- 3. 输出 ---------------- */
fs.mkdirSync(REPORTS, { recursive: true })
const stamp = latestDate
const base = path.join(REPORTS, `全市场威科夫扫描-${stamp}`)

const jsonOut = {
  generatedAt: new Date().toISOString(),
  tradeDate: stamp,
  params: { days: DAYS, reversal: REVERSAL, minConf: MIN_CONF, minRr: MIN_RR, minAmountWan: MIN_AMOUNT / 10, minCircMvYi: MIN_CIRC_MV / 10000 },
  scanned: rows.length,
  tradeable: picked.length,
  skipped: skip,
  results: picked,
  all: rows.length <= 6000 ? rows : undefined,
}
fs.writeFileSync(`${base}.json`, JSON.stringify(jsonOut, null, 1), 'utf8')

const csvHead = ['代码', '名称', '行业', '现价', '阶段', '区间下沿', '区间上沿', '宽', '高', '计数目标', '垂直目标', '方向', '入场', '止损', '风险%', '目标涨幅%', '盈亏比', '共振', '量价', '置信度', '综合分', '日均成交(万)', '流通市值(亿)', 'POC']
const csvLine = (r) => [
  r.code, r.name, r.industry, r.close, r.phase, r.support, r.resistance, r.width, r.height,
  r.hTarget ?? '', r.vTarget ?? '', r.direction === 'up' ? '做多' : '做空', r.entry, r.stop, r.riskPct,
  r.rewardPct, r.rr, r.resonanceLabel, r.volVerdict.replace('量价背离：', ''), `${r.conf}${r.grade}`,
  r.score, r.avgAmountWan, r.circMvYi, r.poc,
].map((x) => {
  const s = x == null ? '' : String(x)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}).join(',')
fs.writeFileSync(`${base}.csv`, [csvHead.join(','), ...picked.map(csvLine)].join('\n'), 'utf8')

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const phaseTone = (c) => (c === 'accumulation-late' || c === 'markup' ? 'up' : c === 'accumulation' ? 'base' : c === 'range-pullback' ? 'mid' : 'down')

const tableRow = (r, i) => `<tr>
  <td class="rk">${i + 1}</td>
  <td class="code">${esc(r.code.replace('.SH', '').replace('.SZ', ''))}<i>${esc(r.code.slice(-2))}</i><b>${esc(r.name)}</b><span>${esc(r.industry)}</span></td>
  <td class="num">${r.close}</td>
  <td><span class="pill ${phaseTone(r.phaseCode)}">${esc(r.phase)}</span><span class="sub">${r.positionPct == null ? '' : '区间 ' + r.positionPct + '%'}</span></td>
  <td class="num">${r.support} – ${r.resistance}<span class="sub">宽 ${r.width} · 高 ${r.height} 格</span></td>
  <td class="num strong">${r.hTarget ?? '—'}<span class="sub">垂直 ${r.vTarget ?? '—'}</span></td>
  <td class="num">${r.entry}<span class="sub">止损 ${r.stop}（${r.riskPct}%）</span></td>
  <td class="num ${r.direction === 'up' ? 'up' : 'down'}">${r.direction === 'up' ? '+' : ''}${r.rewardPct}%<span class="sub">rr ${r.rr} · ${r.etaDays > 250 ? '>1年' : r.etaDays + '日'}</span></td>
  <td>${esc(r.resonanceLabel.replace('周线日线', ''))}<span class="sub">${r.volVerdict.replace('量价背离：', '')} · 量比 ${r.latestRatio}×</span></td>
  <td class="num conf"><b>${r.conf}</b><i>${r.grade}</i><span class="sub">综合 ${r.score}</span></td>
  <td class="chart">${charted.has(r.code) ? `<a href="${encodeURI(chartFile(r))}" target="_blank">图 →</a>` : '<span class="dash">—</span>'}</td>
</tr>`

const buildHtml = () => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>全市场威科夫点数图扫描 · ${stamp}</title>
<style>
  :root{--paper:#f7f4ee;--card:#fffdf8;--ink:#24211c;--ink2:#4a453c;--muted:#8a8172;--line:#e4ddcf;--line-soft:#efe9dc;
    --up:#b3402f;--up-soft:#f7e2dc;--down:#2f7d5d;--down-soft:#e2efe8;--base:#f3e3bf;--base-ink:#8a6416;--mid:#e3eaee;--mid-ink:#4a6572}
  *{box-sizing:border-box}
  body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.7 "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif}
  .wrap{max-width:1500px;margin:0 auto;padding:38px 28px 60px}
  header{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;border-bottom:2px solid var(--ink);padding-bottom:14px}
  h1{margin:0;font-size:27px;letter-spacing:.4px}
  h1 small{display:block;font-size:11px;letter-spacing:3.4px;color:var(--muted);font-weight:500;margin-bottom:6px}
  .meta{text-align:right;font-size:12.5px;color:var(--muted);line-height:1.9}
  .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:20px 0 6px}
  .stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 15px}
  .stat b{display:block;font-size:11px;letter-spacing:1.8px;color:var(--muted);font-weight:400}
  .stat strong{font-size:24px;letter-spacing:.5px}
  .stat strong em{font-size:12px;font-style:normal;color:var(--muted);margin-left:4px}
  .stat span{display:block;font-size:12px;color:var(--muted);margin-top:2px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin-top:18px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  thead th{font-weight:400;font-size:11px;letter-spacing:1.6px;color:var(--muted);text-align:left;padding:8px 9px;border-bottom:1px solid var(--line);white-space:nowrap}
  tbody td{padding:9px;border-bottom:1px solid var(--line-soft);vertical-align:top}
  tbody tr:hover{background:#fbf7ee}
  .rk{color:var(--muted);font-variant-numeric:tabular-nums;width:34px}
  .code b{display:block;font-size:14px;letter-spacing:.3px}
  .code i{font-style:normal;color:var(--muted);font-size:10.5px;margin-left:4px;letter-spacing:.5px}
  .code span{display:block;font-size:11px;color:var(--muted)}
  .num{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}
  .num.strong{font-weight:600;color:var(--base-ink)}
  .num.up{color:var(--up)}.num.down{color:var(--down)}
  .sub{display:block;font-family:inherit;font-size:11px;color:var(--muted);margin-top:2px;white-space:normal}
  .pill{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11.5px;background:var(--mid);color:var(--mid-ink)}
  .pill.up{background:var(--up-soft);color:var(--up)}
  .pill.down{background:var(--down-soft);color:var(--down)}
  .pill.base{background:var(--base);color:var(--base-ink)}
  .chart a{color:var(--base-ink);text-decoration:none;border-bottom:1px solid var(--base-ink);font-size:12px;white-space:nowrap}\n  .chart a:hover{opacity:.7}\n  .chart .dash{color:var(--line)}\n  .conf b{font-size:16px}
  .conf i{font-style:normal;font-size:11px;color:var(--muted);margin-left:3px}
  .filters{font-size:12px;color:var(--muted);margin:8px 0 0}
  footer{margin-top:22px;font-size:12px;color:var(--muted);border-top:1px solid var(--line);padding-top:12px;display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
  @media (max-width:900px){.stats{grid-template-columns:repeat(2,1fr)}}
</style></head><body><div class="wrap">
<header>
  <h1><small>WYCKOFF POINT &amp; FIGURE · MARKET SCAN</small>全市场威科夫点数图扫描</h1>
  <div class="meta">交易日 ${stamp} · 扫描 ${rows.length} 只 · 可交易机会 ${picked.length} 只<br>
    窗口 ${DAYS} 个交易日 · 格子自适应 · ${REVERSAL} 格反转 · 日线 + 周线共振<br>
    过滤：非 ST / 非北交所 / 上市满 1 年 / 股价 ≥ 2 元 / 日均成交 ≥ ${MIN_AMOUNT / 10} 万 / 流通市值 ≥ ${MIN_CIRC_MV / 10000} 亿</div>
</header>

<div class="stats">
  <div class="stat"><b>可交易机会</b><strong>${picked.length}<em>只</em></strong><span>置信≥${MIN_CONF} · 盈亏比≥${MIN_RR} · 计数可靠</span></div>
  <div class="stat"><b>吸筹末期</b><strong>${picked.filter((r) => r.phaseCode === 'accumulation-late').length}<em>只</em></strong><span>基数够宽、等突破</span></div>
  <div class="stat"><b>拉升 / 突破</b><strong>${picked.filter((r) => r.phaseCode === 'markup').length}<em>只</em></strong><span>已突破，量度仍在</span></div>
  <div class="stat"><b>双周期共振向上</b><strong>${picked.filter((r) => r.resonance === 'aligned-up').length}<em>只</em></strong><span>做多方向、周线同向</span></div>
</div>

<div class="card">
  <table>
    <thead><tr>
      <th>#</th><th>代码 / 名称</th><th>现价</th><th>阶段</th><th>吸筹区间</th><th>计数目标</th><th>入场 / 止损</th><th>目标涨幅</th><th>共振 / 量价</th><th>置信度</th><th>图</th>
    </tr></thead>
    <tbody>${picked.slice(0, TOP).map(tableRow).join('')}</tbody>
  </table>
  <p class="filters">综合分 = 置信度×0.5 + 目标幅度（封顶 60）×0.3 + 盈亏比（封顶 4）×2 + 共振（+6 / +2）+ 量价同向 +4 + 阶段（拉升 +8 / 吸筹末期 +5）+ 触发距离（≤3% +10 / ≤8% +6 / ≤15% +3）；仅为排序用，不改变单票结论。</p>
</div>

<footer>
  <span>数据：本地 SQLite（Tushare daily + adj_factor，前复权）· Tushare stock_basic / daily_basic · 生成于 ${new Date().toLocaleString('zh-CN', { hour12: false })}</span>
  <span>威科夫计数法 v0.2.0 · 扫描器脚本 scripts/scan.mjs · 仅供研究，不构成投资建议</span>
</footer>
</div></body></html>`

/* ---------------- 4. 可选：先给前 N 名出图，HTML 才能链到图 ---------------- */
const chartFile = (r) => `${r.code.slice(0, 6)}-${r.name}-威科夫点数图.html`
const charted = new Set()
if (APPLY_CHARTS > 0) {
  const top = picked.slice(0, APPLY_CHARTS)
  log('')
  log(`④ 给前 ${top.length} 名出图 …`)
  for (const r of top) {
    const code6 = r.code.slice(0, 6)
    const out = path.join(REPORTS, chartFile(r))
    try {
      execFileSync(process.execPath, [path.join(HERE, 'report.mjs'), code6, String(DAYS), out], { stdio: 'inherit' })
      charted.add(r.code)
    } catch (e) {
      log(`   ! ${code6} 出图失败：${e.message}`)
    }
  }
}

fs.writeFileSync(OUT.replace(/\.html?$/, '') + `.html`, buildHtml())

/* ---------------- 5. 控制台摘要 ---------------- */
log('')
log(`⑤ 前 ${Math.min(TOP, picked.length)} 名：`)
log('| # | 代码 | 名称 | 阶段 | 区间 | 目标 | 涨幅 | rr | 共振 | 置信 | 综合 |')
log('|---|---|---|---|---|---|---|---|---|---|---|')
picked.slice(0, Math.min(TOP, 30)).forEach((r, i) => {
  log(`| ${i + 1} | ${r.code} | ${r.name} | ${r.phase} | ${r.support}–${r.resistance} | ${r.hTarget ?? '—'} | ${r.rewardPct}% | ${r.rr} | ${r.resonanceLabel.replace('周线日线', '')} | ${r.conf}${r.grade} | ${r.score} |`)
})

log('')
log(`HTML：${OUT.replace(/\.html?$/, '')}.html`)
log(`CSV ：${base}.csv`)
log(`JSON：${base}.json`)
if (charted.size) log(`单票图：${[...charted].map((c) => c.slice(0, 6)).join(' / ')}（同目录下 *-威科夫点数图.html）`)
