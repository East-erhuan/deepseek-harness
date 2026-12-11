// 点数图（Point & Figure）引擎 + 威科夫计数法。
// 口径说明：
//   1 个格子 = box 元；格内用 [i*box, (i+1)*box) 的整数索引表示；
//   X 列上涨、O 列下跌；反向需要走满 reversal 个格子才换列（默认 3 格反转）。
//   水平计数 = 基数区（横盘）列数 × 反转格数 × 格子大小，自突破位顺向投射；
//   垂直计数 = 当前推进段格数 × 反转格数 × 格子大小，自推进段起点投射。

const num = (v) => Number.isFinite(v)
const r3 = (v) => Math.round(v * 1000) / 1000
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export function niceStep(value) {
  if (!(value > 0)) return 0.01
  const exp = Math.floor(Math.log10(value))
  const base = 10 ** exp
  const f = value / base
  for (const c of [1, 2, 2.5, 5, 10]) {
    if (f <= c + 1e-9) return Number((c * base).toPrecision(6))
  }
  return Number((10 * base).toPrecision(6))
}

/** 平均真实波幅，用于自动选格子。 */
function atr(bars, window = 14) {
  const tail = bars.slice(-(window + 1))
  let sum = 0
  let n = 0
  for (let i = 1; i < tail.length; i += 1) {
    const h = tail[i].high
    const l = tail[i].low
    const pc = tail[i - 1].close
    sum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc))
    n += 1
  }
  return n ? sum / n : 0
}

export function autoBox(bars, reversal = 3) {
  const closes = bars.map((b) => b.close).filter(num)
  const last = closes.length ? closes[closes.length - 1] : 0
  const hi = Math.max(...bars.map((b) => b.high).filter(num))
  const lo = Math.min(...bars.map((b) => b.low).filter(num))
  const a = atr(bars, 14)
  const fromAtr = a > 0 ? a * (0.55 * (3 / Math.max(1, reversal))) : last * 0.006
  // 让整段行情落在约 70 个格子内，点数图才不会高得像电线杆
  const fromSpan = (hi - lo) / 70
  const floor = Math.max(last * 0.0015, 0.01)
  return niceStep(clamp(Math.max(fromAtr, fromSpan), floor, last * 0.08))
}

export function buildPnf(bars, box, reversal = 3) {
  if (!(box > 0)) throw new Error('格子大小必须大于 0')
  const rev = Math.max(1, Math.round(reversal))
  const idxOf = (p) => Math.floor(p / box + 1e-9)
  const columns = []
  let cur = null
  const volOf = (bar) => (Number.isFinite(bar.vol) ? bar.vol : 0)

  for (const bar of bars) {
    if (!num(bar.high) || !num(bar.low)) continue
    const hi = idxOf(bar.high)
    const lo = idxOf(bar.low)
    const v = volOf(bar)

    if (!cur) {
      cur = {
        dir: 1,
        hi: Math.max(hi, lo),
        lo: Math.min(hi, lo),
        startDate: bar.date,
        endDate: bar.date,
        hiDate: bar.date,
        loDate: bar.date,
        vol: v,
        days: 1,
      }
      columns.push(cur)
      continue
    }

    if (cur.dir === 1) {
      if (hi > cur.hi) {
        cur.hi = hi
        cur.hiDate = bar.date
        cur.endDate = bar.date
      }
      if (cur.hi - lo >= rev) {
        cur = {
          dir: -1,
          hi: cur.hi - 1,
          lo,
          startDate: bar.date,
          endDate: bar.date,
          hiDate: bar.date,
          loDate: bar.date,
          vol: 0,
          days: 0,
        }
        columns.push(cur)
      }
    } else {
      if (lo < cur.lo) {
        cur.lo = lo
        cur.loDate = bar.date
        cur.endDate = bar.date
      }
      if (hi - cur.lo >= rev) {
        cur = {
          dir: 1,
          lo: cur.lo + 1,
          hi,
          startDate: bar.date,
          endDate: bar.date,
          hiDate: bar.date,
          loDate: bar.date,
          vol: 0,
          days: 0,
        }
        columns.push(cur)
      }
    }
    // 每根日线的成交量只归到一个列（成交当时所在的那列），
    // 这样每列的量就是「价格在这一列停留期间的努力」，不会跨列重复计数。
    cur.vol += v
    cur.days += 1
  }

  return columns
}

function pivots(columns) {
  const highs = []
  const lows = []
  for (let i = 1; i < columns.length - 1; i += 1) {
    const c = columns[i]
    if (c.hi > columns[i - 1].hi && c.hi >= columns[i + 1].hi) highs.push(i)
    if (c.lo < columns[i - 1].lo && c.lo <= columns[i + 1].lo) lows.push(i)
  }
  return { highs, lows }
}

