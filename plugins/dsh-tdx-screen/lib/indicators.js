/**
 * 通达信公式语义的指标实现。
 *
 * 约定与通达信一致：
 *   SMA(X,N,M)  Y = (M*X + (N-M)*Y') / N，首根以 X 播种
 *   EMA(X,N)    alpha = 2/(N+1)，首根以 X 播种
 *   MA(X,N)     窗口不足 N 根时取已有根数的均值（前端点行为与通达信一致）
 *   HHV/LLV     窗口不足时取已有根数的极值
 *   除零        按各公式显式给的兜底值处理（KDJ 的 RSV 给 50）
 */

const NA = Number.NaN

/** 滚动最大值（单调双端队列，O(n)）。 */
export function rollingMax(x, w) {
  const n = x.length
  const out = new Float64Array(n)
  if (!n) return out
  const dq = new Int32Array(n)
  let head = 0
  let tail = 0
  for (let i = 0; i < n; i += 1) {
    const v = x[i]
    while (tail > head && x[dq[tail - 1]] <= v) tail -= 1
    dq[tail++] = i
    if (dq[head] <= i - w) head += 1
    out[i] = x[dq[head]]
  }
  return out
}

/** 滚动最小值。 */
export function rollingMin(x, w) {
  const n = x.length
  const out = new Float64Array(n)
  if (!n) return out
  const dq = new Int32Array(n)
  let head = 0
  let tail = 0
  for (let i = 0; i < n; i += 1) {
    const v = x[i]
    while (tail > head && x[dq[tail - 1]] >= v) tail -= 1
    dq[tail++] = i
    if (dq[head] <= i - w) head += 1
    out[i] = x[dq[head]]
  }
  return out
}

/** 通达信 SMA(X,N,M)。 */
export function smaTdx(x, n, m) {
  const len = x.length
  const out = new Float64Array(len)
  if (!len) return out
  let y = Number.isFinite(x[0]) ? x[0] : 0
  out[0] = y
  for (let i = 1; i < len; i += 1) {
    const v = Number.isFinite(x[i]) ? x[i] : y
    y = (m * v + (n - m) * y) / n
    out[i] = y
  }
  return out
}

/** 通达信 EMA(X,N)。 */
export function emaTdx(x, n) {
  const len = x.length
  const out = new Float64Array(len)
  if (!len) return out
  const a = 2 / (n + 1)
  let y = Number.isFinite(x[0]) ? x[0] : 0
  out[0] = y
  for (let i = 1; i < len; i += 1) {
    const v = Number.isFinite(x[i]) ? x[i] : y
    y = a * v + (1 - a) * y
    out[i] = y
  }
  return out
}

/** 通达信 MA(X,N)：前端用已有根数取均值。 */
export function maTdx(x, w) {
  const len = x.length
  const out = new Float64Array(len)
  let sum = 0
  for (let i = 0; i < len; i += 1) {
    sum += x[i]
    if (i >= w) sum -= x[i - w]
    out[i] = sum / Math.min(i + 1, w)
  }
  return out
}

/** KDJ(N,M1,M2)，RSV 除零兜底 50。 */
export function kdj(high, low, close, n = 9, m1 = 3, m2 = 3) {
  const len = close.length
  const hh = rollingMax(high, n)
  const ll = rollingMin(low, n)
  const rsv = new Float64Array(len)
  for (let i = 0; i < len; i += 1) {
    const rng = hh[i] - ll[i]
    rsv[i] = rng === 0 ? 50 : ((close[i] - ll[i]) / rng) * 100
  }
  const k = smaTdx(rsv, m1, 1)
  const d = smaTdx(k, m2, 1)
  const j = new Float64Array(len)
  for (let i = 0; i < len; i += 1) j[i] = 3 * k[i] - 2 * d[i]
  return { k, d, j, rsv }
}

/** ZXDQ = EMA(EMA(C,N),N)。 */
export function zxdq(close, n) {
  return emaTdx(emaTdx(close, n), n)
}

/** ZXDKX = (MA14 + MA28 + MA57 + MA114) / 4。 */
export function zxdkx(close) {
  const m14 = maTdx(close, 14)
  const m28 = maTdx(close, 28)
  const m57 = maTdx(close, 57)
  const m114 = maTdx(close, 114)
  const len = close.length
  const out = new Float64Array(len)
  for (let i = 0; i < len; i += 1) out[i] = (m14[i] + m28[i] + m57[i] + m114[i]) / 4
  return out
}

