// 生成单只股票的单页 HTML 结论报告（自包含，无外部依赖）。
// 用法：node scripts/report.mjs 603606 [720] [输出路径]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSeries } from '../lib/tushare.js'
import { analyze, analyzePair } from '../lib/pnf.js'

const code = process.argv[2] || '603606'
const days = Number(process.argv[3] || 720)
const here = path.dirname(fileURLToPath(import.meta.url))
const outFile = process.argv[4] || path.resolve(here, '..', '..', 'reports', `${code}-威科夫点数图.html`)

const series = await loadSeries(code, { days, adj: 'qfq' })
const { daily: a, weekly, resonance } = analyzePair(series.bars, { reversal: 3 })

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const pct = (v) => (Number.isFinite(v) ? `${v > 0 ? '+' : ''}${v.toFixed(1)}%` : '—')

/* 颜色全部写死：SVG 里不用 CSS 变量，浏览器与光栅化器表现一致 */
const C = {
  up: '#b3402f', upSoft: '#f7e4df', down: '#2f7d5d', downSoft: '#e2efe8',
  base: '#f3e3bf', baseLine: '#b98b2a', baseInk: '#8a6416',
  dist: '#e9dff0', distInk: '#6b4b86',
  mid: '#e3eaee', midInk: '#4d6470',
  target: '#1f6f8b', warn: '#b07c25',
  muted: '#8a949b', ink2: '#4a555c', line: '#e2dbcb',
}

/* ---------------- 阶段演变：按历史时点回算 ---------------- */
function phaseTimeline(bars, options) {
  const step = Math.max(12, Math.floor(bars.length / 16))
  const out = []
  for (let i = Math.floor(bars.length * 0.18); i < bars.length; i += step) {
    const r = analyze(bars.slice(0, i + 1), options)
    out.push({ endIdx: i, date: bars[i].date, code: r.phase.code, label: r.phase.label.split('（')[0] })
  }
  const last = analyze(bars, options)
  out.push({ endIdx: bars.length - 1, date: bars[bars.length - 1].date, code: last.phase.code, label: last.phase.label.split('（')[0] })
  return out
}

const timeline = phaseTimeline(series.bars, { reversal: a.reversal, box: a.box })
const colByDate = new Map()
a.columns.forEach((c) => colByDate.set(c.endDate, c.i))
const colAt = (date) => {
  let best = 0
  for (const [d, i] of colByDate) if (d <= date && i > best) best = i
  return best
}

/* 把稀疏回算点铺成每一列都有阶段，再合并成连续段（避免阶段带出现断口） */
const totalCols = a.columns.length
const phaseOfCol = new Array(totalCols).fill(timeline[0].code)
{
  let current = timeline[0].code
  let cursor = 0
  for (const p of timeline) {
    const at = colAt(p.date)
    for (let i = cursor; i < at && i < totalCols; i += 1) phaseOfCol[i] = current
    current = p.code
    cursor = at
  }
  for (let i = cursor; i < totalCols; i += 1) phaseOfCol[i] = current
}
const LABEL_OF = {
  accumulation: '吸筹', 'accumulation-late': '吸筹末期', markup: '拉升',
  distribution: '派发 / 回抽', markdown: '下跌', 'range-pullback': '区间中部',
}
const segs = []
for (let i = 0; i < totalCols; i += 1) {
  const last = segs[segs.length - 1]
  if (last && last.code === phaseOfCol[i]) last.to = i
  else segs.push({ code: phaseOfCol[i], from: i, to: i })
}

/* ---------------- 几何 ---------------- */
const cols = a.columns
const CW = Math.max(4.5, Math.min(9, Math.round((1240 / cols.length) * 10) / 10))
const padL = 36
const padT = 58
const padR = 126
const padB = 26
const plotW = cols.length * CW
/* 价格域：注意 a.columns[].lo/hi 是「格号」，价格 = 格号 × box；a.low/a.high 才是价格。
   目标价常远在历史区间之外，直接纳入会把图压扁——只在超出区间 18% 以内时扩域，
   更远的目标改为「贴边虚线 + 图外标注」。 */
