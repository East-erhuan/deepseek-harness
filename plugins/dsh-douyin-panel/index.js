/**
 * 抖音复盘看板 — Host 侧
 *
 * 只做两件事：
 *   1. 把看板抓取脚本产出的 data/panel.json 以 HTTP 形式暴露给浏览器端（同源 GET，绕开 Typert RPC）；
 *   2. 提供一个 POST 触发的「立即刷新」，内部调用 refresh.ps1。
 *
 * 所有注册都走 ctx.effect()，卸载插件时路由会被摘掉。
 */
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { join } from 'node:path'

export const name = 'douyin-panel'
export const inject = ['webServer']

const DEFAULT_DATA_DIR = 'E:\\Deepseek Harness Doc\\10-内容创作\\douyin-dashboard'
const PREFIX = '/plugin/douyin-panel'

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', Buffer.byteLength(body))
  res.end(body)
}

export function apply(ctx, config) {
  const dataDir = (config && config.dataDir) || DEFAULT_DATA_DIR
  const panelPath = join(dataDir, 'data', 'panel.json')
  const scriptPath = join(dataDir, 'refresh.ps1')
  let running = null

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${PREFIX}/data`,
        handler: async (_req, res) => {
          try {
            const text = await readFile(panelPath, 'utf8')
            res.statusCode = 200
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.setHeader('cache-control', 'no-store')
            res.end(text)
          } catch (error) {
            sendJson(res, 200, {
              empty: true,
              reason: error && error.code === 'ENOENT' ? 'missing' : 'error',
              message: String((error && error.message) || error),
              dataDir,
            })
          }
        },
      }),
    'douyin-panel: data',
  )

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: `${PREFIX}/refresh`,
        handler: async (req, res) => {
          if (req.method === 'OPTIONS') {
            res.statusCode = 204
            res.end()
            return
          }
          if (running) {
            sendJson(res, 202, { ok: true, running: true, log: '上一次刷新还在跑' })
            return
          }
          const started = Date.now()
          try {
            const result = await new Promise((resolve) => {
              const child = spawn(
                'cmd.exe',
                ['/c', 'powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
                { cwd: dataDir, windowsHide: true },
              )
              let out = ''
              let err = ''
              const timer = setTimeout(() => {
                try {
                  child.kill()
                } catch {
                  /* ignore */
                }
              }, 180_000)
              child.stdout.on('data', (chunk) => {
                out += chunk.toString('utf8')
              })
              child.stderr.on('data', (chunk) => {
                err += chunk.toString('utf8')
              })
              child.on('error', (error) => {
                clearTimeout(timer)
                resolve({ code: -1, out, err: `${err}\n${error.message}` })
              })
              child.on('close', (code) => {
                clearTimeout(timer)
                resolve({ code, out, err })
              })
              running = child
            }).finally(() => {
              running = null
            })
            sendJson(res, 200, {
              ok: result.code === 0,
              code: result.code,
              ms: Date.now() - started,
              log: `${result.out}${result.err}`.trim().slice(0, 4000),
            })
          } catch (error) {
            sendJson(res, 200, { ok: false, code: -1, log: String((error && error.message) || error) })
          }
        },
      }),
    'douyin-panel: refresh',
  )
}