/** 日线合成周线（按周一分组的自然周，最后一根 date 取该周最后一个交易日）。 */
export function toWeekly(bars) {
  const out = []
  let cur = null
  let key = ''
  for (const b of bars) {
    const iso = /^\d{8}$/.test(b.date) ? `${b.date.slice(0, 4)}-${b.date.slice(4, 6)}-${b.date.slice(6, 8)}` : b.date
    const t = Date.parse(`${iso}T00:00:00Z`)
    if (!Number.isFinite(t)) continue
    const dow = (new Date(t).getUTCDay() + 6) % 7 // 周一 = 0
    const monday = new Date(t - dow * 86400000).toISOString().slice(0, 10)
    if (!cur || monday !== key) {
      key = monday
      cur = {
        date: b.date,
        week: monday,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        vol: Number.isFinite(b.vol) ? b.vol : 0,
        amount: Number.isFinite(b.amount) ? b.amount : 0,
        pctChg: 0,
      }
      out.push(cur)
      continue
    }
    cur.date = iso
    cur.high = Math.max(cur.high, b.high)
    cur.low = Math.min(cur.low, b.low)
    cur.close = b.close
    cur.vol += Number.isFinite(b.vol) ? b.vol : 0
    cur.amount += Number.isFinite(b.amount) ? b.amount : 0
  }
  // 首周常常只有一两天，波动会被放大；不足两根日线的周不参与周线计数
  return out
}

/**
 * 量价分析：
 *  - 每列成交量（努力）与列高度（结果）对照，找经典量价背离；
 *  - 按价格档位累计成交量，得到成交量分布（POC / 高量节点）。
 */
export function volumeStudy(columns, box, opts = {}) {
  const scan = Math.max(0, columns.length - (opts.scan || 20))
  // 一列可能横跨十几天，直接比总量会把「停留久」误判成「放量」；
  // 所以统一折算成「每天的平均成交量」再比（努力 ÷ 时间）。
  const perDay = (c) => (c.days > 0 && Number.isFinite(c.vol) ? c.vol / c.days : 0)
  const vols = columns.map(perDay).filter((v) => v > 0)
  const avgAll = vols.length ? vols.reduce((s, v) => s + v, 0) / vols.length : 0

  const divergences = []
  for (let i = 1; i < columns.length; i += 1) {
    const c = columns[i]
    let j = i - 1
    while (j >= 0 && columns[j].dir !== c.dir) j -= 1
    if (j < 0) continue
    const p = columns[j]
    const cv = perDay(c)
    const pv = perDay(p)
    if (!(cv > 0) || !(pv > 0)) continue
    const dv = cv / pv
    const higherHigh = c.dir === 1 && c.hi > p.hi
    const lowerLow = c.dir === -1 && c.lo < p.lo
    const flatColumn = c.hi - c.lo + 1 <= 2
    let ev = null
    if (higherHigh && dv <= 0.8) {
      ev = { type: 'weak-high', label: '缩量新高', bias: 'bearish', note: `价格上了新台阶（${r3((c.hi + 1) * box)}），日均成交量只有上一次同向列的 ${Math.round(dv * 100)}%，努力没跟上结果。` }
    } else if (higherHigh && dv >= 1.6 && flatColumn) {
      ev = { type: 'heavy-stall', label: '放量滞涨', bias: 'bearish', note: `日均成交量放到 ${Math.round(dv * 100)}%，价格却只挤出 ${c.hi - c.lo + 1} 格，像在派发。` }
    } else if (!higherHigh && dv >= 1.6 && c.dir === 1) {
      ev = { type: 'churn', label: '放量不过前高', bias: 'bearish', note: `日均量放到 ${Math.round(dv * 100)}%，仍未超过前一个高点（${r3((p.hi + 1) * box)}），上方有供给。` }
    } else if (lowerLow && dv <= 0.8) {
      ev = { type: 'fade-low', label: '缩量新低', bias: 'bullish', note: `跌破前低（${r3(c.lo * box)}）却是缩量（${Math.round(dv * 100)}%），卖压衰竭。` }
    } else if (lowerLow && dv >= 1.6) {
      ev = { type: 'heavy-break', label: '放量破位', bias: 'bearish', note: `日均量放到 ${Math.round(dv * 100)}% 跌破前低，抛压确认。` }
    } else if (!lowerLow && dv >= 1.6 && c.dir === -1) {
      ev = { type: 'absorb', label: '放量不跌', bias: 'bullish', note: `日均量放到 ${Math.round(dv * 100)}%，价却没跌破前低（${r3(p.lo * box)}），有承接。` }
    }
    if (!ev) continue
    // 同一种背离在相邻几列里连续出现只算一次，避免把一段趋势数成「九处背离」
    const dup = divergences.some((d) => d.type === ev.type && i - d.i <= 6)
    if (dup) continue
    divergences.push({ i, date: c.endDate, price: c.dir === 1 ? r3((c.hi + 1) * box) : r3(c.lo * box), ratio: Number(dv.toFixed(2)), ...ev })
  }

  const recent = divergences.filter((d) => d.i >= scan)
  const bearish = recent.filter((d) => d.bias === 'bearish').length
  const bullish = recent.filter((d) => d.bias === 'bullish').length
  let verdict
  if (bearish >= 2 && bearish > bullish) {
    verdict = { code: 'distribution', label: '量价背离：偏派发', note: `近 20 列里有 ${bearish} 处看跌背离（缩量新高 / 放量滞涨 / 放量不过前高），上攻的努力在衰减。` }
  } else if (bullish >= 2 && bullish > bearish) {
    verdict = { code: 'absorption', label: '量价背离：偏吸筹', note: `近 20 列有 ${bullish} 处看涨背离（缩量新低 / 放量不跌），卖压在衰竭。` }
  } else if (recent.length === 0) {
    verdict = { code: 'neutral', label: '量价中性', note: '近段没有出现典型的量价背离。' }
  } else {
    verdict = { code: 'mixed', label: '量价信号混合', note: `近段看涨 ${bullish} 处、看跌 ${bearish} 处，方向不一致，以价格结构为主。` }
  }

  const lastPerDay = perDay(columns[columns.length - 1] || {})
  return {
    avgPerDay: r3(avgAll),
    lastPerDay: r3(lastPerDay),
    latestRatio: avgAll > 0 ? Number((lastPerDay / avgAll).toFixed(2)) : 0,
    divergences: recent.slice(-6),
    bearish,
    bullish,
    verdict,
  }
}

