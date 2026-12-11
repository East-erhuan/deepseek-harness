// 本地联调：直接吃 Tushare 真数据，检查点数图与计数的数字是否合理。
// 用法：node test/run.mjs [600519] [000001]
import { loadSeries } from '../lib/tushare.js'
import { analyzePair, buildPnf, autoBox, toWeekly } from '../lib/pnf.js'

const codes = process.argv.slice(2)
if (!codes.length) codes.push('600519', '000001')

let failed = 0

for (const code of codes) {
  const t0 = Date.now()
  const series = await loadSeries(code, { days: 720, adj: 'qfq' })
  const { daily: a, weekly, resonance } = analyzePair(series.bars, { reversal: 3 })
  const ms = Date.now() - t0
  const cols = a.columns
  const h = a.horizontal
  const v = a.vertical
  console.log('='.repeat(78))
  console.log(`${series.tsCode} ${series.info?.name || ''} (${series.info?.industry || ''})  ${a.range.startDate} → ${a.range.endDate}`)
  console.log(`bars=${a.bars} last=${a.lastClose} box=${a.box} (auto=${autoBox(series.bars, 3)}) rev=${a.reversal} cols=${cols.length} grid=${a.low}~${a.high}  ${ms}ms`)
  console.log(`phase=${a.phase.code} | ${a.phase.label}`)
  console.log(`countH: 宽${h.width}列 高${h.height}格 计数线${h.countLine} × ${a.reversal} × ${a.box} = ${h.count} → target ${h.target === null ? '不可用' : h.target} (dir ${h.direction}, base #${h.startIndex}-#${h.endIndex}, ${h.startDate}~${h.endDate}, reliable=${h.reliable})`)
  if (h.note) console.log(`        note: ${h.note}`)
  console.log(`countV: ${v ? `${v.boxes}格 推进${v.legColumns}列 = ${v.count} → target ${v.target}` : '不可用（推进段不足）'}`)
  console.log(a.plan
    ? `plan: ${a.plan.direction === 'up' ? '做多' : '做空'} entry ${a.plan.entry} stop ${a.plan.stop} t1 ${a.plan.target} t2 ${a.plan.target2} rr ${a.plan.rr} eta ${a.plan.etaDays}d vol ${a.plan.volRatio}x (${a.plan.source})`
    : 'plan: —（无有效目标，不给计划）')
  console.log(`conf: ${a.confidence.score}${a.confidence.grade} | ${a.confidence.reasons.join(' / ')}`)
  console.log(`events: ${a.events.map((e) => `${e.label}@${e.date}`).join(', ') || '—'}`)
  const vol = a.volume
  console.log(`volume: 日均量 ${vol.latestRatio}× | ${vol.verdict.label} | 看涨 ${vol.bullish} / 看跌 ${vol.bearish}`)
  for (const d of vol.divergences.slice(-3)) console.log(`        ${d.date} ${d.label} @${d.price} (${Math.round(d.ratio * 100)}%)`)
  if (a.volumeProfile?.poc != null) console.log(`profile: POC ${a.volumeProfile.poc} | 高量档 ${a.volumeProfile.top.map((t) => `${t.price}(${t.share}%)`).join(' ')}`)
  console.log(`weekly: ${weekly ? `box ${weekly.box} / ${weekly.columns} 列 / ${weekly.phase} / 目标 ${weekly.target}` : '样本不足'}`)
  console.log(`resonance: ${resonance.label} (${resonance.code}, ${resonance.score > 0 ? '+' : ''}${resonance.score})`)

  // 结构自检
  const problems = []
  for (let i = 1; i < cols.length; i += 1) if (cols[i].dir === cols[i - 1].dir) problems.push(`方向未交替 @${i}`)
  for (const c of cols) {
    if (c.lo > c.hi) problems.push(`lo>hi @${c.i}`)
    if (c.hi - c.lo < 0) problems.push(`空列 @${c.i}`)
  }
  const last = cols[cols.length - 1]
  if (h.width < 1 || h.count <= 0) problems.push('计数非正')
  if (h.target !== null && h.target <= 0) problems.push('目标价非正')
  if (a.plan) {
    if (a.plan.direction === 'up' && !(a.plan.stop < a.plan.entry)) problems.push('多头止损高于入场')
    if (a.plan.direction === 'down' && !(a.plan.stop > a.plan.entry)) problems.push('空头止损低于入场')
    if (a.plan.rr < 0) problems.push('盈亏比为负')
  }
  console.log(`last col dir=${last.dir === 1 ? 'X' : 'O'} count dir=${h.direction}`)

  // 量价 / 双周期自检
  if (!vol || !vol.verdict) problems.push('缺少量价分析')
  for (const c of cols) {
    if (!Number.isFinite(c.vol) || c.vol < 0) problems.push(`列量非法 @${c.i}`)
  }
  const weeklyBars = toWeekly(series.bars)
  if (weeklyBars.length !== new Set(weeklyBars.map((w) => w.week)).size) problems.push('周线分组重复')
  for (const w of weeklyBars) {
    if (!(w.high >= w.low)) problems.push(`周线高低非法 @${w.week}`)
  }
  if (resonance.code !== 'unknown' && !['aligned-up', 'aligned-down', 'pullback', 'counter', 'counter-down'].includes(resonance.code)) {
    problems.push(`共振码未知：${resonance.code}`)
  }
  if (weekly && weekly.box <= a.box) problems.push('周线格子应大于日线格子')
  if (weekly && resonance.code === 'aligned-up' && !(weekly.bias === 'up' && a.bias === 'up')) problems.push('共振码与方向不一致')

  console.log(problems.length ? `✗ 结构问题: ${problems.join('; ')}` : '✓ 结构自检通过')
  if (problems.length) failed += 1

  // 原始 K 线重建：同样输入必须得到同样的列数（确定性）
  const rebuilt = buildPnf(series.bars, a.box, a.reversal).length
  console.log(`rebuild columns=${rebuilt} (deterministic=${rebuilt === cols.length})`)
  if (rebuilt !== cols.length) failed += 1
}

if (failed) {
  console.error(`\n${failed} 项自检失败`)
  process.exitCode = 1
}
