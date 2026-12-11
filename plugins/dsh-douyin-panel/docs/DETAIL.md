# 抖音复盘看板（DSH 插件）

把 `douyin-dashboard` 那套 HTML 看板搬进 DeepSeek Harness 右侧栏，成为常驻面板：开会话就在，不占对话位。

## 它显示什么

- **四个指标**：公开作品数、总赞（含均值）、总收藏、本次增量（赞/评/藏）
- **内容线对比**：投资股市 / 运动健身 / 生活随拍 / 健康 / 人物长文，按均赞排序，条后面挂收藏率
- **近 8 周节奏**：每周发布条数，橙色部分是投资类
- **投资对照表**：来自 `data/notes.json`，每条挂判定（对 / 错 / 逻辑对·时点错 / 部分对 / 待验证）
- **最近发布**：最新 4 条的线别、日期与互动数

## 数据从哪来

`E:\Deepseek Harness Doc\10-内容创作\douyin-dashboard\data\panel.json`，由同目录的 `refresh.ps1` 每次运行结束时写出（与 `index.html` 同一份 payload，不会两处对不上）。

面板每 5 分钟自动重读一次；点「刷新」会直接触发 Host 侧的 `refresh.ps1` 重新抓取，跑完自动重载。

## 路由

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/plugin/douyin-panel/data` | 返回 `data/panel.json` 原文；文件不存在时返回 `{ empty: true }` 而不是 404 |
| POST | `/plugin/douyin-panel/refresh` | 起一个 `powershell -File refresh.ps1`，180 秒超时，返回 `{ ok, code, ms, log }` |

## 前提与边界

- 只能看**公开**作品。隐藏、仅自己可见、审核中的作品，抖音开放平台接口不返回，插件也无能为力。
- 数据是「跑 refresh 那一刻」的快照，不实时。想看最新就点刷新。
- 接口不返回播放量、完播率、涨粉数，所以面板上没有流量侧指标，只有互动侧。
- 抓取需要本机已登录 `douyin-open-cli`（凭据过期后刷新会失败，`auth login` 重新扫码即可）。

## 配置

插件配置项只有一个：

```yaml
dataDir: 'E:\Deepseek Harness Doc\10-内容创作\douyin-dashboard'
```

换机器或搬目录时改 `cordis.patch.yml` 里的这一行。
