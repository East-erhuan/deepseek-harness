/**
 * 五个策略的通达信原式实现（逐条对应 通达信选股策略 目录里的源码）。
 *
 * B1 家族：四个源码口径已合并成三个，共同核心是 J<13。
 *   b1        J<13 AND EMA(EMA(C,10),10)>ZXDKX
 *             原「原始版」的 C>ZXDKX 抽成过滤器 aboveKx（默认关），原「金叉版」的 13 周期并入 10 周期
 *   b1_vol    J<13 AND DIF>0 AND AVGHIGH>3.5*AVGLOW        （量能分支，只共享 J）
 *   b1_shrink J<13 AND ZXDQ(10)>ZXDKX AND 振幅<=4 AND -2<=涨跌幅<=1.8
 *             严格子集：b1_shrink ⊂ b1，由 scripts/nesting-check.mjs 守着
 *   b1_pullback 20日高点回撒5~18% AND MA(V,3)/MA(V,20)<=0.8 AND 振幅<=5 AND L>LLV(L,60)
 *             按「上升趋势中的 N 型缩量回调」重写的买点口径。walk-forward 结论：
 *             带上趋势门时 0/16 配置为正（消融显示趋势门是负贡献），去掉趋势门后 OOS≈0
 *             （三种子 +0.011/+0.010/+0.033，正折 6/8），所以默认不带趋势门
 * B2
 *   b2        REF(J,1)<0 AND 涨跌幅>3.95 AND VOL>REF(VOL,1) AND J<55
 * 砖型图
 *   brick     昨绿柱 AND 今红柱 AND 红柱>=绿柱*2/3 AND C>ZXDKX
 */

import { ampSeries, brick, dif, kdj, maTdx, pctSeries, rollingMax, rollingMin, volTriple, zxdkx, zxdq } from './indicators.js'

const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null)

function check(label, ok, value, expect) {
  return { label, ok: Boolean(ok), value: Number.isFinite(value) ? r2(value) : null, expect }
}

/** 一次性算齐六个策略要用的全部序列，避免重复计算。 */
export function buildContext(bars) {
  const n = bars.c.length
  const kd = kdj(bars.h, bars.l, bars.c, 9, 3, 3)
  const vt = volTriple(bars.v, 30)
  const ma20 = maTdx(bars.c, 20)
  const ma60 = maTdx(bars.c, 60)
  const hh20 = rollingMax(bars.h, 20)
  const ll20 = rollingMin(bars.l, 20)
  const ll60 = rollingMin(bars.l, 60)
  const vm3 = maTdx(bars.v, 3)
  const vm20 = maTdx(bars.v, 20)
  const retr20 = new Array(n)
  const legup = new Array(n)
  const volr3 = new Array(n)
  const hl = new Array(n)
  for (let i = 0; i < n; i++) {
    retr20[i] = hh20[i] > 0 ? (bars.c[i] / hh20[i] - 1) * 100 : Number.NaN
    legup[i] = ll60[i] > 0 ? (hh20[i] / ll60[i] - 1) * 100 : Number.NaN
    volr3[i] = vm20[i] > 0 ? vm3[i] / vm20[i] : Number.NaN
    hl[i] = Number.isFinite(ll60[i]) ? bars.l[i] > ll60[i] : false
  }
  return {
    n,
    c: bars.c,
    h: bars.h,
    l: bars.l,
    v: bars.v,
    ma20,
    ma60,
    hh20,
    ll20,
    ll60,
    vm3,
    vm20,
    retr20,
    legup,
    volr3,
    hl,
    k: kd.k,
    d: kd.d,
    j: kd.j,
    z10: zxdq(bars.c, 10),
    z13: zxdq(bars.c, 13),
    kx: zxdkx(bars.c),
    dif: dif(bars.c),
    avgHigh: vt.high,
    avgLow: vt.low,
    brick: brick(bars.h, bars.l, bars.c),
    pct: pctSeries(bars.c),
    amp: ampSeries(bars.h, bars.l, bars.c),
  }
}

