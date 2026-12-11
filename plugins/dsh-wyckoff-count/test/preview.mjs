// 只为本地看页面：起一个常驻的 http server（同 serve.mjs 的桩），给浏览器截图用。
// 用法：node test/preview.mjs [port]
import http from 'node:http'
import { apply } from '../lib/index.js'

let route = null
apply({
  tools: { register() {} },
  webServer: { register(r) { route = r; return () => {} } },
  effect(fn) { fn() },
})
if (!route) throw new Error('没有注册 webServer 路由')

const port = Number(process.argv[2]) || 5077
const server = http.createServer((req, res) => route.handler(req, res))
server.listen(port, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${port}/wyckoff-count/`)
})
