---
name: sherlock
description: 用 Sherlock（sherlock-project 0.16.2）按用户名在 481 个社交/技术站点批量排查该账号是否注册，输出命中列表与 TXT/CSV/Excel 报告。当用户说「查一下这个用户名/网名在哪些平台有账号」「账号溯源」「同名账号排查」「OSINT 用户名检索」「sherlock 查一下」「核实这个 ID 是不是同一个人」时使用。含本机实测的站点命中率、误报判读方法与合规边界。
---

# Sherlock — 用户名跨平台排查

按用户名请求 481 个站点的用户主页 URL，用状态码/关键字判断账号是否存在。属 OSINT 的账号枚举：只碰公开页面，不登录、不爆破、不抓私密内容。

## 一、环境（已装好，直接用）

| 项目 | 路径 / 值 |
|---|---|
| 版本 | sherlock-project **0.16.2** |
| 入口 | `E:\Deepseek Harness Doc\_工具\sherlock\venv\Scripts\sherlock.exe` |
| 解释器 | `E:\Deepseek Harness Doc\_工具\sherlock\venv\Scripts\python.exe`（Python 3.12.13） |
| 内置站点表 | `...\venv\Lib\site-packages\sherlock_project\resources\data.json`（481 站，0.16.2 快照） |
| 包装脚本 | 本 skill 下 `scripts\run.ps1`、`scripts\doctor.ps1`（+`doctor.py`） |
| 输出目录 | `E:\Deepseek Harness Doc\_工具\sherlock\out\` |

独立 venv，与 `02-量化环境\.venv` 无关，升级/删除不影响量化环境：

```powershell
& 'E:\Deepseek Harness Doc\_工具\sherlock\venv\Scripts\python.exe' -m pip install -U sherlock-project -i https://pypi.tuna.tsinghua.edu.cn/simple
```

## 二、网络与两种数据模式

2026-11-05 复测（用户已开 VPN，走了 TUN，系统代理 `127.0.0.1:1088`）：8 个探针站点全部 HTTP 200，`data.sherlockproject.xyz` 与排除表所在的 raw.githubusercontent 也都通。**requests 直连即可，不需要 `--proxy`。**

默认走**在线模式**：拉取上游最新站点表，并额外下载假阳性排除表（44 个站点被整条剔除，实际少 43 个）。抓不到网络时才退回 `-Local`：

| | 在线（默认） | `-Local`（离线备用） |
|---|---|---|
| 站点表 | 上游最新 | 随包 0.16.2 快照（481 站） |
| 假阳性排除 | 有（少 43 站） | **无**，误报更多 |
| 网络依赖 | 需连上两个上游主机 | 无 |
| 何时用 | 默认都该用 | VPN 断了、或要复现历史结果 |

```powershell
# 推荐：走在线数据
& 'C:\Users\24128\.dsh\skills\sherlock\scripts\run.ps1' -Username zhangsan -Csv -Xlsx

# 断网/离线复现
& 'C:\Users\24128\.dsh\skills\sherlock\scripts\run.ps1' -Username zhangsan -Local

# 先体检出口（会顺带告诉你在线模式可不可用、代理配在哪）
& 'C:\Users\24128\.dsh\skills\sherlock\scripts\doctor.ps1'
```

裸 CLI 等价命令：

```powershell
& 'E:\Deepseek Harness Doc\_工具\sherlock\venv\Scripts\sherlock.exe' `
  'zhangsan' --print-all --no-color --txt --timeout 20 `
  --folderoutput 'E:\Deepseek Harness Doc\_工具\sherlock\out'