/** DIF = EMA(C,12) - EMA(C,26)。 */
export function dif(close, fast = 12, slow = 26) {
  const a = emaTdx(close, fast)
  const b = emaTdx(close, slow)
  const out = new Float64Array(close.length)
  for (let i = 0; i < out.length; i += 1) out[i] = a[i] - b[i]
  return out
}

/**
 * 成交量三高/三低均值（B1 异动版）。
 *   AVGHIGH = (HHV(VOL,N) + HHV(IF(VOL<VH1,VOL,0),N) + HHV(IF(VOL<VH2,VOL,0),N)) / 3
 *   AVGLOW  = (LLV(VOL,N) + LLV(IF(VOL>VL1,VOL,1e7),N) + LLV(IF(VOL>VL2,VOL,1e7),N)) / 3
 */
export function volTriple(volume, n = 30) {
  const len = volume.length
  const vh1 = rollingMax(volume, n)
  const x2 = new Float64Array(len)
  for (let i = 0; i < len; i += 1) x2[i] = volume[i] < vh1[i] ? volume[i] : 0
  const vh2 = rollingMax(x2, n)
  const x3 = new Float64Array(len)
  for (let i = 0; i < len; i += 1) x3[i] = volume[i] < vh2[i] ? volume[i] : 0
  const vh3 = rollingMax(x3, n)
  const high = new Float64Array(len)
  for (let i = 0; i < len; i += 1) high[i] = (vh1[i] + vh2[i] + vh3[i]) / 3

  const vl1 = rollingMin(volume, n)
  const y2 = new Float64Array(len)
  for (let i = 0; i < len; i += 1) y2[i] = volume[i] > vl1[i] ? volume[i] : 9_999_999
  const vl2 = rollingMin(y2, n)
  const y3 = new Float64Array(len)
  for (let i = 0; i < len; i += 1) y3[i] = volume[i] > vl2[i] ? volume[i] : 9_999_999
  const vl3 = rollingMin(y3, n)
  const low = new Float64Array(len)
  for (let i = 0; i < len; i += 1) low[i] = (vl1[i] + vl2[i] + vl3[i]) / 3

  return { high, low }
}

/**
 * 砖型图 BRICK。
 *   VAR1A=(HHV(H,4)-C)/(HHV(H,4)-LLV(L,4))*100-90
 *   VAR2A=SMA(VAR1A,4,1)+100
 *   VAR3A=(C-LLV(L,4))/(HHV(H,4)-LLV(L,4))*100
 *   VAR4A=SMA(VAR3A,6,1); VAR5A=SMA(VAR4A,6,1)+100
 *   VAR6A=VAR5A-VAR2A; BRICK=IF(VAR6A>4, VAR6A-4, 0)
 */
export function brick(high, low, close) {
  const len = close.length
  const hh = rollingMax(high, 4)
  const ll = rollingMin(low, 4)
  const v1 = new Float64Array(len)
  const v3 = new Float64Array(len)
  for (let i = 0; i < len; i += 1) {
    const rng = hh[i] - ll[i]
    // 四根同价（连续一字板）时公式为 0/0，按 TDX 的空值处理：上轨 0，下轨 50
    v1[i] = rng === 0 ? 0 : ((hh[i] - close[i]) / rng) * 100 - 90
    v3[i] = rng === 0 ? 50 : ((close[i] - ll[i]) / rng) * 100
  }
  const v2 = smaTdx(v1, 4, 1)
  const v4 = smaTdx(v3, 6, 1)
  const v5 = smaTdx(v4, 6, 1)
  const out = new Float64Array(len)
  for (let i = 0; i < len; i += 1) {
    const v6 = v5[i] - v2[i]
    out[i] = v6 > 4 ? v6 - 4 : 0
  }
  return out
}

/** 涨跌幅（%，相对前一根收盘）。 */
export function pctSeries(close) {
  const len = close.length
  const out = new Float64Array(len)
  out[0] = NA
  for (let i = 1; i < len; i += 1) {
    const prev = close[i - 1]
    out[i] = prev > 0 ? (close[i] / prev - 1) * 100 : NA
  }
  return out
}

/** 振幅（%）= (H-L)/REF(C,1)*100。 */
export function ampSeries(high, low, close) {
  const len = close.length
  const out = new Float64Array(len)
  out[0] = NA
  for (let i = 1; i < len; i += 1) {
    const prev = close[i - 1]
    out[i] = prev > 0 ? ((high[i] - low[i]) / prev) * 100 : NA
  }
  return out
}
