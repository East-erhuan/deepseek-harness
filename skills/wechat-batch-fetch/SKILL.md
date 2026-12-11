---
name: wechat-batch-fetch
description: "Batch download articles from WeChat Official Accounts for learning. Hybrid: wx-mp-rss-core for login+list, curl for content. Triggers: 扒XX公众号文章, 下载XX号文章"
version: 1.2.0
category: research
---

# WeChat Batch Article Fetch

批量下载微信公众号文章，用于学习写作风格、产业链分析素材积累。

## 触发条件

- "扒一下 XX 公众号的文章"
- "下载 XX 公众号最近的文章"
- "批量学习 XX 的投资分析风格"
- "研究这几个公众号：xxx"

## 工作原理（混合方案）

| 组件 | 用途 | 技术 | 原因 |
|------|------|------|------|
| wx-mp-rss-core | 登录后台 + 获取文章列表 | Playwright Firefox | 走后台 API，无验证码 |
| curl + Android UA | 下载文章正文 | subprocess curl | Playwright headless 在 WSL 访问 mp.weixin.qq.com/s/ 频繁超时 |

不直接用 Playwright 下载正文——WSL 的 headless Firefox 访问公众号文章页面时 `Page.goto` 持续 30s 超时。curl 秒回 200。

## 前置条件

1. **有自己的微信公众号**（用于登录 mp.weixin.qq.com 后台）
2. Playwright Firefox：`~/.hermes-docx-venv/bin/playwright install firefox`
3. 首次使用需微信扫码（二维码 3 分钟有效，终端显示 ASCII 码 + 保存为 `static/wx_qrcode.png`）
4. Token 有效期 3-7 天（保存在 `~/.wx_mp_token.json`），过期需重新扫码

## 执行步骤

### 1. 配置目标公众号

编辑脚本中的 `TARGETS` 列表，名称必须精确匹配：

```python
TARGETS = [
    "中信建投证券研究",
    "华泰证券金融工程",
    "川总写量化",
]
```

### 2. 运行（必须用 background 模式）

```bash
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe "E:/HERMES DOC/03_量化策略/工具/batch_fetch_wx.py"
```

**⚠️ 必须用 `terminal(background=true)` 运行。** Hermes 的 asyncio 事件循环会与 Playwright 的 Sync API 冲突：
- 在 Hermes 的 foreground 终端中：Playwright 报 `Sync API inside the asyncio loop`
- 在 `terminal(background=true)` 中：独立进程，无冲突

### 3. 扫码登录

终端显示 ASCII 二维码。同时保存为 `E:\HERMES DOC\03_量化策略\工具\static\wx_qrcode.png`，可在 Windows 文件管理器中打开扫码。

### 4. 等待完成

每篇文章约 3-5 秒（curl + 解析 + 写入 + 间隔）。10 篇文章约 1 分钟。6 个公众号约 5 分钟。

## 输出（双份保存）

```
Obsidian vault:     raw/wx_articles/{公众号名}/{YYYYMMDD}_{标题}.txt
HERMES DOC:         E:\HERMES DOC\05_公众号素材\{公众号名}\{YYYYMMDD}_{标题}.txt
```

每篇含 YAML frontmatter：
```yaml
---
source: 中信建投证券研究
title: 人形机器人产业投资机遇
date: 20260704
url: https://mp.weixin.qq.com/s/xxxxx
---
```

## 策略挖掘（素材→优化路线图）

素材收集后的深度分析流程，详见 `references/strategy-mining.md`。

**五步法**：回顾现有策略 → 全库关键词扫描 → 精读Top文章 → 映射到现有框架 → 输出优化路线图。

已验证的最高信号来源：XYQuantResearch(兴业金工)、华泰金工、广发金工、招商金工、川总写量化。

## 已知问题与 Pitfalls