export const DEFAULT_PARAMS = {
  jMax: 13,
  volRatio: 3.5,
  b2MinPct: 3.95,
  b2JMax: 55,
  shrinkMaxAmp: 4,
  shrinkMinPct: -2,
  shrinkMaxPct: 1.8,
  pullMin: 5,
  pullMax: 18,
  pullVsh: 0.8,
  pullAmp: 5,
  brickRatio: 2 / 3,
}

/**
 * 已并入其它策略的旧 id：请求这些 id 会被路由到新 id，并在输出里给一条提示。
 * 保留映射是为了老的调用方（清单、脚本、群里的分享链接）不静默变成「跑全部策略」。
 */
export const DEPRECATED_STRATEGIES = {
  b1_cross: 'b1',
}

export const STRATEGIES = [
  {
    id: 'b1',
    family: 'B1',
    name: 'B1 核心版',
    formula: 'J<13 AND ZXDQ(10)>ZXDKX',
    note: 'J 超卖 + 知行短期趋势线（10,10）在知行多空线之上。原「原始版」的 C>ZXDKX 改由过滤器 aboveKx 承担，原「金叉版」的 13 周期并入 10 周期',
    describe: (p) => `J<${p.jMax} 且 EMA(EMA(C,10),10)>ZXDKX`,
    evaluate(ctx, i, p) {
      const checks = [
        check(`J<${p.jMax}`, ctx.j[i] < p.jMax, ctx.j[i], `< ${p.jMax}`),
        check('ZXDQ(10)>ZXDKX', ctx.z10[i] > ctx.kx[i], ctx.z10[i] - ctx.kx[i], '> 0（相对）'),
      ]
      return { hit: checks.every((c) => c.ok), checks, score: p.jMax - ctx.j[i] }
    },
  },
  {
    id: 'b1_pullback',
    family: 'B1',
    name: 'B1 缩量回调（N 型）',
    formula: '回撤5~18% AND MA(V,3)/MA(V,20)<=0.8 AND 振幅<=5 AND L>LLV(L,60)',
    note: '按「N 型结构 + 缩量回调」重写的买点：从 20 日高点回撒 5~18%、回调不破 60 日低点、日均量缩到 3/20 比值 0.8 以下、当日小实体（振幅≤5）。默认不含趋势门（walk-forward 显示趋势门是负贡献），要趋势可勾上述的「只要收盘>多空线」',
    describe: (p) =>
      `回撒${p.pullMin}~${p.pullMax}% 且 MA(V,3)/MA(V,20)<=${p.pullVsh} 且 振幅<=${p.pullAmp}% 且 L>LLV(L,60)`,
    evaluate(ctx, i, p) {
      const dd = ctx.retr20[i]
      const vr = ctx.volr3[i]
      const checks = [
        check(`回撒${p.pullMin}~${p.pullMax}%`, dd <= -p.pullMin && dd >= -p.pullMax, -dd, `${p.pullMin}~${p.pullMax}（正数）`),
        check(`量比3/20<=${p.pullVsh}`, vr <= p.pullVsh, vr, `<= ${p.pullVsh}`),
        check(`振幅<=${p.pullAmp}%`, ctx.amp[i] <= p.pullAmp, ctx.amp[i], `<= ${p.pullAmp}`),
        check('L>LLV(L,60)', ctx.hl[i], ctx.l[i] - ctx.ll60[i], '> 0（相对）'),
      ]
      return { hit: checks.every((c) => c.ok), checks, score: (p.pullVsh - vr) * 10 }
    },
  },
  {
    id: 'b1_vol',
    family: 'B1',
    name: 'B1 异动（成交量倍量）',
    formula: 'J<13 AND DIF>0 AND AVGHIGH>3.5*AVGLOW',
    note: 'J 超卖 + MACD 在零轴上方 + 30 日量能三高均值达三低均值的 3.5 倍',
    describe: (p) => `J<${p.jMax} 且 DIF>0 且 AVGHIGH>${p.volRatio}×AVGLOW`,
    evaluate(ctx, i, p) {
      const ratio = ctx.avgLow[i] > 0 ? ctx.avgHigh[i] / ctx.avgLow[i] : 0
      const checks = [
        check(`J<${p.jMax}`, ctx.j[i] < p.jMax, ctx.j[i], `< ${p.jMax}`),
        check('DIF>0', ctx.dif[i] > 0, ctx.dif[i], '> 0'),
        check(`AVGHIGH/AVGLOW>${p.volRatio}`, ratio > p.volRatio, ratio, `> ${p.volRatio}`),
      ]
      return { hit: checks.every((c) => c.ok), checks, score: (p.jMax - ctx.j[i]) + Math.log10(Math.max(ratio, 1)) * 8 }
    },
  },
  {
    id: 'b1_shrink',
    family: 'B1',
    name: 'B1 缩量版',
    formula: 'J<13 AND ZXDQ(10)>ZXDKX AND 振幅<=4 AND -2<=涨跌幅<=1.8',
    note: 'B1 核心版 + 当日小实体、微跌微涨（缩量企稳）；严格子集，命中必然同时命中 b1',
    describe: (p) =>
      `J<=${p.jMax} 且 ZXDQ(10)>ZXDKX 且 振幅<=${p.shrinkMaxAmp} 且 ${p.shrinkMinPct}<=涨跌幅<=${p.shrinkMaxPct}`,
    evaluate(ctx, i, p) {
      const checks = [
        check(`J<${p.jMax}`, ctx.j[i] < p.jMax, ctx.j[i], `< ${p.jMax}`),
        check('ZXDQ(10)>ZXDKX', ctx.z10[i] > ctx.kx[i], ctx.z10[i] - ctx.kx[i], '> 0（相对）'),
        check(`振幅<=${p.shrinkMaxAmp}`, ctx.amp[i] <= p.shrinkMaxAmp, ctx.amp[i], `<= ${p.shrinkMaxAmp}`),
        check(
          `涨跌幅∈[${p.shrinkMinPct},${p.shrinkMaxPct}]`,
          ctx.pct[i] >= p.shrinkMinPct && ctx.pct[i] <= p.shrinkMaxPct,
          ctx.pct[i],
          `[${p.shrinkMinPct}, ${p.shrinkMaxPct}]`,
        ),
      ]
      return { hit: checks.every((c) => c.ok), checks, score: p.jMax - ctx.j[i] - ctx.amp[i] * 0.5 }
    },
  },
  {
    id: 'b2',
    family: 'B2',
    name: 'B2 强势反包',
    formula: 'REF(J,1)<0 AND 涨跌幅>3.95 AND VOL>REF(VOL,1) AND J<55',
    note: '昨日 J 跌破 0，今日放量大涨 3.95% 以上，J 仍在 55 以下',
    describe: (p) => `REF(J,1)<0 且 涨跌幅>${p.b2MinPct} 且 量增 且 J<${p.b2JMax}`,
    evaluate(ctx, i, p) {
      if (i < 1) return { hit: false, checks: [], score: 0 }
      const jPrev = ctx.j[i - 1]
      const vPrev = ctx.v[i - 1]
      const checks = [
        check('REF(J,1)<0', jPrev < 0, jPrev, '< 0'),
        check(`涨跌幅>${p.b2MinPct}`, ctx.pct[i] > p.b2MinPct, ctx.pct[i], `> ${p.b2MinPct}`),
        check('VOL>REF(VOL,1)', ctx.v[i] > vPrev, vPrev > 0 ? ctx.v[i] / vPrev : 0, '> 1（量比）'),
        check(`J<${p.b2JMax}`, ctx.j[i] < p.b2JMax, ctx.j[i], `< ${p.b2JMax}`),
      ]
      return { hit: checks.every((c) => c.ok), checks, score: ctx.pct[i] }
    },
  },
  {
    id: 'brick',
    family: '砖型图',
    name: '砖型图 红柱选股',
    formula: '昨绿柱 AND 今红柱 AND 红柱>=绿柱*2/3 AND C>ZXDKX',
    note: '砖型图由绿转红，红柱高度不低于绿柱的 2/3，且价在趋势线之上',
    describe: (p) => `BRICK 由降转升 且 红柱>=绿柱×${r2(p.brickRatio)} 且 收盘>ZXDKX`,
    evaluate(ctx, i, p) {
      if (i < 2) return { hit: false, checks: [], score: 0 }
      const b0 = ctx.brick[i]
      const b1 = ctx.brick[i - 1]
      const b2 = ctx.brick[i - 2]
      const redHeight = b0 - b1
      const greenHeight = b2 - b1
      const okRed = b0 > b1
      const okGreen = b1 < b2
      // 绿柱高度必须为正才谈得上“红柱 vs 绿柱”的比例；否则判为不可比（NaN 会让 >= 自动为 false）
      const ratio = greenHeight > 0 ? redHeight / greenHeight : Number.NaN
      const checks = [
        check('今天红柱', okRed, redHeight, '> 0'),
        check('昨天绿柱', okGreen, -greenHeight, '< 0（绿柱高度）'),
        check(`红柱>=绿柱×${r2(p.brickRatio)}`, ratio >= p.brickRatio, ratio, `>= ${r2(p.brickRatio)}`),
        check('收盘>ZXDKX', ctx.c[i] > ctx.kx[i], ctx.c[i] - ctx.kx[i], '> 0（相对）'),
      ]
      return { hit: checks.every((c) => c.ok), checks, score: Number.isFinite(ratio) ? Math.min(ratio, 40) : 0 }
    },
  },
]

