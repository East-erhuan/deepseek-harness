// 把面板渲染成静态 HTML，供无头浏览器截图（开发期核对观感用）
import fs from 'node:fs'
import path from 'node:path'

const SRC = fs.readFileSync(path.join(process.cwd(), 'lib', 'client.js'), 'utf8')
const BASE = process.env.OWSO_BASE || 'http://127.0.0.1:50753'

let loaded = null
globalThis.window = { __ModuleLoader__: { load: (s) => { loaded = s } }, open: () => {} }

const states = []
let idx = 0
let effects = []
let dirty = false
const React = {
  // 和真 React 一样：单个子节点不包装成数组，这样才抓得到 ...children 之类的坑
  createElement: (type, props, ...kids) => ({
    type,
    props: {
      ...(props || {}),
      children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids,
    },
  }),
  useState: (init) => {
    const i = idx++
    if (!(i in states)) states[i] = init
    return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; dirty = true }]
  },
  useRef: (v) => { const i = idx++; if (!(i in states)) states[i] = { current: v }; return states[i] },
  useEffect: (fn) => effects.push(fn),
  useCallback: (fn) => fn,
}

const realFetch = globalThis.fetch
const SUMMARY_FILE = process.env.OWSO_SUMMARY_FILE
const SUMMARY_BODY = SUMMARY_FILE ? fs.readFileSync(SUMMARY_FILE, 'utf8') : null
globalThis.fetch = (u, o) => (SUMMARY_BODY
  ? Promise.resolve(new Response(SUMMARY_BODY, { status: 200, headers: { 'content-type': 'application/json' } }))
  : realFetch(new URL(u, BASE), o))
globalThis.setInterval = () => 0
globalThis.clearInterval = () => {}

const req = (n) => { if (n === 'react') return React; throw new Error('require ' + n) }
new Function('window', 'require', SRC)(globalThis.window, req)
const mod = loaded.factory(req)
const reg = {}
mod.apply({
  slots: { inject: (k, cb) => cb(), register: (spec, Comp) => { reg[spec.name + (spec.key || spec.id || '')] = Comp } },
  inject: (n, cb) => cb({ locale: { getSnapshot: () => ({ active: 'zh' }) }, on: () => {} }),
})
const Panel = reg['mainowso']

const VOID = new Set(['path', 'line', 'circle', 'rect', 'img', 'br', 'input', 'stop', 'polyline', 'polygon', 'ellipse', 'use'])
const RAW = new Set(['viewBox', 'preserveAspectRatio', 'dangerouslySetInnerHTML'])
const NOUNIT = new Set(['opacity', 'zIndex', 'flex', 'flexGrow', 'flexShrink', 'fontWeight', 'lineHeight', 'order'])
const css = (s) => Object.entries(s).filter(([, v]) => v != null && v !== '')
  .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}:${typeof v === 'number' && !NOUNIT.has(k) ? v + 'px' : v}`).join(';')
const attrs = (p) => Object.entries(p).filter(([k, v]) => k !== 'children' && k !== 'key' && k !== 'dangerouslySetInnerHTML' && v != null && v !== false)
  .map(([k, v]) => k === 'style' ? ` style="${css(v)}"` : k === 'className' ? ` class="${v}"` : v === true ? ` ${k}` : ` ${RAW.has(k) ? k : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('')
function html(n) {
  if (n == null || n === false || n === true) return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(html).join('')
  if (typeof n.type === 'function') return html(n.type(n.props || {}))
  const kids = n.props?.dangerouslySetInnerHTML ? n.props.dangerouslySetInnerHTML.__html : html(n.props?.children)
  return VOID.has(n.type) ? `<${n.type}${attrs(n.props || {})}/>` : `<${n.type}${attrs(n.props || {})}>${kids}</${n.type}>`
}
function paint() { idx = 0; effects = []; const out = html(React.createElement(Panel, {})); const f = effects.slice(); effects = []; f.forEach((x) => x()); return out }

let body = paint()
for (let i = 0; i < 6; i += 1) {
  dirty = false
  await new Promise((r) => setTimeout(r, 400))
  const changed = dirty
  body = paint()
  if (!changed) break
}
const page = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>html,body{margin:0;background:#0a0c11;height:100%}#host{width:100%;height:100%}</style></head><body><div id="host">${body}</div></body></html>`
fs.writeFileSync(path.join(process.cwd(), '_preview.html'), page, 'utf8')
console.log('ok', page.length)
