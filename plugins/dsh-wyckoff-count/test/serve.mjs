// 不装进 DSH 也能验：把 apply() 的 ctx 换成最小桩，拿到真实 handler 起一个 http server，
// 然后按浏览器的方式去请求页面、静态资源与 JSON 接口。
// 用法：node test/serve.mjs
import http from 'node:http'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { apply } from '../lib/index.js'

let route = null
const tools = []
const ctx = {
  tools: { register: (tool) => tools.push(tool) },
  webServer: {
    register(r) {
      route = r
      return () => {}
    },
  },
  effect(fn) {
    fn()
  },
}

apply(ctx)

if (!route) throw new Error('没有注册 webServer 路由')
if (route.path !== '/wyckoff-count') throw new Error(`路由前缀不对：${route.path}`)
console.log(`route ${route.kind} ${route.path} · ${tools.length} 个工具: ${tools.map((t) => t.name).join(', ')}`)

const server = http.createServer((req, res) => route.handler(req, res))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
console.log(`server ${origin}`)

let failed = 0
const check = (ok, label, extra = '') => {
  console.log(`${ok ? '✓' : '✗'} ${label}${extra ? ` — ${extra}` : ''}`)
  if (!ok) failed += 1
}

const health = await fetch(`${origin}/wyckoff-count/api/health`).then((r) => r.json())
check(health.ok === true, 'health', JSON.stringify(health))

const page = await fetch(`${origin}/wyckoff-count/`)
const html = await page.text()
check(page.status === 200 && /<title>/.test(html), 'index.html', `${page.status} ${html.length}B`)
check(/app\.js/.test(html) && /style\.css/.test(html), 'index.html 引用资源')

for (const asset of ['app.js', 'style.css']) {
  const r = await fetch(`${origin}/wyckoff-count/${asset}`)
  const body = await r.text()
  check(r.status === 200 && body.length > 200, asset, `${r.status} ${body.length}B ${r.headers.get('content-type')}`)
}

const t0 = Date.now()
const res = await fetch(`${origin}/wyckoff-count/api/pnf?code=600519&days=540&reversal=3`)
const data = await res.json()
const ms = Date.now() - t0
check(res.status === 200 && data.ok === true, 'api/pnf 200', `${res.status} ${ms}ms ${data.code} ${data.name}`)
check(Array.isArray(data.analysis?.columns) && data.analysis.columns.length > 20, 'columns 有内容', `${data.analysis?.columns?.length} 列`)
check(typeof data.analysis?.horizontal?.width === 'number', 'horizontal 计数存在', `宽 ${data.analysis?.horizontal?.width} 列 → ${data.analysis?.horizontal?.target}`)
check(data.analysis?.plan === null || typeof data.analysis.plan.entry === 'number', 'plan 结构合法')
check(!data.weekly || typeof data.weekly.box === 'number', 'weekly 周线汇总', data.weekly ? `box ${data.weekly.box} / ${data.weekly.columns} 列 / 目标 ${data.weekly.target}` : '样本不足')
check(typeof data.resonance?.code === 'string' && data.resonance.code !== 'unknown', 'resonance 双周期共振', data.resonance ? `${data.resonance.code} ${data.resonance.score > 0 ? '+' : ''}${data.resonance.score}` : '缺失')
check(typeof data.analysis?.volume?.latestRatio === 'number', 'volume 量价分析', data.analysis?.volume ? `${data.analysis.volume.latestRatio}× ${data.analysis.volume.verdict.label}` : '缺失')
check(Array.isArray(data.analysis?.columns) && data.analysis.columns.every((c) => Number.isFinite(c.vol) && c.days > 0), '每列带成交量与天数')

const bad = await fetch(`${origin}/wyckoff-count/api/pnf?code=zzz`)
const badJson = await bad.json()
check(bad.status === 400 && badJson.ok === false, '错误代码返回 400', badJson.error)

const traversal = await fetch(`${origin}/wyckoff-count/..%2fpackage.json`)
const travBody = await traversal.text()
check(traversal.status === 404, '路径穿越被挡住', `${traversal.status} ${travBody.slice(0, 20)}`)

// 工具面：execute 真跑一次，看返回结构能不能渲染
const analyzeTool = tools.find((t) => t.name === 'wyckoff_pnf_analyze')
const value = await analyzeTool.execute({ code: '600519', days: 360 })
const rendered = analyzeTool.output.render({}, value)
check(value.horizontal && value.confidence?.score >= 0, '工具返回结构', `conf ${value.confidence.score}${value.confidence.grade}`)
check(rendered[0].text.includes('水平计数') && !rendered[0].text.includes('undefined'), '工具渲染无 undefined')
check(/周期共振/.test(rendered[0].text) && /量价/.test(rendered[0].text), '工具渲染含共振与量价段落')
check(value.resonance && value.weekly !== undefined, '工具返回共振/周线字段', value.resonance?.label)
console.log('\n--- 工具渲染预览 ---\n' + rendered[0].text.split('\n').slice(0, 12).join('\n'))

// 保存到本地：POST /api/save 真写盘，再检查 SVG 是不是完整文档
const tmpDir = path.join(os.tmpdir(), `wyckoff-save-${process.pid}`)
const saved = await fetch(`${origin}/wyckoff-count/api/save`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ code: '600519', days: 360, dir: tmpDir, reversal: 3 }),
}).then((r) => r.json())
check(saved.ok === true && path.resolve(saved.dir) === path.resolve(tmpDir), 'api/save 写入指定目录', saved.dir || saved.error)
const svgFile = (saved.files || []).find((f) => f.kind === 'svg')
const jsonFile = (saved.files || []).find((f) => f.kind === 'json')
check(Boolean(svgFile) && fs.existsSync(svgFile.path), 'svg 落盘', svgFile?.path)
check(Boolean(jsonFile) && fs.existsSync(jsonFile.path), 'json 落盘', jsonFile?.path)
const svgText = svgFile ? fs.readFileSync(svgFile.path, 'utf8') : ''
check(svgText.startsWith('<?xml') && svgText.trimEnd().endsWith('</svg>'), 'svg 是完整文档', `${svgText.length}B`)
check(!/undefined|NaN/.test(svgText) && svgText.includes('计数目标'), 'svg 内容无 undefined / 含关键价位')
const savedJson = jsonFile ? JSON.parse(fs.readFileSync(jsonFile.path, 'utf8')) : {}
check(savedJson.summary?.code === '600519.SH' && typeof savedJson.box === 'number', 'json 摘要可用', `${savedJson.summary?.code} box ${savedJson.box}`)
if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true })

const saveBad = await fetch(`${origin}/wyckoff-count/api/save?code=zzz&dir=${encodeURIComponent(tmpDir)}`).then((r) => r.json())
check(saveBad.ok === false && /无法识别/.test(saveBad.error || ''), 'api/save 错误代码被拒', saveBad.error)

server.close()
if (failed) {
  console.error(`\n${failed} 项失败`)
  process.exitCode = 1
} else {
  console.log('\n全部通过')
}