const r2 = (v) => Math.round(v * 1000) / 1000
const bag = [a.low, a.high]
if (a.volumeProfile?.poc != null) bag.push(a.volumeProfile.poc)
if (a.plan?.stop != null) bag.push(a.plan.stop)
const dataTop = Math.max(...bag)
const dataBot = Math.min(...bag)
const dataSpan = Math.max(dataTop - dataBot, a.box * 6)
let priceTop = dataTop
let priceBot = dataBot
const fit = (v) => v != null && v <= dataTop + dataSpan * 0.18 && v >= dataBot - dataSpan * 0.18
if (a.plan?.target != null && fit(a.plan.target)) priceTop = Math.max(priceTop, a.plan.target)
if (a.vertical?.target != null && fit(a.vertical.target)) priceTop = Math.max(priceTop, a.vertical.target)
priceTop = r2(Math.ceil((priceTop + dataSpan * 0.04) / a.box) * a.box)
priceBot = r2(Math.floor((priceBot - dataSpan * 0.04) / a.box) * a.box)
const rows = Math.round((priceTop - priceBot) / a.box) + 1
const CH = Math.max(7, Math.min(18, Math.floor(620 / Math.max(1, rows))))
const priceH = (rows - 1) * CH
const volH = 80
const volTop = padT + priceH + 46
const W = padL + plotW + padR
const H = volTop + volH + padB
const yOf = (p) => padT + ((priceTop - p) / a.box) * CH
const xOf = (i) => padL + i * CW
/* 刻度：以「格」为步长的整数倍，保证 4–9 个标签 */
const tickMul = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((m) => rows / m <= 8) ?? 2000
const stepP = tickMul * a.box

const perDay = cols.map((c) => (c.days > 0 ? c.vol / c.days : 0))
const maxVol = Math.max(...perDay, 1)
const avgVol = perDay.filter((v) => v > 0).reduce((s, v, _, arr) => s + v / arr.length, 0)

const parts = []
const labelRight = []
const addLabel = (y, text, cls) => labelRight.push({ y, text, cls })

/* 阶段带 */
const PHASE_STYLE = {
  accumulation: { fill: C.base, ink: C.baseInk },
  'accumulation-late': { fill: C.base, ink: C.baseInk },
  markup: { fill: C.upSoft, ink: C.up },
  distribution: { fill: C.dist, ink: C.distInk },
  markdown: { fill: C.downSoft, ink: C.down },
  'range-pullback': { fill: C.mid, ink: C.midInk },
}
const segsGeo = segs.map((s) => ({ ...s, x1: xOf(s.from), x2: xOf(s.to) + CW }))
parts.push(`<g class="ribbon">`)
for (const s of segsGeo) {
  const st = PHASE_STYLE[s.code] || PHASE_STYLE['range-pullback']
  const w = Math.max(2, s.x2 - s.x1)
  parts.push(`<rect x="${s.x1.toFixed(1)}" y="14" width="${w.toFixed(1)}" height="20" rx="3" fill="${st.fill}" stroke="${st.ink}" stroke-opacity=".45"/>`)
  const label = LABEL_OF[s.code] || ''
  if (w > 58) parts.push(`<text class="ribbon-t" x="${(s.x1 + w / 2).toFixed(1)}" y="28" fill="${st.ink}" text-anchor="middle">${esc(label)}</text>`)
}
parts.push(`</g>`)
parts.push(`<text class="cap" x="${padL}" y="9">阶段演变 · 按各时点数据回算（琥珀＝吸筹，砖红＝拉升，紫＝派发，绿＝下跌）</text>`)

/* 面板底色 */
parts.push(`<rect x="${padL}" y="${padT}" width="${plotW}" height="${priceH}" fill="#fffdf8" stroke="${C.line}"/>`)
parts.push(`<rect x="${padL}" y="${volTop}" width="${plotW}" height="${volH}" fill="#fbf8f1" stroke="${C.line}"/>`)

/* 网格与价格刻度（刻度放左侧，右侧留给标签） */
const nTicks = Math.round((priceTop - priceBot) / stepP)
const firstTick = Math.ceil((priceBot - 1e-9) / stepP) * stepP
for (let p = firstTick; p <= priceTop + 1e-9; p += stepP) {
  const pv = r2(p)
  const y = yOf(pv)
  parts.push(`<line class="grid" x1="${padL}" y1="${y}" x2="${padL + plotW}" y2="${y}"/>`)
  parts.push(`<text class="axis" x="${padL - 8}" y="${y + 3.4}" text-anchor="end">${pv}</text>`)
}
for (let i = 0; i < cols.length; i += 20) {
  const c = cols[i]
  parts.push(`<line class="grid v" x1="${xOf(i)}" y1="${padT}" x2="${xOf(i)}" y2="${padT + priceH}"/>`)
  parts.push(`<text class="axis" x="${xOf(i)}" y="${padT + priceH + 16}" text-anchor="middle">${c.startDate.slice(2, 7)}</text>`)
}

