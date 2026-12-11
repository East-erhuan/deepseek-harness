// 把点数图落成本地文件：直接复用 public/chart.js 的纯函数渲染（同一份源码，
// 浏览器和 Node 走同一条路径），再补上 SVG 独立打开时需要的样式、底色和一行页眉。
//
// chart.js 是 IIFE，副作用是把 WyckoffChart 挂到 globalThis，所以这里只要 import 一次。
import '../public/chart.js'

const CHART = globalThis.WyckoffChart

/** SVG 独立打开时缺的几样东西：xmlns、CSS 变量、.div-flag 的样式。 */
const SVG_STYLE = `
  .div-flag{stroke:#fffdf8;stroke-width:.8}
  .div-flag.bullish{fill:#2f7d5d}
  .div-flag.bearish{fill:#b3402f}
  text{font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif}
`

/** 页面上由 body[data-scheme] 提供，脱离页面时得自己写进来。 */
const VARS = {
  light: {
    '--line': '#e2dbcb',
    '--up': '#b3402f',
    '--up-soft': '#f2ddd7',
    '--down': '#2f7d5d',
    '--down-soft': '#dfeee7',
    '--muted': '#8a949b',
    '--warn': '#b07c25',
    '--paper': '#fffdf8',
    '--ink': '#24211c',
    '--ink2': '#4a453c',
  },
  dark: {
    '--line': '#4a463f',
    '--up': '#e0705e',
    '--up-soft': '#3a2622',
    '--down': '#5fae8b',
    '--down-soft': '#1f3830',
    '--muted': '#8d8579',
    '--warn': '#d0a052',
    '--paper': '#1e1c19',
    '--ink': '#efe9dd',
    '--ink2': '#c9c2b6',
  },
}

const HEADER_H = 46

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]))
}

/**
 * @param {object} analysis  analyze()/analyzePair().daily 的结果
 * @param {object} meta      { tsCode, name, adj, scheme, title, subtitle }
 * @returns {{svg:string,width:number,height:number,columns:number}|null}
 */
export function buildChartFile(analysis, meta = {}) {
  if (!CHART) throw new Error('chart.js 没有挂载 WyckoffChart')
  const r = CHART.buildChartSvg(analysis)
  if (!r) return null

  const scheme = meta.scheme === 'dark' ? 'dark' : 'light'
  const vars = VARS[scheme]
  const varCss = `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')}}`

  const W = r.width
  const H = r.height + HEADER_H
  const inner = r.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')

  const title = meta.title || `${meta.tsCode || ''} ${meta.name || ''}`.trim()
  const a = analysis
  const p = a.plan
  const bits = [
    a.range ? `${a.range.startDate} → ${a.range.endDate}` : '',
    a.bars ? `${a.bars} 根日线` : '',
    a.box ? `格子 ${a.box} 元` : '',
    a.reversal ? `${a.reversal} 格反转` : '',
    `${r.columns} 列`,
  ].filter(Boolean)
  const right = [
    a.lastClose != null ? `现价 ${a.lastClose}` : '',
    p?.target != null ? `目标 ${p.target}` : '',
    p?.stop != null ? `止损 ${p.stop}` : '',
    a.phase?.label || '',
  ].filter(Boolean)

  const header =
    `<text x="14" y="${HEADER_H - 20}" font-size="17" font-weight="600" fill="${vars['--ink']}">${esc(title)}</text>` +
    `<text x="14" y="${HEADER_H - 5}" font-size="10.5" fill="${vars['--muted']}">${esc(bits.join(' · '))}${meta.adj === 'none' ? ' · 不复权' : ' · 前复权'}</text>` +
    `<text x="${W - 14}" y="${HEADER_H - 6}" font-size="11" fill="${vars['--ink2']}" text-anchor="end">${esc(right.join(' · '))}</text>`

  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)} 威科夫点数图">` +
    `<title>${esc(meta.documentTitle || title + ' 威科夫点数图')}</title>` +
    `<style>${varCss}${SVG_STYLE}</style>` +
    `<rect x="0" y="0" width="${W}" height="${H}" fill="${vars['--paper']}"/>` +
    header +
    `<g transform="translate(0,${HEADER_H})">${inner}</g>` +
    `</svg>`

  return { svg, width: W, height: H, columns: r.columns, rows: r.rows, note: r.note }
}