```

## 三、参数

| 参数 | 作用 |
|---|---|
| `--local` | 用内置站点表；**只在断网时用**，且会丢掉排除表 |
| `--site NAME` | 只查指定站点，可重复；名字必须与 data.json 键**完全一致**，含空格要整体加引号（`--site 'Docker Hub'`）。PS 里多站点写 `-Site GitHub,Reddit`，不能写两次 `-Site` |
| `--timeout N` | 单站超时秒数，默认 60。网络正常时 10–20 足够，全量跑能压到 1 分钟级 |
| `--print-all` / `--print-found` | 打印未命中 / 只打印命中 |
| `--folderoutput DIR` | 输出目录（txt 与 csv 都落这里） |
| `--output FILE` | 单用户 txt 落点（csv 不受它控制） |
| `--txt` `--csv` `--xlsx` | 追加 txt / csv / xlsx 文件 |
| `--proxy URL` | 只在需要额外代理时用，本机当前不需要 |
| `--json FILE` | **输入**自定义站点表（不是输出 JSON） |
| `--nsfw` | 纳入 19 个默认排除的 NSFW 站点 |
| `--ignore-exclusions` | 忽略上游排除规则，误报更多 |
| `-v` `--dump-response` | 排障：详细日志 / 原始 HTTP 响应 |

### 输出文件落在哪（实测容易踩）

| 需求 | 实际行为 |
|---|---|
| txt | **只有加 `--txt` 才生成**；`--output` 指定单用户文件，`--folderoutput` 下生成 `<用户名>.txt` |
| csv | 加 `--csv`；落点是 `--folderoutput\`，没有则当前目录，`--output` 管不到它 |
| xlsx | 加 `--xlsx`；**永远写当前工作目录** `<用户名>.xlsx`，`--output`/`--folderoutput` 都无效 |

跑 xlsx 前先 `Set-Location 'E:\Deepseek Harness Doc\_工具\sherlock\out'`，否则文件散到项目根目录。用 `run.ps1 -Xlsx` 时脚本自己 `Push-Location`，不用操心。

## 四、实测跑分（同一用户名 `blue`，前后两次）

| | 检查站点 | Claimed | Available | Unknown | WAF | Illegal |
|---|---|---|---|---|---|---|
| 断网期 `--local` | 462 | 146 | 156 | **129（28%）** | 29 | 2 |
| VPN 后在线 | 419 | 198 | 184 | **13（3%）** | 22 | 2 |

两次站点集不同（在线模式少 43 个被排除站），数字不能逐项对比，但趋势明确：

- 断网时那 129 个 Unknown 里绝大多数是网络问题，不是「没注册」。**把超时当阴性结论是这类工具最大的误用。**
- 联网后命中也从 146 涨到 198，说明之前的「查不到」里有一批其实是「有账号但连不上」。
- 剩余 35 个非结论站点（13 Unknown + 22 WAF）主要是 Cloudflare 挡回 403，网络再好也解决不了，只能人工开浏览器核。

## 五、结果判读

1. **命中 ≠ 同一个人**。判断依据只是「URL 返回了正常页面」，重名、占位页、全站返回 200 都会变成假阳性；排除表能挡掉一批已知的，但挡不完。
2. **必做控制变量**：先用随机串（如 `zz7kq9x2m4pf`）跑一遍，凡「随机名也报存在」的站点一律判假阳性，不能进结论。实测这批里有 4 个全站假阳性站点：**7Cups、Apple Developer、F3.cool、TikTok**——任何用户名都返回 Claimed。
3. **命中必须逐条复核**：直接对 URL 发请求看最终跳转和页面标题。实测常见崩塌方式——Envato 跳到帮助中心、Chess 返回 404 伪装页、Twitch 返回通用壳页（页面里带 404）、BoardGameGeek 被 Cloudflare 挡 403。
4. **Unknown / WAF ≠ 不存在**，汇报时单列。
5. **带下划线的用户名会丢掉一批站点**。`jian0226_` 实测 33 个 Unknown，其中 21 个是 WordPress / Tumblr / Wix / Substack / Carrd / GitBook 这类子域名站点——带下划线的主机名在 TLS 证书校验阶段直接报错，工具只能记 Unknown。换不带下划线的变体再跑一轮才能覆盖。
6. **交叉核验再下结论**：头像、简介、注册时间、发帖内容、历史用户名复用、与其他平台的链接互指。至少两项吻合再谈「同一人」。
7. **登录墙与反爬**：X、Instagram、Facebook 未登录时返回登录页或 302，判断会失真，必要时 `--dump-response` 看真实状态码。
8. **站点表会过期**。在线模式已经缓解（每次跑都拉最新），但不是万能的；站点改版仍会造成系统性误判。
9. `$schema` 是元数据不是站点，`data.json` 里 482 个键、实际 481 个站点。
10. 用户名里写 `{?}` 会展开成 `_` `-` `.` 三种变体，请求量变三倍。
11. 每次启动会先请求 `api.github.com` 查更新（超时 10s），网络正常时基本无感。
12. **中文平台零覆盖**：481 站里 `.cn` 域名只有 CNET（且不是中国站），知乎/微博/抖音/小红书/B站/贴吧全都不在表内。查中文主体时这工具基本无用，别把「没查到」当「没有」。

## 六、自定义站点表

别直接改 site-packages 里的文件（升级会被覆盖）：

```powershell
# 1. 复制出来改，加自己的站点条目
Copy-Item 'E:\Deepseek Harness Doc\_工具\sherlock\venv\Lib\site-packages\sherlock_project\resources\data.json' `
          'E:\Deepseek Harness Doc\_工具\sherlock\my-data.json'

# 2. 放到当前工作目录，用 --local 强制读取
Copy-Item 'E:\Deepseek Harness Doc\_工具\sherlock\my-data.json' .\data.json
& 'E:\Deepseek Harness Doc\_工具\sherlock\venv\Scripts\sherlock.exe' 'zhangsan' --local
```

单站点最少字段：`url`（`{}` 占位用户名）、`urlMain`、`username_claimed`、`errorType`。`errorType` 取 `status_code` 或 `message`；用 `message` 时必须给 `errorMsg`（命中页面里不该出现的文本，出现即判为不存在）。加国内站点要自己测 `errorType`，多数站点需登录或走 JS，状态码判断不可靠。

## 七、合规红线

- 只查**公开**主页是否存在；不登录、不绕验证码、不抓私密内容、不做撞库。
- 用途限于：本人账号自查（数字足迹盘点）、经授权的主体调查、公开 OSINT 研究。**不做对他人的跟踪、骚扰、人肉。**
- 结果含个人信息，默认不外传、不进公开文档；交付只给结论与必要证据，不整表外发。
- 境内使用按《个人信息保护法》最小必要原则；涉境外主体注意 GDPR 的合法利益评估。

## 八、排障

| 现象 | 处理 |
|---|---|
| `ERROR: Problem while attempting to access data file URL` 后 exit 1 | 在线站点表拉不到，加 `-Local`（会丢排除表） |
| `error: unrecognized arguments` | 站点名含空格没整体加引号 |
| 大面积 `Error Connecting` / `Timeout` | 先跑 `doctor.ps1`；8 个探针都不通就是出口问题，别当成「没注册」 |
| `[!] ... WAF` 一片 | Cloudflare 拦截，换网络/挂浏览器人工看，工具无解 |
| 找不到 xlsx | 它写在当前工作目录，去 `Get-Location` 找 |
| 没有 txt | 忘了 `--txt` |
| 中文/彩色乱码 | 加 `--no-color`；PowerShell 里先 `$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new()` |