/* 基准价位 */
const hlines = []
const entryTiesRes = a.plan ? Math.abs(a.plan.entry - a.horizontal.resistance) < a.box * 0.6 : false
if (a.volumeProfile?.poc != null) hlines.push({ p: a.volumeProfile.poc, cls: 'poc', label: `POC ${a.volumeProfile.poc}` })
if (!entryTiesRes) hlines.push({ p: a.horizontal.resistance, cls: 'res', label: `阻力 ${a.horizontal.resistance}` })
hlines.push({ p: a.horizontal.support, cls: 'sup', label: `支撑 ${a.horizontal.support}` })
hlines.push({ p: a.horizontal.countLine, cls: 'cline', label: `计数线 ${a.horizontal.countLine}` })
for (const h of hlines) {
  const y = yOf(h.p)
  if (y < padT || y > padT + priceH) continue
  parts.push(`<line class="hl ${h.cls}" x1="${padL}" y1="${y}" x2="${padL + plotW}" y2="${y}"/>`)
  addLabel(y, h.label, `lbl-${h.cls}`)
}

/* 吸筹区间框：框 + 左侧竖排标签 + 上方说明 */
const bx1 = xOf(a.horizontal.startIndex)
const bx2 = xOf(a.horizontal.endIndex) + CW
const by1 = yOf(a.horizontal.resistance)
const by2 = yOf(a.horizontal.support) + CH
parts.push(`<rect class="base-box" x="${bx1}" y="${by1}" width="${bx2 - bx1}" height="${by2 - by1}" rx="6"/>`)
const capText = `吸筹区间 · ${a.horizontal.startDate} → ${a.horizontal.endDate}　宽 ${a.horizontal.width} 列 × 高 ${a.horizontal.height} 格`
const capW = [...capText].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 10.6 : 5.6), 0)
const capY = Math.min(by2 + 15, padT + priceH - 4)
parts.push(`<rect x="${(bx2 - 8 - capW).toFixed(1)}" y="${(capY - 11).toFixed(1)}" width="${capW.toFixed(1)}" height="14" rx="3" fill="#fffdf8" fill-opacity=".92"/>`)
parts.push(`<text class="base-cap" x="${(bx2 - 6).toFixed(1)}" y="${capY.toFixed(1)}" text-anchor="end">${esc(capText)}</text>`)
parts.push(`<g class="brace"><path d="M ${(bx1 - 7).toFixed(1)} ${(by1 + 2).toFixed(1)} h -3 v ${(by2 - by1 - 4).toFixed(1)} h 3" fill="none"/></g>`)

/* 目标投影 */
if (a.plan?.target != null) {
  const rawTy = yOf(a.plan.target)
  const offTop = rawTy < padT + 4
  const offBot = rawTy > padT + priceH - 4
  const ty = Math.max(padT + 4, Math.min(padT + priceH - 4, rawTy))
  const ey = Math.max(padT + 4, Math.min(padT + priceH - 4, yOf(a.plan.entry)))
  const ax = padL + plotW - 12
  parts.push(`<line class="hl target${offTop || offBot ? ' off' : ''}" x1="${padL}" y1="${ty}" x2="${padL + plotW}" y2="${ty}"/>`)
  addLabel(ty, `计数目标 ${a.plan.target}${offTop ? ' ↑图外' : offBot ? ' ↓图外' : ''}`, 'lbl-target')
  parts.push(`<line class="hl entry" x1="${padL}" y1="${ey}" x2="${padL + plotW}" y2="${ey}"/>`)
  addLabel(ey, entryTiesRes ? `入场 / 阻力 ${a.plan.entry}` : `入场 ${a.plan.entry}`, 'lbl-entry')
  parts.push(`<path class="arrow" d="M ${ax} ${ey - 3} V ${ty + 6}" />`)
  parts.push(`<path class="arrow-head" d="M ${ax} ${ty + 4} l -3.6 6 h 7.2 z" />`)
  parts.push(`<text class="proj-t" x="${ax - 7}" y="${(ey + ty) / 2}" text-anchor="end">${pct(a.plan.rewardPct)}</text>`)
}
if (a.plan?.stop != null) {
  const sy = yOf(a.plan.stop)
  parts.push(`<line class="hl stop" x1="${padL}" y1="${sy}" x2="${padL + plotW}" y2="${sy}"/>`)
  addLabel(sy, `止损 ${a.plan.stop}（${a.plan.riskPct}%）`, 'lbl-stop')
}
if (a.vertical?.target != null) {
  const vy = yOf(a.vertical.target)
  if (vy >= padT && vy <= padT + priceH) {
    parts.push(`<line class="hl vt" x1="${xOf(a.horizontal.endIndex)}" y1="${vy}" x2="${padL + plotW}" y2="${vy}"/>`)
    addLabel(vy, `垂直目标 ${a.vertical.target}`, 'lbl-vt')
  }
}
const cy = yOf(a.lastClose)
parts.push(`<line class="hl last" x1="${padL}" y1="${cy}" x2="${padL + plotW}" y2="${cy}"/>`)
addLabel(cy, `现价 ${a.lastClose}`, 'lbl-last')