/** 按价格档位累计成交量 → 成交量分布（POC 与高量节点）。 */
export function volumeAtPrice(bars, box) {
  const map = new Map()
  for (const b of bars) {
    if (!num(b.high) || !num(b.low) || !(box > 0)) continue
    const tp = (b.high + b.low + b.close) / 3
    const i = Math.floor(tp / box + 1e-9)
    map.set(i, (map.get(i) || 0) + (Number.isFinite(b.vol) ? b.vol : 0))
  }
  const rows = [...map.entries()]
    .map(([i, vol]) => ({ index: i, price: r3(i * box), high: r3((i + 1) * box), vol: r3(vol) }))
    .sort((a, b) => b.vol - a.vol)
  const total = rows.reduce((s, r) => s + r.vol, 0)
  const top = rows.slice(0, 5).map((r) => ({ ...r, share: total > 0 ? Number(((r.vol / total) * 100).toFixed(1)) : 0 }))
  return { poc: top.length ? top[0].price : null, top, total: r3(total) }
}

function dateMs(d) {
  const t = Date.parse(d)
  return Number.isFinite(t) ? t : 0
}

/**
 * 主入口：给日线，返回图表数据 + 威科夫判读 + 计数目标 + 交易计划。
 * @param {Array<{date,open,high,low,close,vol}>} bars 升序
 */
