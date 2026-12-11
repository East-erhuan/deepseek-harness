/**
 * 结构自检（不依赖回测、不联网）：把「合并后的 B1 家族」钉成可执行的契约。
 *
 *   1. b1_cross 必须被路由到 b1，且 deprecationNotice 给出提示（不静默）
 *   2. b1all 展开成 3 个口径，STRATEGIES 里不再有 b1_cross
 *   3. b1_shrink ⊂ b1：在真实库上逐日求值，不允许出现任何反例
 *
 * 用法： node scripts/nesting-check.mjs [endDate] [sampleSize]
 * 退出码：0 全部通过；1 有断言失败。
 */
import { Store } from '../lib/db.js'
import { DEFAULT_PARAMS, STRATEGIES, STRATEGY_IDS, buildContext, getStrategy } from '../lib/strategies.js'
import { deprecationNotice, normalizeIds } from '../lib/screen.js'

const endDate = process.argv[2] || ''
const sampleSize = Math.max(10, Number(process.argv[3]) || 300)
const fails = []
const check = (ok, label, detail = '') => {
  if (!ok) fails.push(label)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`)
}

// --- 1/2 纯结构断言 -------------------------------------------------------
check(!STRATEGY_IDS.includes('b1_cross'), 'STRATEGIES 里没有 b1_cross', STRATEGY_IDS.join(','))
check(STRATEGY_IDS.join(',') === 'b1,b1_vol,b1_shrink,b2,brick', 'B1 家族是 3 个口径', STRATEGY_IDS.join(','))
check(normalizeIds('b1_cross').join(',') === 'b1', 'b1_cross 路由到 b1', normalizeIds('b1_cross').join(','))
check(normalizeIds('b1all').join(',') === 'b1,b1_vol,b1_shrink', 'b1all = 三个口径', normalizeIds('b1all').join(','))
const notice = deprecationNotice('b1,cross,b1_cross')
check(notice.length === 1, 'deprecationNotice 只对旧 id 提示一次', JSON.stringify(notice))
check(notice[0].includes('b1_cross') && notice[0].includes('aboveKx'), '提示里写清去向', notice[0] || '—')

// --- 3 真实库逐日求值 -----------------------------------------------------
const store = new Store()
const win = await store.window(endDate || (await store.latestDate()), 260)
const b1 = getStrategy('b1')
const shrink = getStrategy('b1_shrink')
const ids = win.order
const step = Math.max(1, Math.floor(ids.length / sampleSize))

let stocks = 0
let evals = 0
let shrinkHits = 0
let b1Hits = 0
let violations = 0
let examples = []

for (let k = 0; k < ids.length && stocks < sampleSize; k += step) {
  const bars = win.bars.get(ids[k])
  if (!bars || bars.badAdj || bars.c.length < 130) continue
  const ctx = buildContext(bars)
  stocks += 1
  for (let i = 60; i < ctx.n; i += 1) {
    evals += 1
    const s = shrink.evaluate(ctx, i, DEFAULT_PARAMS).hit
    const b = b1.evaluate(ctx, i, DEFAULT_PARAMS).hit
    if (s) shrinkHits += 1
    if (b) b1Hits += 1
    if (s && !b) {
      violations += 1
      if (examples.length < 5) examples.push(`${ids[k]}@${win.dates[i]}`)
    }
  }
}

console.log(
  `\n样本 ${stocks} 只 · 逐日求值 ${evals.toLocaleString('en-US')} 次 · 窗口 ${win.start}~${win.end}` +
    `\n  b1 命中 ${b1Hits.toLocaleString('en-US')} · b1_shrink 命中 ${shrinkHits.toLocaleString('en-US')}` +
    `（占 b1 的 ${b1Hits ? ((shrinkHits / b1Hits) * 100).toFixed(1) : '0.0'}%）`,
)
check(violations === 0, 'b1_shrink ⊂ b1（0 反例）', violations ? `${violations} 例：${examples.join(' ')}` : '')

if (fails.length) {
  console.log(`\n${fails.length} 项失败：${fails.join(' / ')}`)
  process.exit(1)
}
console.log('\n全部通过。')