/* 点数图列 */
parts.push(`<g class="pnf">`)
const flagCols = new Set((a.volume?.divergences || []).map((d) => d.i))
for (const c of cols) {
  const x = xOf(c.i)
  const isX = c.dir === 1
  const inBase = c.i >= a.horizontal.startIndex && c.i <= a.horizontal.endIndex
  for (let g = c.lo; g <= c.hi; g += 1) {
    const y = yOf(g * a.box)
    if (y < padT - CH || y > padT + priceH) continue
    if (isX) {
      const s = CW - 1.4
      parts.push(`<rect x="${(x + 0.7).toFixed(1)}" y="${(y + 1).toFixed(1)}" width="${s.toFixed(1)}" height="${(CH - 2).toFixed(1)}" rx="1.2" class="x${inBase ? ' inbase' : ''}"/>`)
    } else {
      parts.push(`<circle cx="${(x + CW / 2).toFixed(1)}" cy="${(y + CH / 2).toFixed(1)}" r="${Math.min(CW / 2 - 0.9, CH / 2 - 1.7).toFixed(1)}" class="o${inBase ? ' inbase' : ''}"/>`)
    }
  }
  parts.push(`<rect class="hit" x="${x}" y="${padT}" width="${CW}" height="${priceH}"><title>#${c.i + 1} ${isX ? 'X' : 'O'} 列 ${c.startDate} → ${c.endDate}｜${r2(c.lo * a.box)}~${r2(c.hi * a.box)}｜日均量 ${Math.round(perDay[c.i]).toLocaleString()}（${c.days} 天）</title></rect>`)
}
parts.push(`</g>`)

/* 量柱带 */
parts.push(`<text class="cap" x="${padL}" y="${volTop - 10}">每列日均成交量 · 圆点为量价背离（↑ 看涨 / ↓ 看跌）</text>`)
parts.push(`<g class="vol">`)
for (const c of cols) {
  const h = Math.max(1, (perDay[c.i] / maxVol) * (volH - 8))
  parts.push(`<rect x="${(xOf(c.i) + 0.8).toFixed(1)}" y="${(volTop + volH - h).toFixed(1)}" width="${(CW - 1.6).toFixed(1)}" height="${h.toFixed(1)}" class="${c.dir === 1 ? 'vx' : 'vo'}${flagCols.has(c.i) ? ' flag' : ''}"/>`)
}
const avgY = volTop + volH - (avgVol / maxVol) * (volH - 8)
parts.push(`<line class="hl avg" x1="${padL}" y1="${avgY.toFixed(1)}" x2="${padL + plotW}" y2="${avgY.toFixed(1)}"/>`)
parts.push(`<text class="axis" x="${padL - 8}" y="${(avgY + 3.4).toFixed(1)}" text-anchor="end">均</text>`)
for (const d of a.volume?.divergences || []) {
  const x = xOf(d.i) + CW / 2
  const h = Math.max(1, (perDay[d.i] / maxVol) * (volH - 8))
  const y0 = volTop + volH - h
  parts.push(`<circle class="flag-dot ${d.bias}" cx="${x.toFixed(1)}" cy="${(y0 - 8).toFixed(1)}" r="5"><title>${esc(`${d.date} ${d.label}：${d.note}`)}</title></circle>`)
  parts.push(`<text class="flag-n" x="${x.toFixed(1)}" y="${(y0 - 5.4).toFixed(1)}" text-anchor="middle">${d.bias === 'bullish' ? '↑' : '↓'}</text>`)
}
parts.push(`</g>`)