export function analyze(bars, options = {}) {
  const reversal = clamp(Math.round(Number(options.reversal) || 3), 1, 10)
  const boxInput = Number(options.box)
  const box = boxInput > 0 ? niceStep(boxInput) : autoBox(bars, reversal)
  const columns = buildPnf(bars, box, reversal)
  const lastClose = bars[bars.length - 1]?.close ?? 0

  const base = {
    box,
    reversal,
    lastClose,
    bars: bars.length,
    range: { startDate: bars[0]?.date || '', endDate: bars[bars.length - 1]?.date || '' },
    columns: [],
    totalColumns: columns.length,
    phase: { code: 'unknown', label: '样本不足', note: '' },
    horizontal: null,
    vertical: null,
    events: [],
    plan: null,
    confidence: { score: 0, grade: 'C', reasons: ['点数图列数不足以形成结构'] },
    note: '',
  }
  if (!columns.length) return base

  const lowIdx = Math.min(...columns.map((c) => c.lo))
  const highIdx = Math.max(...columns.map((c) => c.hi))
  base.columns = columns.map((c, i) => ({
    i,
    dir: c.dir,
    lo: c.lo,
    hi: c.hi,
    low: r3(c.lo * box),
    high: r3((c.hi + 1) * box),
    startDate: c.startDate,
    endDate: c.endDate,
    vol: r3(c.vol || 0),
    days: c.days || 0,
  }))
  base.low = r3(lowIdx * box)
  base.high = r3((highIdx + 1) * box)

  // 相对位置：同一个「吸筹」在三年区间的底部还是顶部，含义完全不同
  const posPct = base.high > base.low
    ? Number((((lastClose - base.low) / (base.high - base.low)) * 100).toFixed(1))
    : 50
  base.position = {
    pct: posPct,
    zone: posPct <= 30 ? 'bottom' : posPct >= 70 ? 'top' : 'middle',
    label: posPct <= 30 ? '区间下沿' : posPct >= 70 ? '区间上沿' : '区间中部',
  }

  const n = columns.length
  if (n < 6) {
    base.note = '点数图只有 ' + n + ' 列，结构太薄。可放长区间或放大格子再试。'
    base.confidence = { score: 15, grade: 'C', reasons: ['列数少于 6'] }
    return base
  }

  const last = columns[n - 1]

  // ---- 基数区间：在高度上限内，取「结束于当前列」的最宽连续列 ----
  // 点数图的基数必须是能看出来的横盘堆量，所以先限高、再求宽；
  // 8 格装不下就放宽到 12/16/20，仍装不下说明当下没有像样的基数。
  const tailLimit = Math.max(0, n - 40)
  const windowRange = (a, b) => {
    let hi = -Infinity
    let lo = Infinity
    for (let i = a; i <= b; i += 1) {
      hi = Math.max(hi, columns[i].hi)
      lo = Math.min(lo, columns[i].lo)
    }
    return { hi, lo }
  }

  // 从末列往前扩窗，窗口高度（格子数）不能超过 cap；收益递减的 cap 逐级放宽。
  // 横盘区间的天然边界 = 窗口第一次「吃掉」前一段趋势时高度爆掉的位置。
  // cap 与反转格数挂钩：反转越大，列本身越高，允许的区间也更高。
  const caps = [
    Math.max(6, reversal * 3),
    Math.max(9, Math.round(reversal * 4.5)),
    Math.max(12, reversal * 7),
  ]
  let startIdx = n - 1
  let windowHi = last.hi
  let windowLo = last.lo
  let narrow = true
  for (const limit of caps) {
    let s = n - 1
    let hi = last.hi
    let lo = last.lo
    while (s - 1 >= tailLimit) {
      const cand = windowRange(s - 1, n - 1)
      if (cand.hi - cand.lo + 1 > limit) break
      s -= 1
      hi = cand.hi
      lo = cand.lo
    }
    startIdx = s
    windowHi = hi
    windowLo = lo
    // 至少 5 列（基数 4 列）才算“有横盘结构”
    if (n - 1 - s + 1 >= 5) { narrow = false; break }
  }

  // 上/下界取「突破前」的形状：末列很可能正是突破列，不能拿它自己的高点当阻力
  const baseEnd = Math.max(startIdx, n - 2)
  const prior = windowRange(startIdx, baseEnd)
  const resistIdx = prior.hi
  const supportIdx = prior.lo
  const height = windowHi - windowLo + 1

  // 计数方向：威科夫数的是「因果关系」——底部横盘向上量，顶部横盘向下量。
  // 所以先看突破（收盘确认），再看这段横盘站在样本区间的哪一端；
  // 只有价格落在区间中部、方向确实模糊时，才跟随最新一列。
  // 反过来做（只看最新列方向）会让一次三格回抽把整张图的结论翻到另一侧。
  const breakoutUp = r3((resistIdx + 1) * box)
  const breakoutDown = r3(supportIdx * box)
  const brokeUp = lastClose > breakoutUp
  const brokeDown = lastClose < breakoutDown
  let up
  if (brokeUp) up = true
  else if (brokeDown) up = false
  else if (posPct <= 40) up = true
  else if (posPct >= 60) up = false
  else up = last.dir === 1

  // 威科夫的「计数线」规则：宽度只数穿过上沿（吸筹）/ 下沿（派发）的列，
  // 而不是把整个区间的列都算进去——不然宽而高的 V 型区间会被严重高估。
  // 计数线取「上界下一格到上界」这条带（容差随反转格数走），避免单根插针独占计数。
  const tol = Math.max(1, Math.round(reversal / 2))
  const countLine = up ? Math.max(supportIdx, resistIdx - tol) : Math.min(resistIdx, supportIdx + tol)
  let width = 0
  for (let i = startIdx; i <= baseEnd; i += 1) {
    const c = columns[i]
    if (c.lo <= countLine && c.hi >= countLine) width += 1
  }
  narrow = width < 4

  const count = width * reversal * box

  // 计数方向由上面的 up 决定：向上量从阻力上沿起算，向下量从支撑下沿起算
  const rawTarget = up ? breakoutUp + count : breakoutDown - count
  // 宽度不到 2 列 = 那条边只被碰过一次，不构成可供计数的横盘堆量，目标一律不给。
  // 高度超过 16 格 = 这已经是宽幅震荡或趋势段，不是横盘基数，计数会被系统性高估。
  // 向下计数打到 0 以下同理：基数与价格比例失衡，宁可给 null 也不给负数。
  const horizTarget = width >= 2 && height <= 16 && rawTarget > box ? r3(rawTarget) : null
  // 量度目标跑出样本价格区间太远，说明「基数」其实是一段趋势而不是横盘：
  // 数字可以显示，但必须降级为纯理论量度，不能当交易目标用。
  const seriesLow = Math.min(...bars.map((b) => b.low))
  const seriesHigh = Math.max(...bars.map((b) => b.high))
  const beyondRange = horizTarget !== null && (up
    ? horizTarget > seriesHigh * 1.8
    : horizTarget < seriesLow * 0.85)
  const reliable = !narrow && horizTarget !== null && height <= 12 && !beyondRange

  base.horizontal = {
    width,
    height,
    startIndex: startIdx,
    endIndex: baseEnd,
    startDate: columns[startIdx].startDate,
    endDate: columns[baseEnd].endDate,
    count: r3(count),
    support: r3(supportIdx * box),
    resistance: r3((resistIdx + 1) * box),
    breakoutUp,
    breakoutDown,
    target: horizTarget,
    direction: up ? 'up' : 'down',
    narrow,
    beyondRange,
    countLine: r3(countLine * box),
    reliable,
    formula: `${width} 列 × ${reversal} 反转 × ${box} 元 = ${r3(count)} 元`,
    note: width < 2
      ? `计数线上只有 ${width} 列，这条边还没形成像样的横盘堆量，水平计数不成立。`
      : height > 16
        ? `区间高度 ${height} 格，已经是一段宽幅震荡而非横盘基数，水平计数会被系统性高估，不给目标。`
        : narrow
          ? `横盘结构只有 ${width} 列，宽度不足，水平计数只能作参考；换更长周期或更小格子再看。`
          : horizTarget === null
            ? '按当前格子与基数，向下计数的目标已在 0 以下：说明基数与价格比例失衡，请放大格子或缩短区间。'
            : beyondRange
              ? `量度目标 ${horizTarget} 已远出样本区间（${r3(seriesLow)} – ${r3(seriesHigh)}）：这段「基数」更像单边趋势而非横盘，该目标只是理论量度，不可当交易目标。`
              : null,
  }

  // ---- 垂直计数：当前推进段 ----
  // 垂直量的是「脉冲腿」，方向跟随上面的 up：如果最新几列只是反向回抽，
  // 要跳过它们找上一段顺势的推进，否则回抽腿会被当成进攻腿往反方向量。
  let legEnd = n - 1
  while (legEnd >= 0 && columns[legEnd].dir !== (up ? 1 : -1)) legEnd -= 1
  let legStart = legEnd
  while (legStart > 0 && columns[legStart - 1].dir === columns[legEnd]?.dir) legStart -= 1
  const legFirst = legEnd >= 0 ? columns[legStart] : null
  const legLast = legEnd >= 0 ? columns[legEnd] : null
  const legBoxes = legFirst ? (up ? legLast.hi - legFirst.lo : legFirst.hi - legLast.lo) : 0
  const legColumns = legEnd >= 0 ? legEnd - legStart + 1 : 0
  const vCount = legBoxes * reversal * box
  const vBase = legFirst ? (up ? r3(legFirst.lo * box) : r3((legFirst.hi + 1) * box)) : 0
  const vRaw = up ? vBase + vCount : vBase - vCount
  if (legBoxes >= 2 && vRaw > box) {
    base.vertical = {
      legColumns,
      boxes: legBoxes,
      count: r3(vCount),
      base: vBase,
      target: r3(vRaw),
      direction: up ? 'up' : 'down',
      reliable: legBoxes >= reversal,
      formula: `${legBoxes} 格 × ${reversal} 反转 × ${box} 元 = ${r3(vCount)} 元`,
      note: legBoxes >= reversal ? null : '推进段不足一个反转，垂直计数偏弱。',
    }
  } else {
    base.vertical = null
  }

  // ---- 阶段 ----
  // 顺序原则：先判「有没有突破」，再判「价格站在区间的哪一端」，
  // 最后才用当前列的方向补细节——否则一根反向列就能把阶段从吸筹改写成派发。
  let phase
  if (brokeUp) {
    phase = { code: 'markup', label: '拉升 / 突破', note: '价格已越过区间上界，威科夫上属「SOS 强势信号」区间。' }
  } else if (brokeDown) {
    phase = { code: 'markdown', label: '下跌 / 破位', note: '跌破区间下界，属 SOW 弱势信号，计数方向向下。' }
  } else if (posPct <= 30) {
    phase = { code: 'accumulation', label: '低位横盘（疑似吸筹）', note: '在样本区间下沿 30% 内来回，等上界放量突破确认；跌破下界才转弱势。' }
  } else if (posPct >= 70) {
    phase = { code: 'distribution', label: '高位横盘（疑似派发）', note: '在样本区间上沿 30% 内反复，上冲不站稳要多留一手。' }
  } else if (up && !narrow) {
    phase = { code: 'accumulation-late', label: '吸筹末期', note: '在上界反复测试，宽度足够，等放量突破确认。' }
  } else if (up) {
    phase = { code: 'accumulation', label: '吸筹中', note: '区间还在构筑，宽度偏窄，计数可靠性一般。' }
  } else {
    phase = { code: 'range-pullback', label: '区间中部（回抽）', note: '价格在区间中部掉头，两侧都没走出结构，等测试上/下界再动手。' }
  }
  base.phase = phase

  // ---- 事件：春季 / 上冲回落 / 强势 / 弱势 ----
  const events = []
  const scanFrom = Math.max(1, n - 14)
  for (let i = scanFrom; i < n; i += 1) {
    const c = columns[i]
    const prev = columns[i - 1]
    const next = columns[i + 1]
    if (c.dir === -1 && c.lo < supportIdx && next && next.dir === 1 && next.hi >= supportIdx) {
      events.push({ type: 'spring', label: '春季（Spring）', date: c.endDate, note: `下探至 ${r3(c.lo * box)} 后收回区间，属诱空测试。` })
    }
    if (c.dir === 1 && c.hi > resistIdx && next && next.dir === -1 && next.lo < resistIdx) {
      events.push({ type: 'upthrust', label: '上冲回落（UT）', date: c.endDate, note: `上试 ${r3((c.hi + 1) * box)} 未站稳，回落区间内。` })
    }
    if (c.dir === 1 && c.hi > resistIdx && (i === n - 1 || columns[i + 1]?.dir === 1)) {
      events.push({ type: 'sos', label: '强势信号（SOS）', date: c.endDate, note: `向上越过区间上界 ${r3((resistIdx + 1) * box)}。` })
    }
    if (c.dir === -1 && c.lo < supportIdx && (!next || next.dir === -1)) {
      events.push({ type: 'sow', label: '弱势信号（SOW）', date: c.endDate, note: `跌破区间下界 ${r3(supportIdx * box)}。` })
    }
    if (i === n - 1 && prev && Math.abs(c.hi - c.lo) <= 1 && Math.abs(prev.hi - prev.lo) <= 1) {
      events.push({ type: 'narrow', label: '收敛', date: c.endDate, note: '连续小格震荡，等待方向选择。' })
    }
  }
  // 同类事件最多留两条，避免连续 Spring 刷屏
  const kept = []
  for (const e of events) {
    const same = kept.filter((k) => k.type === e.type).length
    if (same >= 2) continue
    kept.push(e)
  }
  base.events = kept.slice(-5)

  // ---- 交易计划 ----
  const volTail = bars.slice(-5).reduce((s, b) => s + (b.vol || 0), 0) / Math.max(1, Math.min(5, bars.length))
  const volBase = bars.slice(-25, -5).reduce((s, b) => s + (b.vol || 0), 0) / Math.max(1, Math.min(20, bars.slice(-25, -5).length))
  const volRatio = volBase > 0 ? Number((volTail / volBase).toFixed(2)) : 0

  const dirUp = base.horizontal.direction === 'up'
  const hTarget = base.horizontal.target
  const vTarget = base.vertical ? base.vertical.target : null
  // 主目标用水平计数（因→果）；水平计数不可用时退回垂直计数；都没有就不给交易计划
  const target = hTarget !== null ? hTarget : vTarget
  // 第二目标必须和入场拉开一个格子以上，否则「第二目标 = 入场价」这种废话会印出来
  const secondRaw = hTarget !== null ? vTarget : null
  const entry = dirUp ? Math.max(lastClose, breakoutUp) : Math.min(lastClose, breakoutDown)
  const target2 = secondRaw !== null && Math.abs(secondRaw - entry) > box ? secondRaw : null

  // 止损取「最近一段结构」的低点，而不是区间底部：
  //   长仓 = max(区间下沿, 最近一根 O 列低点, 最近一根已完成 X 列低点) 再外推一格；
  //   理由：区间底作为止损会把风险放大两三倍，盈亏比变成摆设；最近一根 X 列低点是
  //   突破前后的真实回踩位置，破了就是形态失败。
  // 最后再套两道闸门：最小 3%（避免 0.5% 的假止损）、最大 12%（避免 30% 的假盈亏比）。
  const MIN_RISK = 0.03
  const MAX_RISK = 0.12
  let stopClamped = false
  let structuralLine
  if (dirUp) {
    const lows = [supportIdx]
    for (let i = n - 1; i >= startIdx; i -= 1) {
      if (columns[i].dir === -1) { lows.push(columns[i].lo); break }
    }
    for (let i = n - 2; i >= startIdx; i -= 1) {
      if (columns[i].dir === 1) { lows.push(columns[i].lo); break }
    }
    structuralLine = Math.max(...lows.filter((v) => Number.isFinite(v))) - 1
  } else {
    const highs = [resistIdx]
    for (let i = n - 1; i >= startIdx; i -= 1) {
      if (columns[i].dir === 1) { highs.push(columns[i].hi); break }
    }
    for (let i = n - 2; i >= startIdx; i -= 1) {
      if (columns[i].dir === -1) { highs.push(columns[i].hi); break }
    }
    structuralLine = Math.min(...highs.filter((v) => Number.isFinite(v))) + 1
  }
  let stop = r3(structuralLine * box)
  const rawRisk = Math.abs(entry - stop)
  if (entry > 0 && rawRisk < entry * MIN_RISK) {
    stop = r3(dirUp ? entry - entry * MIN_RISK : entry + entry * MIN_RISK)
  } else if (entry > 0 && rawRisk > entry * MAX_RISK) {
    stop = r3(dirUp ? entry - entry * MAX_RISK : entry + entry * MAX_RISK)
    stopClamped = true
  }

  // 目标必须真的在入场价的顺向一侧，否则「目标 = 入场」或「目标在反方向」都是废单
  const targetValid = target !== null && (dirUp ? target > entry + box : target < entry - box)
  if (targetValid) {
    const risk = Math.abs(entry - stop)
    const reward = Math.abs(target - entry)
    const rr = risk > 0 ? Number((reward / risk).toFixed(2)) : 0

    const recent = bars.slice(-20)
    const slope = recent.length >= 2
      ? (recent[recent.length - 1].close - recent[0].close) / Math.max(1, recent.length - 1)
      : 0
    const etaDays = slope !== 0 ? Math.round(Math.abs(target - lastClose) / Math.abs(slope)) : 0

    // 突破还没发生 = 条件单，不能当成现价可进的建议
    const conditional = dirUp ? !brokeUp : !brokeDown
    const trigger = dirUp ? `放量突破 ${breakoutUp}` : `跌破 ${breakoutDown}`
    const rewardPct = entry > 0 ? Number(((reward / entry) * 100).toFixed(1)) : 0
    let note = conditional ? `条件单：${trigger} 后才成立，破位前只观察不动手。` : `已${dirUp ? '突破' : '跌破'} ${dirUp ? breakoutUp : breakoutDown}，形态成立。`
    if (stopClamped) note += ` 结构止损原本在 ${r3(rawRisk / Math.max(1e-9, entry) * 100)}% 之外，已按 ${Math.round(MAX_RISK * 100)}% 风险上限收紧到 ${stop}。`
    if (base.horizontal.beyondRange) note += ' 水平计数目标已跑出历史区间，仅作理论量度，优先看第二目标。'
    if (rewardPct > 40) note += ` 计数量度 ${rewardPct}%，幅度偏大，先用较近一档目标。`

    base.plan = {
      direction: dirUp ? 'up' : 'down',
      entry,
      stop,
      target,
      target2,
      risk: r3(risk),
      riskPct: entry > 0 ? Number(((risk / entry) * 100).toFixed(1)) : 0,
      rewardPct,
      rr,
      etaDays: Number.isFinite(etaDays) ? etaDays : 0,
      volRatio,
      source: hTarget !== null ? 'horizontal' : 'vertical',
      conditional,
      trigger,
      stopClamped,
      note,
    }
  } else {
    base.plan = null
    // 没有计划也要说清是「没量度」还是「有量度但方向不成立」，不然界面只剩一句空白
    if (target === null) {
      base.planNote = '当前结构算不出可用的计数目标（基数太窄或区间太高），先等价格走出明确的横盘再数。'
    } else {
      base.planNote = `计数目标 ${target} 落在入场价 ${entry} 的${dirUp ? '下方' : '上方'}，${dirUp ? '做多' : '做空'}没有量度空间，暂不给交易计划。`
    }
  }

  // ---- 置信度 ----
  const reasons = []
  let score = 0
  if (base.horizontal.reliable) { score += 25; reasons.push(`基数 ${width} 列 × 高 ${height} 格，具备因果结构`) }
  else if (width >= 6) { score += 16; reasons.push(`基数 ${width} 列，宽度尚可但区间偏高`) }
  else if (width >= 4) { score += 8; reasons.push(`基数仅 ${width} 列，宽度不足`) }
  else { reasons.push(`横盘区仅 ${width} 列，几乎不成基数`) }

  if (height <= 10) { score += 15; reasons.push('区间高度紧凑，计数不易失真') }
  else if (height <= 16) { score += 8; reasons.push('区间高度偏高') }
  else reasons.push('区间过高，更像趋势段而非横盘')

  const touches = columns.slice(startIdx, baseEnd + 1).filter((c) => c.hi === resistIdx).length
    + columns.slice(startIdx, baseEnd + 1).filter((c) => c.lo === supportIdx).length
  if (touches >= 3) { score += 15; reasons.push(`支撑/阻力被测试 ${touches} 次`) }
  else if (touches >= 2) { score += 8; reasons.push('支撑/阻力测试 2 次') }

  if (volRatio >= 1.5) { score += 20; reasons.push(`近 5 日量能 ${volRatio}×，突破有量`) }
  else if (volRatio >= 1.1) { score += 12; reasons.push(`量能温和放大 ${volRatio}×`) }
  else if (volRatio > 0) reasons.push(`量能 ${volRatio}×，突破缺量`)

  if (target !== null && target2 !== null) {
    const gap = Math.abs(target - target2) / Math.max(target, target2)
    if (gap <= 0.12) { score += 15; reasons.push('水平与垂直目标互相印证') }
    else if (gap <= 0.3) { score += 7; reasons.push('两种计数目标接近') }
    else reasons.push('两种计数分歧较大')
  } else {
    score -= 8
    reasons.push('只有单一计数可用')
  }

  if (Math.abs(last.hi - last.lo) + 1 >= 3) { score += 8; reasons.push('推进段有力度') }

  reasons.push(`价格处于${base.position.label}（${posPct}%）`)
  if (base.horizontal.beyondRange) {
    score -= 10
    reasons.push('水平计数目标跑出样本区间，更像趋势延伸而非基数量度')
  }
  if (base.plan && base.plan.stopClamped) {
    reasons.push('结构止损过远，已按 12% 风险上限收紧')
  }
  if (base.plan && base.plan.rewardPct > 40) {
    score -= 6
    reasons.push('计数量度幅度偏大，目标偏激进')
  }

  // ---- 量价：每列成交量 + 成交量分布 ----
  base.volume = volumeStudy(columns, box)
  base.volumeProfile = volumeAtPrice(bars, box)
  if (base.plan) {
    const vs = base.volume
    const upPlan = base.plan.direction === 'up'
    if (upPlan && vs.bearish >= 2) {
      score -= 8
      reasons.push(`量价背离：${vs.bearish} 处看跌信号（缩量新高 / 放量滞涨），做多要多留一手`)
    }
    if (!upPlan && vs.bullish >= 2) {
      score -= 8
      reasons.push(`量价背离：${vs.bullish} 处看涨信号（缩量新低 / 放量不跌），做空要防反抽`)
    }
    if (upPlan && vs.bullish >= 2) {
      score += 5
      reasons.push('量价配合：卖压衰竭，做多方向有量能支持')
    }
    if (!upPlan && vs.bearish >= 2) {
      score += 5
      reasons.push('量价配合：上攻缺量，做空方向有量能支持')
    }
  }

  score = clamp(score, 0, 96)
  const grade = score >= 70 ? 'A' : score >= 45 ? 'B' : 'C'
  base.confidence = { score, grade, reasons, volRatio }
  base.touches = touches
  base.bias = up ? 'up' : 'down'

  return base
}

