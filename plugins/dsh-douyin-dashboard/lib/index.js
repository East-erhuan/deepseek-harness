/**
 * Douyin dashboard host plugin.
 *
 * Owns three web routes and two model-facing tools around the local
 * douyin-dashboard folder:
 *   GET  /douyin/panel.json   dashboard payload (reads data/panel.json)
 *   GET  /douyin, /douyin/    the full self-contained HTML dashboard
 *   POST /douyin/refresh      runs refresh.ps1 once, then reports the summary
 *
 * The dashboard data stays on disk; nothing is uploaded.
 */
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import path from 'node:path'

/** Folder holding refresh.ps1, index.html and data/. Override with DOUYIN_DASHBOARD_DIR. */
const DASHBOARD_DIR = process.env.DOUYIN_DASHBOARD_DIR
  || 'E:\\Deepseek Harness Doc\\10-内容创作\\douyin-dashboard'
const PANEL_FILE = path.join(DASHBOARD_DIR, 'data', 'panel.json')
const HTML_FILE = path.join(DASHBOARD_DIR, 'index.html')
const REFRESH_SCRIPT = path.join(DASHBOARD_DIR, 'refresh.ps1')
const REFRESH_TIMEOUT_MS = 180_000
const MAX_OUTPUT_CHARS = 4000

/** Strip the UTF-8 BOM Windows PowerShell may prepend, so JSON.parse and browsers agree. */
function stripBom(text) {
  return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text
}

async function readUtf8(file) {
  return stripBom(await readFile(file, 'utf8'))
}

async function readPanel() {
  try {
    return JSON.parse(await readUtf8(PANEL_FILE))
  } catch (error) {
    if (error && error.code === 'ENOENT') return null
    throw error
  }
}

function writeJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function tail(text) {
  const clean = String(text || '').replace(/\u001b\[[0-9;]*m/g, '').trim()
  return clean.length > MAX_OUTPUT_CHARS ? clean.slice(-MAX_OUTPUT_CHARS) : clean
}

/** Reject a browser POST coming from another site; local tools without an Origin still pass. */
function isSameOrigin(req) {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

function summarize(panel) {
  const works = Array.isArray(panel.works) ? panel.works : []
  const totals = works.reduce((acc, work) => {
    acc.digg += Number(work.digg) || 0
    acc.comment += Number(work.comment) || 0
    acc.collect += Number(work.collect) || 0
    acc.share += Number(work.share) || 0
    return acc
  }, { digg: 0, comment: 0, collect: 0, share: 0 })
  const daily = Array.isArray(panel.daily) ? panel.daily : []
  const latest = daily[0] || null
  const fans = Array.isArray(panel.fans) ? panel.fans : []
  const latestFan = fans.length > 0 ? fans[fans.length - 1] : null
  const notes = Array.isArray(panel.notes?.items) ? panel.notes.items : []
  const recent = [...works]
    .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))
    .slice(0, 5)
    .map(work => ({
      date: work.date,
      title: String(work.desc || '').split('\n')[0].slice(0, 60),
      likes: Number(work.digg) || 0,
      comments: Number(work.comment) || 0,
      collects: Number(work.collect) || 0,
      shares: Number(work.share) || 0,
    }))
  return {
    ok: true,
    generated_at: panel.generated_at || null,
    works: works.length,
    likes: totals.digg,
    comments: totals.comment,
    collects: totals.collect,
    shares: totals.share,
    fans: latestFan ? latestFan.count : null,
    fans_at: latestFan ? latestFan.date : null,
    latest_sync: latest ? {
      run_at: latest.run_at,
      count: latest.count,
      new_count: latest.new_count,
      gone_count: latest.gone_count,
      d_likes: latest.d_digg,
      d_comments: latest.d_cm,
      d_collects: latest.d_col,
      d_shares: latest.d_sh,
    } : null,
    recent_works: recent,
    notes: notes.slice(-5).map(note => ({
      date: note.date,
      title: note.title,
      verdict: note.verdict,
      result: note.result,
    })),
  }
}

let inflightRefresh = null