| 问题 | 症状 | 处理 |
|------|------|------|
| **asyncio 冲突** | `Playwright Sync API inside the asyncio loop` | 必须用 `terminal(background=true)` |
| **Playwright 页面超时** | `Page.goto: Timeout 30000ms exceeded` | 已改用 curl 下载正文，不受影响 |
| **EPIPE 崩溃** | `Error: write EPIPE` + Node.js 堆栈 | 终端输出太大（二维码 ASCII + 日志），压制日志级别可缓解 |
| **导航中断** | `Navigation interrupted by another navigation` | Playwright 在列表页自动跳转文章页，wx-mp-rss-core 偶尔触发此问题。重试即可 |
| **正文获取失败** | curl 返回空或过短 | 部分文章有反爬或已删除，自动跳过继续下一篇 |
| **QR 码超时** | 3 分钟内未扫码 | 重新运行即可，二维码每次新鲜生成 |
| **/tmp 清理导致 import 失败** | `ModuleNotFoundError: No module named 'wx_rss'` | wx-mp-rss-core 通过 `git clone /tmp/wx-mp-rss-core + pip install -e .` 安装。系统重启或定时清理 /tmp 后 editable 安装失效。修复：`cd /tmp && git clone https://github.com/ditingdapeng/wx-mp-rss-core.git && cd wx-mp-rss-core && ~/.hermes-docx-venv/bin/pip3 install -e .`（约30秒） |
| **公众号名称变更** | 搜索名匹配到不同账号 | 微信搜索会自动模糊匹配。如"国泰君安金融工程"→"国泰海通证券研究"、"聚宽量化实验室"→"JoinQuant聚宽"。以实际返回的 nickname 为准。TARGETS 用原名，自动适配 |
| **freq control (200013) 长冷却（2026-08-11 实测）** | appmsgpublish/appmsg 接口持续返回 `{"base_resp":{"err_msg":"freq control","ret":200013}}`，等待 5 分钟/次 × 12 次（1小时）仍未恢复 | 接口级/IP级惩罚性限流，触发条件：短时间内密集调用（登录后立刻连续翻页/测试请求）。**验证 token 是否有效用 searchbiz 接口**（searchbiz 正常=token 有效，仅 appmsg 系被限）。**⚠️ VPN 换 IP 无效——限流绑定登录会话（账号级），不是 IP 级**。**对策**：①登录后先等 10-15 分钟再抓，不要立即连续翻页；②翻页间隔拉大到 10s+；③若已触发，等待 2-3 小时以上（微信长冷却），设 cron 定时重试；④`profile_ext` 历史消息页需微信客户端环境、搜狗微信搜索有 antispider，均不可用；⑤限流是临时的，无需重新扫码，token 有效期 3-7 天。**⚠️ appmsg?action=list 接口可用但不适用**：它返回**当前登录账号自己**的素材库（`file_cnt` 显示自己的素材统计），不能抓取目标公众号文章，勿误用 |
| **私募号内容少** | 幻方/九坤/明汯/衍复/启林仅产节日问候+投教+产品周报 | 中国量化私募公众号不发策略干货。降低私募号抓取频率（月更），节省API调用 |
| **宏观信号外推陷阱** | 策略挖掘时将论文中的宏观信号（如期限利差）直接应用到A股策略中失效 | 知止案例：Shibor利差信号在71%时间与动量方向不一致。论文方法论需要验证数据环境适配性（A股≠美股）。在回测中做"信号一致性检查"（如宏观方向vs动量方向）再决定是否采用 |

## 脚本位置

- **主脚本**：`E:\HERMES DOC\03_量化策略\工具\batch_fetch_wx.py`
- **Skill 内置副本**：`skills/wechat-batch-fetch/scripts/batch_fetch.py`

## 参数调整

- `ARTICLES_PER = 10`：每个号扒几篇（微信后台 API 单次上限约 10-20）
- `SLEEP_BETWEEN = 3`：文章间隔（秒），避免触发微信限流

## 已验证可用的公众号

完整清单见 `references/quant-accounts.md`，当前 24 个目标公众号（TARGETS 列表），共验证 36 个公众号（含已排除低产号）。分五大类：

| 分类 | 个数 | 代表号 |
|------|------|--------|
| 券商金工 | 9 | 广发/华泰/中信/国君/招商/中金/国信/XYQuantResearch |
| 量化平台 | 4 | 聚宽/BigQuant/米筐/掘金量化 |
| 量化KOL | 7 | 量化投资与机器学习/因子动物园/川总写量化/量化侠/阿布量化 |
| 私募量化 | 3 | 幻方量化/衍复投资/启林投资 |
| 投资研究 | 2 | 点拾投资/对冲研投 |

**低产号（已验证但内容少，不纳入TARGETS）**：九坤投资（仅节日问候）、明汯投资（投教内容）、交易门（正文提取失败率高）、衍盛量化（0篇）。

## 素材分类与索引

扒取完成后可对文章按主题自动分类，生成索引文件。详见 `references/categorization.md`。

索引文件输出：
```
Obsidian: raw/wx_articles/素材索引.md
HERMES DOC: 05_公众号素材/素材索引.md
```

## 定时自动收集

已配置 cron 任务 `8cdcf44119ed`，每周三 9:00 自动运行批量扒取，保持知识库更新。

`hermes cronjob run 8cdcf44119ed` 可手动触发。

## 与 wechat-article-extraction 的关系

- `wechat-article-extraction`：**单片提取**。适合用户发来一个 mp.weixin.qq.com/s/ URL 时使用
- `wechat-batch-fetch`：**批量下载**。适合"扒 XX 公众号全部文章"的需求
- 两者互补，正文提取的 curl + Android UA 方法共用
