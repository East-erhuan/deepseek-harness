// 图表回归：不依赖浏览器，直接跑纯函数 SVG 渲染器，检查坐标是否有效、有无 NaN/undefined。
// 用法：node test/chart-check.mjs 600519 000001 300750 601318 000858
import '../public/chart.js' // 挂到 globalThis.WyckoffChart
import { loadSeries } from '../lib/tushare.js'
import { analyze } from '../lib/pnf.js'

const codes = process.argv.slice(2)
if (!codes.length) codes.push('600519', '000001', '300750', '601318', '000858')

const { buildChartSvg } = globalThis.WyckoffChart
let failed = 0

function fail(code, msg) {
  failed += 1
  console.log(`  ✗ ${msg}`)
}

for (const code of codes) {
  const series = await loadSeries(code, { days: 720, adj: 'qfq' })
  const a = analyze(series.bars, { box: null, reversal: 3 })
  const built = buildChartSvg(a)
  console.log(`\n${code} ${series.info.name} · ${a.totalColumns} 列 · box ${a.box}`)

  if (!built) {
    fail(code, '没有输出 SVG')
    continue
  }

  const { svg, width, height, note } = built
  if (!svg.startsWith('<svg') || !svg.endsWith('</svg>')) fail(code, 'SVG 首尾标签不完整')
  if (/NaN|undefined|null/.test(svg)) fail(code, `SVG 含非法文本：${(svg.match(/.{0,24}(NaN|undefined|null).{0,24}/) || [])[0]}`)

  // 数值属性必须是有限数
  const attrs = svg.matchAll(/\s(x|y|x1|x2|y1|y2|cx|cy|r|width|height)="(-?[\d.]+)"/g)
  let attrCount = 0
  for (const m of attrs) {
    attrCount += 1
    if (!Number.isFinite(Number(m[2]))) fail(code, `属性 ${m[1]} 非数字：${m[2]}`)
  }
  if (attrCount < 20) fail(code, `坐标系属性过少（${attrCount}）`)

  // 尺寸合理
  if (!(width > 200 && width < 8000)) fail(code, `宽度异常 ${width}`)
  if (!(height > 120 && height < 4000)) fail(code, `高度异常 ${height}`)

  // 标签闭合
  const openG = (svg.match(/<g>/g) || []).length
  const closeG = (svg.match(/<\/g>/g) || []).length
  if (openG !== closeG) fail(code, `<g> 未闭合 ${openG}/${closeG}`)
  const openText = (svg.match(/<text[ >]/g) || []).length
  const closeText = (svg.match(/<\/text>/g) || []).length
  if (openText !== closeText) fail(code, `<text> 未闭合 ${openText}/${closeText}`)

  // 格子数量应与列高之和一致
  const want = a.columns.reduce((s, c) => s + (c.hi - c.lo + 1), 0)
  const got = (svg.match(/<path d="M/g) || []).length + (svg.match(/<circle /g) || []).length
    - (svg.match(/<circle[^>]*class="div-flag"/g) || []).length
  if (got !== want) fail(code, `格子数不符：画了 ${got}，应为 ${want}`)

  // 目标价必须可见或明确缺失，不能画到画布外
  const target = a.plan ? a.plan.target : null
  console.log(`  ✓ ${width}×${height}px · ${attrCount} 个坐标 · ${got} 格 · 目标 ${target ?? '不可用'} · ${note}`)
  if (target !== null && !svg.includes('计数目标')) fail(code, '有目标价但没画目标线')
}

console.log(failed ? `\n✗ ${failed} 项不通过` : '\n✓ 图表回归全部通过')
process.exit(failed ? 1 : 0)