/** Run refresh.ps1 once; concurrent callers share the same run. */
function refreshOnce() {
  if (inflightRefresh) return inflightRefresh
  inflightRefresh = new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    let timer = null
    const finish = (value) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      inflightRefresh = null
      resolve(value)
    }
    let child
    try {
      child = spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', REFRESH_SCRIPT],
        { cwd: DASHBOARD_DIR, windowsHide: true },
      )
    } catch (error) {
      finish({ ok: false, code: null, error: String(error && error.message || error), output: '' })
      return
    }
    child.stdout?.on('data', chunk => { stdout += chunk })
    child.stderr?.on('data', chunk => { stderr += chunk })
    child.on('error', error => {
      finish({ ok: false, code: null, error: String(error && error.message || error), output: tail(stderr) })
    })
    timer = setTimeout(() => {
      try { child.kill() } catch { /* already gone */ }
    }, REFRESH_TIMEOUT_MS)
    child.on('close', code => {
      finish({
        ok: code === 0,
        code,
        output: tail(stdout || stderr),
        error: code === 0 ? undefined : tail(stderr || stdout) || `refresh.ps1 exited with ${code}`,
      })
    })
  })
  return inflightRefresh
}

/** Cordis injects these services before apply runs; tools are injected on demand below. */
export const inject = ['webServer']

export function apply(ctx) {
  const route = (spec) => ctx.effect(() => ctx.webServer.register(spec), `douyin:${spec.path}`)

  route({
    kind: 'exact',
    path: '/douyin/panel.json',
    async handler(_req, res) {
      try {
        const panel = await readPanel()
        if (!panel) {
          writeJson(res, 404, { ok: false, error: 'panel.json 不存在，先运行一次 refresh.ps1' })
          return
        }
        writeJson(res, 200, panel)
      } catch (error) {
        writeJson(res, 500, { ok: false, error: String(error && error.message || error) })
      }
    },
  })

  route({
    kind: 'exact',
    path: '/douyin/refresh',
    async handler(req, res) {
      if (req.method !== 'POST') {
        res.writeHead(405, { allow: 'POST', 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: 'POST only' }))
        return
      }
      if (!isSameOrigin(req)) {
        writeJson(res, 403, { ok: false, error: 'cross-origin refresh refused' })
        return
      }
      const run = await refreshOnce()
      if (!run.ok) {
        writeJson(res, 500, { ok: false, code: run.code, error: run.error, output: run.output })
        return
      }
      try {
        const panel = await readPanel()
        writeJson(res, 200, panel ? summarize(panel) : { ok: true, warning: '刷新完成，但 panel.json 缺失' })
      } catch (error) {
        writeJson(res, 200, { ok: true, warning: String(error && error.message || error) })
      }
    },
  })

  route({
    kind: 'prefix',
    path: '/douyin',
    async handler(req, res) {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname
      if (pathname !== '/douyin' && pathname !== '/douyin/') {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('not found')
        return
      }
      try {
        const html = await readUtf8(HTML_FILE)
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(html),
        })
        res.end(html)
      } catch (error) {
        res.writeHead(error && error.code === 'ENOENT' ? 404 : 500, { 'content-type': 'text/plain; charset=utf-8' })
        res.end(error && error.code === 'ENOENT' ? '看板还没生成，先运行 refresh.ps1' : String(error))
      }
    },
  })

  ctx.inject(['tools'], (toolsCtx) => {
    const output = {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    }

    toolsCtx.effect(() => toolsCtx.tools.register({
      name: 'douyin_status',
      description: 'Read the latest Douyin dashboard summary: totals, latest sync, recent works, follower count and investment notes. Read-only.',
      parameters: {},
      output,
      async execute() {
        const panel = await readPanel()
        if (!panel) return { ok: false, error: 'panel.json 不存在，先运行 douyin_refresh' }
        return summarize(panel)
      },
      presentCall: () => ({ card: 'generic', title: 'Douyin dashboard', kind: 'read' }),
    }), 'douyin:status tool')

    toolsCtx.effect(() => toolsCtx.tools.register({
      name: 'douyin_refresh',
      description: 'Fetch the latest Douyin works and engagement, append a sync record, rebuild the dashboard files, and return the refreshed summary. Takes up to a few minutes.',
      parameters: {},
      output,
      timeoutMs: REFRESH_TIMEOUT_MS,
      async execute() {
        const run = await refreshOnce()
        if (!run.ok) return { ok: false, code: run.code, error: run.error, output: run.output }
        const panel = await readPanel()
        return panel ? summarize(panel) : { ok: true, warning: '刷新完成，但 panel.json 缺失' }
      },
      presentCall: () => ({ card: 'generic', title: 'Refresh Douyin dashboard', kind: 'other' }),
    }), 'douyin:refresh tool')
  })
}