export const STRATEGY_IDS = STRATEGIES.map((s) => s.id)
const BY_ID = new Map(STRATEGIES.map((s) => [s.id, s]))

export function getStrategy(id) {
  return BY_ID.get(String(id))
}

/** 合并默认参数，非法值回落默认。 */
export function mergeParams(raw) {
  const out = { ...DEFAULT_PARAMS }
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(DEFAULT_PARAMS)) {
      const v = Number(raw[key])
      if (Number.isFinite(v)) out[key] = v
    }
  }
  return out
}

/** 单只股票在某根 K 线上的完整策略判定。 */
export function evaluateStock(ctx, index, ids, params) {
  const i = index >= 0 ? index : ctx.n - 1
  const hits = []
  const score = { b1: 0, b2: 0, brick: 0 }
  const results = []
  for (const id of ids) {
    const s = BY_ID.get(id)
    if (!s) continue
    const res = s.evaluate(ctx, i, params)
    results.push({ id, family: s.family, hit: res.hit, checks: res.checks, score: r2(res.score) })
    if (res.hit) {
      hits.push(id)
      const fam = s.family
      if (score[fam] === undefined) score[fam] = 0
      score[fam] = Math.max(score[fam], res.score)
    }
  }
  return {
    hits,
    results,
    score: r2(Math.max(score.b1 || 0, score.b2 || 0, score.brick || 0)),
  }
}

