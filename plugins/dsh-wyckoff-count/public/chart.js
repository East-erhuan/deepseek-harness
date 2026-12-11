/* 点数图渲染：纯函数，输入 analyze() 的 analysis，输出 SVG 字符串。
   刻意不碰 DOM，方便在 node 里直接跑回归（见 test/chart-check.mjs）。 */
;(function (root) {
  'use strict'

  function niceStep(value) {
    if (!(value > 0)) return 0.01
    const exp = Math.floor(Math.log10(value))
    const base = 10 ** exp
    const f = value / base
    for (const c of [1, 2, 2.5, 5, 10]) if (f <= c + 1e-9) return Number((c * base).toPrecision(6))
    return Number((10 * base).toPrecision(6))
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const num = (v, p = 2) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(p))

  function buildChartSvg(a) {
    const cols = (a && a.columns) || []
    if (!cols.length || !(a.box > 0)) return null

    const n = cols.length
    let lowIdx = Math.min(...cols.map((c) => c.lo))
    let highIdx = Math.max(...cols.map((c) => c.hi))

    // 目标/止损在图幅外时，尽量把纵轴撑开一点点，免得“有目标却看不见”
    if (a.plan) {
      const tBox = Math.ceil(a.plan.target / a.box)
      const sBox = Math.floor(a.plan.stop / a.box) - 1
      const hi2 = Math.max(highIdx, tBox)
      const lo2 = Math.min(lowIdx, sBox)
      if (hi2 - lo2 + 1 <= (highIdx - lowIdx + 1) * 1.5) {
        highIdx = hi2
        lowIdx = lo2
      }
    }

    const rows = highIdx - lowIdx + 1
    const CW = n > 170 ? 7 : n > 120 ? 8 : n > 80 ? 10 : n > 50 ? 12 : 15
    const CH = Math.max(7, Math.min(15, Math.floor(540 / rows)))
    const padL = 6
    const padR = 72
    const padT = 8
    const VOL_H = 46
    const gridBottom = padT + rows * CH
    const volTop = gridBottom + 8
    const w = padL + n * CW + padR
    const h = volTop + VOL_H + 18

    // 每列日均量（一列可能横跨十几天，用总量会让停留久的列虚胖）
    const perDay = cols.map((c) => (c.days > 0 && Number.isFinite(c.vol) ? c.vol / c.days : 0))
    const maxVol = Math.max(1, ...perDay)
    const avgVol = perDay.length ? perDay.reduce((s, v) => s + v, 0) / perDay.length : 0
    const divByIndex = new Map(((a.volume && a.volume.divergences) || []).map((d) => [d.i, d]))


    const xOf = (i) => padL + i * CW
    const yTop = (box) => padT + (highIdx - box) * CH
    const yPrice = (price) => padT + (highIdx + 1) * CH - (price / a.box) * CH

    const parts = []
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="inherit" role="img">`)

    // 价格网格与右侧刻度
    const priceTop = (highIdx + 1) * a.box
    const priceLow = lowIdx * a.box
    const step = niceStep((priceTop - priceLow) / 7)
    const labels = []
    for (let p = Math.ceil(priceLow / step) * step; p <= priceTop + 1e-9; p += step) {
      const y = yPrice(p)
      if (y < padT - 1 || y > padT + rows * CH + 1) continue
      parts.push(`<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + n * CW}" y2="${y.toFixed(1)}" style="stroke:var(--line)" stroke-width="1" stroke-dasharray="2 4" opacity=".55"/>`)
      labels.push({ y, text: Number(p.toFixed(2)).toString() })
    }

    // 基数区间底色
    const hz = a.horizontal
    if (hz && Number.isInteger(hz.startIndex) && Number.isInteger(hz.endIndex)) {
      const y1 = yPrice(hz.resistance)
      const y2 = yPrice(hz.support)
      if (Number.isFinite(y1) && Number.isFinite(y2)) {
        parts.push(`<rect x="${(xOf(hz.startIndex) - 1).toFixed(1)}" y="${y1.toFixed(1)}" width="${((hz.endIndex - hz.startIndex + 1) * CW + 2).toFixed(1)}" height="${Math.max(2, y2 - y1).toFixed(1)}" style="fill:var(--${hz.direction === 'up' ? 'up' : 'down'}-soft)" stroke="none"/>`)
      }
    }

    // 列与格子
    for (let i = 0; i < n; i += 1) {
      const c = cols[i]
      const x = xOf(i)
      const isX = c.dir === 1
      const color = isX ? 'var(--up)' : 'var(--down)'
      const title = `#${i + 1} ${isX ? 'X' : 'O'} 列\n${c.startDate} → ${c.endDate}\n${num(c.low)} ~ ${num(c.high)}\n日均量 ${num(perDay[i], 0)}（${c.days || 0} 天）`
      parts.push(`<g><title>${esc(title)}</title>`)
      for (let box = c.lo; box <= c.hi; box += 1) {
        const y = yTop(box)
        if (isX) {
          parts.push(`<path d="M${(x + 2).toFixed(1)} ${(y + 2).toFixed(1)}L${(x + CW - 2).toFixed(1)} ${(y + CH - 2).toFixed(1)}M${(x + CW - 2).toFixed(1)} ${(y + 2).toFixed(1)}L${(x + 2).toFixed(1)} ${(y + CH - 2).toFixed(1)}" style="stroke:${color};fill:none" stroke-width="1.25" opacity=".92"/>`)
        } else {
          parts.push(`<circle cx="${(x + CW / 2).toFixed(1)}" cy="${(y + CH / 2).toFixed(1)}" r="${(Math.min(CW, CH) / 2 - 1.6).toFixed(1)}" style="stroke:${color};fill:none" stroke-width="1.25" opacity=".92"/>`)
        }
      }
      parts.push('</g>')
    }

    // 成交量带：每列日均量画一根柱子，柱子颜色跟列方向一致；
    // 出现量价背离的列在带子上方点一个记号（红=看跌、绿=看涨）。
    parts.push(`<line x1="${padL}" y1="${volTop - 1}" x2="${(padL + n * CW).toFixed(1)}" y2="${volTop - 1}" style="stroke:var(--line)" stroke-width="1" opacity=".7"/>`)
    for (let i = 0; i < n; i += 1) {
      const bh = Math.max(0.8, (perDay[i] / maxVol) * VOL_H)
      const isX = cols[i].dir === 1
      parts.push(`<rect x="${(xOf(i) + (CW > 8 ? 0.5 : 0)).toFixed(1)}" y="${(volTop + VOL_H - bh).toFixed(1)}" width="${Math.max(1, CW - 1).toFixed(1)}" height="${bh.toFixed(1)}" style="fill:${isX ? 'var(--up)' : 'var(--down)'}" opacity=".45"/>`)
      const div = divByIndex.get(i)
      if (div) {
        parts.push(`<circle class="div-flag" cx="${(xOf(i) + CW / 2).toFixed(1)}" cy="${(volTop - 6).toFixed(1)}" r="2.6" style="fill:${div.bias === 'bullish' ? 'var(--up)' : 'var(--down)'}" opacity=".95"><title>${esc(`${div.date} ${div.label}：${div.note}`)}</title></circle>`)
      }
    }
    if (avgVol > 0) {
      const ya = volTop + VOL_H - (avgVol / maxVol) * VOL_H
      parts.push(`<line x1="${padL}" y1="${ya.toFixed(1)}" x2="${(padL + n * CW).toFixed(1)}" y2="${ya.toFixed(1)}" style="stroke:var(--muted)" stroke-width="1" stroke-dasharray="3 3" opacity=".8"/>`)
      parts.push(`<text x="${(padL + n * CW + 6).toFixed(1)}" y="${(ya + 3).toFixed(1)}" style="fill:var(--muted)" font-size="9">日均量</text>`)
    }

    // 关键价位横线：右侧标签自上而下堆叠避让
    const lines = []
    if (hz) {
      lines.push({ price: hz.resistance, color: 'var(--fg-2)', dash: '4 3', label: `阻力 ${num(hz.resistance)}` })
      lines.push({ price: hz.support, color: 'var(--fg-2)', dash: '4 3', label: `支撑 ${num(hz.support)}` })
    }
    if (a.plan) {
      lines.push({ price: a.plan.target, color: 'var(--warn)', dash: '6 4', label: `计数目标 ${num(a.plan.target)}` })
      lines.push({ price: a.plan.stop, color: 'var(--up)', dash: '2 3', label: `止损 ${num(a.plan.stop)}` })
    }
    if (a.vertical && a.plan && Number.isFinite(a.vertical.target) && Math.abs(a.vertical.target - a.plan.target) / Math.max(1, a.plan.target) > 0.03) {
      lines.push({ price: a.vertical.target, color: 'var(--down)', dash: '1 3', label: `垂直目标 ${num(a.vertical.target)}` })
    }
    lines.push({ price: a.lastClose, color: 'var(--muted)', dash: '3 3', label: `现价 ${num(a.lastClose)}` })

    const viewTop = padT
    const viewBottom = padT + rows * CH

    // 先把同价合并（止损恰好落在阻力上时不该出现两行重叠文字），再自上而下做 13px 避让
    const merged = []
    for (const line of lines) {
      const price = Number(line.price)
      if (!Number.isFinite(price)) continue
      const hit = merged.find((m) => Math.abs(m.price - price) < a.box * 0.4)
      if (hit) {
        if (!hit.label.includes(line.label)) hit.label += ` / ${line.label}`
        continue
      }
      merged.push({ ...line, price, y: yPrice(price) })
    }
    merged.sort((p, q) => p.y - q.y)
    let cursor = -Infinity
    for (const m of merged) {
      m.ty = Math.max(m.y, cursor + 13)
      cursor = m.ty
    }
    const overflow = merged.length ? merged[merged.length - 1].ty - viewBottom : 0
    if (overflow > 0) for (const m of merged) m.ty -= overflow

    for (const m of merged) {
      parts.push(`<line x1="${padL}" y1="${m.y.toFixed(1)}" x2="${padL + n * CW}" y2="${m.y.toFixed(1)}" style="stroke:${m.color}" stroke-width="1.1" stroke-dasharray="${m.dash}" opacity=".85"/>`)
      // 价位在图幅外时只把标签拉回边缘并加箭头，线的真实位置不动（超出的部分由 SVG 裁掉）
      const clipped = m.y < viewTop ? ' ↑' : m.y > viewBottom ? ' ↓' : ''
      const ly = Math.min(viewBottom, Math.max(viewTop + 8, m.ty))
      parts.push(`<text x="${(padL + n * CW + 6).toFixed(1)}" y="${(ly + 3).toFixed(1)}" style="fill:${m.color}" font-size="9.5" text-anchor="start">${esc(m.label + clipped)}</text>`)
    }

    for (const item of labels) {
      parts.push(`<text x="${(padL + n * CW + 6).toFixed(1)}" y="${(item.y + 3).toFixed(1)}" style="fill:var(--muted)" font-size="9" text-anchor="start" opacity=".9">${esc(item.text)}</text>`)
    }

    // 日期轴：最多 9 个刻度
    const stepCols = Math.max(1, Math.ceil(n / 9))
    for (let i = 0; i < n; i += stepCols) {
      parts.push(`<text x="${(xOf(i) + CW / 2).toFixed(1)}" y="${(h - 6).toFixed(1)}" style="fill:var(--muted)" font-size="9" text-anchor="middle">${esc((cols[i].startDate || '').slice(5))}</text>`)
    }

    parts.push('</svg>')

    return {
      svg: parts.join(''),
      width: w,
      height: h,
      columns: n,
      rows,
      boxWidth: CW,
      boxHeight: CH,
      note: `${n} 列 · 格子 ${a.box} 元 · ${a.reversal} 格反转 · 区间高 ${rows} 格 · 量柱=每列日均量`,
    }
  }

  root.WyckoffChart = { buildChartSvg, niceStep }
})(typeof globalThis !== 'undefined' ? globalThis : window)