// ---------------------------------------------------------------------------
// 周线 / 日线双周期共振
// ---------------------------------------------------------------------------

const RESONANCE = {
  'aligned-up': { label: '周线日线共振向上', score: 12, note: '大周期与小周期同向，顺势单子的胜率更高。' },
  'aligned-down': { label: '周线日线共振向下', score: 12, note: '两个周期一起向下，做多要格外小心。' },
  pullback: { label: '周线向上、日线回抽', score: 4, note: '大周期向上，日线在回调，属于顺势里的等待位。' },
  counter: { label: '日线做多、周线未转（逆势）', score: -12, note: '逆着周线方向做多，只能当反弹对待，仓位要减半。' },
  'counter-down': { label: '日线做空、周线仍向上（逆势）', score: -12, note: '逆着周线方向做空，容易被反抽打掉，只适合快进快出。' },
  unknown: { label: '周线样本不足', score: 0, note: '周线柱子太少（不足 20 周），本次不做双周期过滤。' },
}

function summarizeWeekly(w) {
  const h = w.horizontal
  return {
    box: w.box,
    reversal: w.reversal,
    columns: w.totalColumns,
    bars: w.bars,
    range: w.range,
    lastClose: w.lastClose,
    phase: w.phase?.label || '',
    phaseCode: w.phase?.code || '',
    bias: w.bias,
    position: w.position ? { pct: w.position.pct, label: w.position.label } : null,
    support: h?.support ?? null,
    resistance: h?.resistance ?? null,
    width: h?.width ?? null,
    height: h?.height ?? null,
    target: h?.target ?? null,
    targetDirection: h?.direction ?? null,
    verticalTarget: w.vertical?.target ?? null,
  }
}