/** 供面板与工具展示的指标快照。 */
export function snapshot(ctx, index) {
  const i = index >= 0 ? index : ctx.n - 1
  return {
    j: r2(ctx.j[i]),
    k: r2(ctx.k[i]),
    d: r2(ctx.d[i]),
    zxdq10: r2(ctx.z10[i]),
    zxdq13: r2(ctx.z13[i]),
    zxdkx: r2(ctx.kx[i]),
    dif: r2(ctx.dif[i]),
    avgHigh: Math.round(ctx.avgHigh[i]),
    avgLow: Math.round(ctx.avgLow[i]),
    volRatio: r2(ctx.avgLow[i] > 0 ? ctx.avgHigh[i] / ctx.avgLow[i] : 0),
    brick: r2(ctx.brick[i]),
    brickPrev: i > 0 ? r2(ctx.brick[i - 1]) : null,
    brickPrev2: i > 1 ? r2(ctx.brick[i - 2]) : null,
    pct: r2(ctx.pct[i]),
    amp: r2(ctx.amp[i]),
    retr20: r2(ctx.retr20[i]),
    volr3: r2(ctx.volr3[i]),
    legup: r2(ctx.legup[i]),
    ma20: r2(ctx.ma20[i]),
    ma60: r2(ctx.ma60[i]),
    ll60: r2(ctx.ll60[i]),
  }
}