/* 右侧标签避让 */
labelRight.sort((p, q) => p.y - q.y)
let prev = -99
for (const l of labelRight) {
  const y = Math.max(l.y, prev + 13)
  prev = y
  parts.push(`<text class="lbl ${l.cls}" x="${padL + plotW + 10}" y="${(y + 3.4).toFixed(1)}">${esc(l.text)}</text>`)
}

const svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="min-width:1060px" role="img" aria-label="${esc(series.tsCode)} 威科夫点数图">
${parts.join('\n')}
</svg>`

/* ---------------- 文本结论 ---------------- */
const plan = a.plan
const vol = a.volume
const conf = a.confidence
const canTrade = plan ? (plan.conditional ? '等条件触发' : '已触发') : '暂不交易'
const dirText = plan ? (plan.direction === 'up' ? '做多' : '做空') : '—'

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(series.tsCode)} ${esc(series.info?.name || '')} · 威科夫点数图结论</title>
<style>
  :root{
    --paper:#f6f3ec; --card:#fffdf8; --ink:#1d2327; --ink-2:#4a555c; --muted:#8a949b;
    --line:#ddd6c8; --line-soft:#ebe5d8;
    --up:#b3402f; --up-soft:#f7e4df; --down:#2f7d5d; --down-soft:#e2efe8;
    --warn:#b07c25; --warn-soft:#f7ecd6;
    --base-ink:#8a6416;
  }
  *{box-sizing:border-box}
  body{margin:0;background:var(--paper);color:var(--ink);
    font:15px/1.7 "Noto Serif SC","Songti SC",Georgia,serif;}
  .wrap{max-width:1400px;margin:0 auto;padding:44px 30px 60px}
  header{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;
    border-bottom:2px solid var(--ink);padding-bottom:14px;margin-bottom:24px}
  h1{margin:0;font-size:30px;letter-spacing:.5px;line-height:1.25}
  h1 small{display:block;font-size:12.5px;font-weight:400;color:var(--muted);letter-spacing:2.4px;margin-bottom:7px}
  .meta{text-align:right;font-size:12.5px;color:var(--muted);line-height:1.8;
    font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .stats{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:20px}
  .stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:13px 16px}
  .stat b{display:block;font-size:11px;letter-spacing:2px;color:var(--muted);font-weight:400;margin-bottom:5px}
  .stat strong{font-size:23px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:-.5px;line-height:1.2}
  .stat strong em{font:400 13px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);margin-left:3px}
  .stat span{display:block;font-size:12.5px;color:var(--ink-2);margin-top:3px}
  .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 20px 20px;margin-bottom:20px}
  .card h2{margin:0 0 2px;font-size:15px;letter-spacing:1px}
  .card h2 em{font-style:normal;font-weight:400;color:var(--muted);font-size:12px;margin-left:8px}
  .legend{display:flex;flex-wrap:wrap;gap:15px;font-size:12px;color:var(--ink-2);margin:9px 0 8px}
  .legend i{display:inline-block;vertical-align:-1px;margin-right:6px}
  .lg-x{width:9px;height:9px;background:var(--up);border-radius:1px}
  .lg-o{width:9px;height:9px;border:1.6px solid var(--down);border-radius:50%}
  .lg-base{width:15px;height:9px;background:#f3e3bf;border:1px dashed #b98b2a;border-radius:2px}
  .lg-target{width:15px;height:0;border-top:2px dashed #1f6f8b}
  .lg-entry{width:15px;height:0;border-top:1.5px solid var(--down)}
  .lg-stop{width:15px;height:0;border-top:1.5px dashed var(--up)}
  .lg-vol{width:7px;height:10px;background:var(--up);opacity:.5}
  .grid2{display:grid;grid-template-columns:1.12fr .88fr;gap:20px;align-items:start}
  h3{margin:16px 0 7px;font-size:13px;letter-spacing:1.6px;color:var(--ink-2);
    border-left:3px solid var(--ink);padding-left:9px}
  h3:first-child{margin-top:2px}
  ul{margin:5px 0 0;padding-left:18px}
  li{margin:5px 0}
  table{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:6px}
  th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line-soft);vertical-align:top}
  th{font-weight:400;color:var(--muted);font-size:11.5px;letter-spacing:1.4px;white-space:nowrap}
  td.num{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .pill{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11.5px;letter-spacing:.5px}
  .pill.ok{background:var(--down-soft);color:var(--down)}
  .pill.warn{background:var(--warn-soft);color:var(--warn)}
  .pill.bad{background:var(--up-soft);color:var(--up)}
  .quote{border-left:3px solid #b98b2a;background:rgba(243,227,191,.32);
    padding:10px 14px;border-radius:0 8px 8px 0;font-size:13.5px;color:#6b5217;margin:9px 0}
  .note{font-size:12.5px;color:var(--muted);margin:8px 0 0}
  footer{margin-top:4px;padding-top:13px;border-top:1px solid var(--line);font-size:12px;color:var(--muted);
    display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}
  /* SVG */
  svg{display:block;margin:4px 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .grid{stroke:${C.line};stroke-width:.7}
  .grid.v{stroke-dasharray:2 4;stroke-opacity:.75}
  .axis{fill:${C.muted};font-size:10.5px}
  .cap{fill:${C.muted};font-size:11px;letter-spacing:.6px}
  .ribbon-t{font-size:10.5px;letter-spacing:.8px;font-weight:700}
  .pnf .x{fill:${C.up};opacity:.92}
  .pnf .o{fill:#fffdf8;stroke:${C.down};stroke-width:1.3}
  .pnf .x.inbase{opacity:.55}
  .pnf .o.inbase{stroke-opacity:.55}
  .hit{fill:transparent}
  .base-box{fill:rgba(214,168,74,.12);stroke:${C.baseLine};stroke-width:1.1;stroke-dasharray:5 4}
  .base-cap{fill:${C.baseInk};font-size:11px;letter-spacing:.4px}
  .brace path{fill:none;stroke:${C.baseLine};stroke-width:1.6;stroke-opacity:.75}
  .hl{fill:none;stroke-width:1;stroke-dasharray:4 4}
  .hl.res{stroke:${C.up};stroke-opacity:.5}
  .hl.sup{stroke:${C.down};stroke-opacity:.5}
  .hl.cline{stroke:${C.baseLine};stroke-dasharray:1 3;stroke-opacity:.9}
  .hl.poc{stroke:#9aa3aa;stroke-dasharray:2 5;stroke-width:.9}
  .hl.target{stroke:${C.target};stroke-width:1.4}
  .hl.entry{stroke:${C.down};stroke-dasharray:none;stroke-opacity:.85}
  .hl.stop{stroke:${C.up};stroke-width:1.2}
  .hl.vt{stroke:${C.target};stroke-dasharray:7 5;stroke-opacity:.55}
  .hl.last{stroke:${C.ink2};stroke-dasharray:none;stroke-width:.9;stroke-opacity:.7}
  .hl.avg{stroke:#9aa3aa;stroke-dasharray:3 4;stroke-width:.9}
  .arrow{stroke:${C.target};stroke-width:1.3;fill:none;stroke-dasharray:4 3}
  .arrow-head{fill:${C.target}}
  .proj-t{fill:${C.target};font-size:10px;font-weight:700}
  .vol .vx{fill:${C.up};opacity:.4}
  .vol .vo{fill:${C.down};opacity:.36}
  .vol .flag{opacity:.9}
  .flag-dot.bullish{fill:${C.down}}
  .flag-dot.bearish{fill:${C.up}}
  .flag-n{fill:#fff;font-size:7.5px;font-weight:700}
  .lbl{font-size:11px;letter-spacing:.2px}
  .lbl-res{fill:${C.up}}
  .lbl-sup{fill:${C.down}}
  .lbl-cline{fill:${C.baseInk}}
  .lbl-poc{fill:#7c858c}
  .lbl-target{fill:${C.target};font-weight:700}
  .lbl-entry{fill:${C.down}}
  .lbl-stop{fill:${C.up}}
  .lbl-vt{fill:#4a7c8f}
  .lbl-last{fill:${C.ink2}}
  @media (max-width:980px){.stats{grid-template-columns:repeat(2,1fr)}.grid2{grid-template-columns:1fr}h1{font-size:24px}}
  @media print{body{background:#fff}.card,.stat{break-inside:avoid}}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1><small>WYCKOFF POINT &amp; FIGURE · 计数法结论</small>${esc(series.tsCode)}　${esc(series.info?.name || '')}</h1>
    <div class="meta">${esc(series.info?.industry || '')}${series.info?.area ? ' · ' + esc(series.info.area) : ''}<br>
      现价 ${a.lastClose} · 样本 ${a.range.startDate} → ${a.range.endDate}（${a.bars} 根日线）<br>
      前复权 · 格子 ${a.box} 元 · ${a.reversal} 格反转 · ${cols.length} 列</div>
  </header>

  <div class="stats">
    <div class="stat"><b>阶段</b><strong>${esc(a.phase.label.split('（')[0])}</strong><span>价格处于${esc(a.position.label)}（${a.position.pct}%）</span></div>
    <div class="stat"><b>水平计数目标</b><strong>${a.horizontal.target ?? '不可用'}</strong><span>${pct(plan?.rewardPct)} · 宽 ${a.horizontal.width} 列 × 高 ${a.horizontal.height} 格</span></div>
    <div class="stat"><b>交易计划</b><strong>${dirText} ${plan ? plan.entry : '—'}</strong><span>${esc(canTrade)}${plan ? ` · 盈亏比 ${plan.rr}` : ''}</span></div>
    <div class="stat"><b>置信度</b><strong>${conf.score}<em>/100 ${conf.grade}</em></strong><span>${esc(resonance.label)}</span></div>
  </div>

  <div class="card" style="overflow-x:auto">
    <h2>点数图<em>${esc(a.phase.label)} · 吸筹区间已框出</em></h2>
    <div class="legend">
      <span><i class="lg-x"></i>X 列（上涨）</span>
      <span><i class="lg-o"></i>O 列（下跌）</span>
      <span><i class="lg-base"></i>吸筹区间（因）</span>
      <span><i class="lg-target"></i>计数目标</span>
      <span><i class="lg-entry"></i>入场 / 触发线</span>
      <span><i class="lg-stop"></i>止损</span>
      <span><i class="lg-vol"></i>每列日均量</span>
    </div>
    ${svg}
    <p class="note">横轴为列对应日期，纵轴为价格（每格 ${a.box} 元）。悬停任意列可看该列的起止日期、价格范围与日均量。</p>
  </div>

  <div class="grid2">
    <div class="card">
      <h3>结构读数</h3>
      <table>
        <tr><th>横盘区间</th><td class="num">${a.horizontal.support} – ${a.horizontal.resistance}</td><td>${a.horizontal.startDate} → ${a.horizontal.endDate}，高 ${a.horizontal.height} 格</td></tr>
        <tr><th>计数线</th><td class="num">${a.horizontal.countLine}</td><td>容差 ${Math.max(1, Math.round(a.reversal / 2))} 格，只数穿过它的列</td></tr>
        <tr><th>水平计数</th><td class="num">${a.horizontal.count} 元</td><td>${a.horizontal.width} 列 × ${a.reversal} × ${a.box} → ${a.horizontal.target ?? '不可用'}</td></tr>
        <tr><th>垂直计数</th><td class="num">${a.vertical ? a.vertical.count + ' 元' : '不可用'}</td><td>${a.vertical ? `${a.vertical.boxes} 格推进 → ${a.vertical.target}` : '推进段不足'}</td></tr>
        <tr><th>成交密集</th><td class="num">POC ${a.volumeProfile?.poc ?? '—'}</td><td>高量档 ${(a.volumeProfile?.top || []).slice(0, 3).map((t) => t.price).join(' / ') || '—'}</td></tr>
      </table>

      <h3>交易计划</h3>
      ${plan ? `<table>
        <tr><th>方向</th><td>${dirText} · ${esc(plan.source === 'horizontal' ? '目标来自水平计数' : '目标来自垂直计数')} · <span class="pill ${plan.conditional ? 'warn' : 'ok'}">${esc(canTrade)}</span></td></tr>
        <tr><th>触发</th><td>${esc(plan.trigger || '—')}</td></tr>
        <tr><th>入场 / 止损</th><td class="num">${plan.entry} / ${plan.stop}（${plan.riskPct}%）${plan.stopClamped ? ' · 已按 12% 上限收紧' : ''}</td></tr>
        <tr><th>目标</th><td class="num">${plan.target}（${pct(plan.rewardPct)}）${plan.target2 != null ? ` · 第二目标 ${plan.target2}` : ''}</td></tr>
        <tr><th>盈亏比 / 用时</th><td class="num">${plan.rr} · ${plan.etaDays > 250 ? '> 1 年' : plan.etaDays + ' 个交易日'}</td></tr>
      </table>` : `<p>当前没有可交易量度：${esc(a.planNote || '计数目标不可用或落在入场反向')}</p>`}

      <h3>量价</h3>
      <p>最近一列日均量为样本均量的 <b>${vol.latestRatio}×</b>，近 20 列看涨 ${vol.bullish} 处、看跌 ${vol.bearish} 处 →
        <span class="pill ${vol.verdict.code === 'absorption' ? 'ok' : vol.verdict.code === 'distribution' ? 'bad' : 'warn'}">${esc(vol.verdict.label.replace('量价背离：', ''))}</span></p>
      <ul>${(vol.divergences || []).map((d) => `<li>${d.date}　<b>${esc(d.label)}</b>（${Math.round(d.ratio * 100)}%）— ${esc(d.note)}</li>`).join('') || '<li>近段没有典型量价背离。</li>'}</ul>
    </div>

    <div class="card">
      <h3>一句话结论</h3>
      <p>${esc(a.phase.label)}，横盘 ${a.horizontal.support}–${a.horizontal.resistance} 已经 ${a.horizontal.width} 列宽，价格处在${esc(a.position.label)}。
      ${a.horizontal.target != null ? `若放量突破 ${a.horizontal.breakoutUp}，水平计数给出的量度是 <b>${a.horizontal.target}</b>（${pct(plan?.rewardPct)}）。` : '水平计数目标不可用。'}
      ${plan ? (plan.conditional ? `现在还没突破，正确做法是挂条件单而不是追价；跌破 ${plan.stop} 说明这段横盘不是吸筹。` : `价格已突破，按 ${plan.entry} 一带计划执行，跌破 ${plan.stop} 退出。`) : ''}</p>
      ${a.horizontal.note ? `<div class="quote">${esc(a.horizontal.note)}</div>` : ''}
      ${plan?.note ? `<div class="quote">${esc(plan.note)}</div>` : ''}

      <h3>双周期共振</h3>
      ${weekly ? `<p>周线：格子 ${weekly.box} 元 / ${weekly.columns} 列 / ${esc(weekly.phase)}｜区间 ${weekly.support}–${weekly.resistance}｜周线计数目标 ${weekly.target}</p>` : '<p>周线样本不足 20 周，只做日线判定。</p>'}
      <p><span class="pill ${resonance.score > 0 ? 'ok' : 'bad'}">${esc(resonance.label)}（${resonance.score > 0 ? '+' : ''}${resonance.score}）</span> ${esc(resonance.note)}</p>

      <h3>为什么这么判</h3>
      <ul>${conf.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>

      <h3>怎么用这张图</h3>
      <ul>
        <li><b>先看框</b>：虚线框就是「因」，框的宽度决定量度；框内竖线标的是计数线，只有穿过它的列才计入宽度。</li>
        <li><b>再看触发</b>：条件单要等收盘放量越过 ${a.horizontal.breakoutUp}；没越线之前所有目标都只是预案。</li>
        <li><b>最后看量</b>：突破那天日均量要明显大于样本均量（看下方量柱带），缩量假突破在 P&amp;F 上很快会打回区间。</li>
      </ul>

      <h3>边界</h3>
      <ul>
        <li>计数是<b>量度</b>不是预测：它只说「如果因果成立，大致走多远」，不说何时突破。</li>
        <li>样本只有 ${a.bars} 根日线，更早的密集区没进图；换更长周期结论会变。</li>
        <li>量价判定是<b>列级</b>证据（一列可能横跨十几天），不是逐日资金流。</li>
        <li>周线共振只做过滤，不做择时；逆大周期的单子即使目标漂亮也要减仓。</li>
      </ul>
    </div>
  </div>

  <footer>
    <span>数据：Tushare daily + adj_factor（本插件自行换算前复权）· 生成于 ${new Date().toLocaleString('zh-CN', { hour12: false })}</span>
    <span>威科夫计数法 v0.2.0 · 仅供研究，不构成投资建议</span>
  </footer>
</div>
</body>
</html>`

fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(outFile, html, 'utf8')
console.log(`✓ ${outFile}`)
console.log(`  ${series.tsCode} ${series.info?.name} ${a.range.startDate}→${a.range.endDate} ${cols.length} 列 / ${(html.length / 1024).toFixed(1)}KB / SVG ${W}×${H}`)
