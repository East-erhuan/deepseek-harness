// 用真 react-dom/server 渲染面板：能抓到真 React 才会抛的错（对象子节点、样式冲突、hook 规则等）
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const BASE = process.env.OWSO_BASE || 'http://127.0.0.1:50753'
const require_ = createRequire(path.join(process.env.DSH_HOME || 'C:/Users/24128/.dsh', 'profiles/desktop/package.json'))
const R = require_('react')
const { renderToStaticMarkup } = require_('react-dom/server')

const SRC = fs.readFileSync(path.join(process.cwd(), 'lib', 'client.js'), 'utf8')
// 离线调试：OWSO_SUMMARY_FILE 指向 /owso/api/summary 的落盘 JSON，不依赖活着的 DSH
const summary = process.env.OWSO_SUMMARY_FILE
  ? JSON.parse(fs.readFileSync(process.env.OWSO_SUMMARY_FILE, 'utf8'))
  : await (await fetch(`${BASE}/owso/api/summary`)).json()

let loaded = null
globalThis.window = { __ModuleLoader__: { load: (s) => { loaded = s } }, open: () => {} }

let idx = 0
const React = {
  createElement: R.createElement,
  Component: R.Component,
  useState: (init) => {
    const i = idx++
    if (i === 0) return [{ phase: 'ready', data: summary, error: null }, () => {}]
    if (i === 1 || i === 2) return [typeof init === 'function' ? init() : init, () => {}]
    return [typeof init === 'function' ? init() : init, () => {}]
  },
  useRef: (v) => { idx += 1; return { current: v } },
  useEffect: () => { idx += 0 },
  useCallback: (fn) => fn,
}

const req = (n) => { if (n === 'react') return React; throw new Error('require ' + n) }
new Function('window', 'require', SRC)(globalThis.window, req)
const mod = loaded.factory(req)
const reg = {}
mod.apply({
  slots: { inject: (k, cb) => cb(), register: (spec, Comp) => { reg[spec.name + (spec.key || spec.id || '')] = Comp } },
  inject: (n, cb) => cb({ locale: { getSnapshot: () => ({ active: 'zh' }) }, on: () => {} }),
})
const Panel = reg['mainowso']

try {
  idx = 0
  const out = renderToStaticMarkup(R.createElement(Panel, {}))
  fs.writeFileSync(path.join(process.cwd(), '_ssr.html'), out, 'utf8')
  console.log('render ok', out.length, 'bytes ->', '_ssr.html')
} catch (error) {
  console.error('RENDER FAILED:', error && error.message)
  console.error((error && error.stack || '').split('\n').slice(0, 14).join('\n'))
  process.exitCode = 1
}

// 错误边界验证：react-dom/server 不捕获错误边界，所以直接单元测 Boundary 的两条分支
try {
  const root = Panel() // h(Boundary, null, h(Panel))，此时不会执行 Panel 内部
  const Boundary = root && root.type
  const hasHook = Boundary && typeof Boundary.getDerivedStateFromError === 'function'
  if (!hasHook) {
    console.error('BOUNDARY MISSING: main slot not wrapped in Boundary')
    process.exitCode = 1
  } else {
    const st = Boundary.getDerivedStateFromError(new Error('boom-测试'))
    const fallbackHtml = renderToStaticMarkup(Boundary.prototype.render.call({ state: st, props: {}, setState() {} }))
    const passthroughHtml = renderToStaticMarkup(
      Boundary.prototype.render.call({ state: { error: null }, props: { children: R.createElement('div', null, 'ok-body') }, setState() {} }),
    )
    const okErr = fallbackHtml.includes('boom-测试') && fallbackHtml.includes('重试')
    const okPass = passthroughHtml.includes('ok-body')
    console.log(okErr && okPass ? 'boundary ok' : 'BOUNDARY BROKEN', `- fallback ${fallbackHtml.length}B, pass ${passthroughHtml.length}B`)
    if (!(okErr && okPass)) process.exitCode = 1
  }
} catch (error) {
  console.error('BOUNDARY CHECK FAILED:', error && error.message)
  process.exitCode = 1
}