/**
 * 双周期分析：日线照常分析，周线独立跑一次点数图，再做共振判定。
 * 共振结果直接回写到日线的置信度与交易计划上，避免 UI 层自己拼。
 */
export function analyzePair(bars, options = {}) {
  const daily = analyze(bars, options)
  const weeklyBars = toWeekly(bars)
  // 周线格子必须比日线大，否则周线的「一格」和日线一样，等于没换时间尺度。
  // ATR 自动值偶尔会和日线撞车（细小价格、niceStep 取整），这里补一个下限。
  const rev = options.reversal || 3
  const wAuto = weeklyBars.length >= 20 ? autoBox(weeklyBars, rev) : 0
  const wBox = wAuto > daily.box ? wAuto : niceStep(daily.box * 1.6)
  const weeklyFull = weeklyBars.length >= 20
    ? analyze(weeklyBars, { reversal: rev, box: wBox })
    : null

  let code = 'unknown'
  if (weeklyFull) {
    const dUp = daily.bias === 'up'
    const wUp = weeklyFull.bias === 'up'
    if (dUp && wUp) code = 'aligned-up'
    else if (!dUp && !wUp) code = 'aligned-down'
    else if (dUp && !wUp) code = 'counter'
    else code = 'pullback'
  }
  // 做空但周线向上，逻辑上不成立；这里单独标出来（日线向下、周线向上是 pullback 的镜像）
  if (weeklyFull && daily.bias === 'down' && weeklyFull.bias === 'up' && daily.plan?.direction === 'down') {
    code = 'counter-down'
  }
  const res = { code, ...RESONANCE[code] }

  if (code !== 'unknown') {
    const conf = daily.confidence
    conf.score = clamp(conf.score + res.score, 0, 96)
    conf.grade = conf.score >= 70 ? 'A' : conf.score >= 45 ? 'B' : 'C'
    conf.reasons.push(`${res.label}：${res.note}`)
    if (daily.plan) {
      daily.plan.resonance = code
      daily.plan.resonanceLabel = res.label
      if (code === 'counter' || code === 'counter-down') {
        daily.plan.note = `${daily.plan.note ? `${daily.plan.note} ` : ''}${res.note}`
      }
    }
  }

  return { daily, weekly: weeklyFull ? summarizeWeekly(weeklyFull) : null, resonance: res }
}
