# owso 看板插件（dsh-owso-dashboard）

把 `market-dashboard` 的 owso 市场看板搬进 DSH：侧栏多一个「owso 看板」入口，中间面板按**宏观 → 大盘 → 板块 → 个股**四段排布（宏观：估值与性价比 / 风险水位 / 两融余额 / 国家队 ETF 放量；大盘：状态机仓位、0AMV 活筹、指数与 0AMV 图、市场广度 / 涨跌分布 / 情绪温度 / 风格四象限 / 大小盘；板块：申万强弱、轮动与资金流、题材热榜、每日热点、情绪周期、涨停梯队（按板块 × 连板归类、最强板块置顶）；个股：涨停分布与主力资金），右上角可以一键刷新数据、一键打开完整看板。

面板读数直接读 `market-dashboard\out\snapshot_<日期>.json`，那是 `build.py` 每次重算同时写给完整看板的数据，所以两边永远一致，不需要在插件里重算任何指标。

## 安装

已经用 `plugin_manager` 装进 desktop profile 的话，重启 DSH 或刷新页面就能在侧栏看到「owso 看板」。从零装一次：

```text
plugin_manager action=install_bundle target=E:\Deepseek Harness Doc\05-选股策略\owso-dashboard
```

## 依赖

- 同级目录 `..\market-dashboard\` 这只看板工程（`auto_update.py` / `build.py` / `out\`）。
- 一个装了 tushare 的 Python：默认自动找 `..\..\02-量化环境\.venv\Scripts\python.exe`（计划任务用的那个），找不到才退回 PATH 上的 `python`。Tushare token 在 `C:\Users\24128\.dsh\secrets\tushare.token`，取不到时 `web_fallback.py` 会走新浪 / 东财。
- Node ≥ 22.19（DSH 自带）。

## 自动更新

- 主力：Windows 计划任务 `owso-dashboard-daily`，周一至周五 19:30，带 StartWhenAvailable（休眠也会补跑）。
- 兜底：插件内置定时，周一至周五 19:40（DSH 开着才跑）；计划任务已经跑过时它只空转 1 秒。错开 10 分钟是为了不让两个进程同时写 `out/`。

想反过来说明插件主跑，把 `config.time` 改成 `19:30`、计划任务挪到 19:45；不想让插件自排程，把 `config.schedule` 设成 `false`。

## 相关文件

```
owso-dashboard/
  package.json          # dsh.bundle.patch + dsh.client
  cordis.patch.yml      # 插入 owso-dashboard 这一行
  lib/index.js          # Host：/owso 路由、owso_status / owso_refresh 工具、19:40 定时
  lib/client.js         # Client：sidebar.panellist 图标 + main 面板（React 原生）
  locale/{zh,en}.json   # 插件列表里的标题与描述
  icon.svg
  docs/DETAIL.md        # 面板字段、数据来源、配置项、排错
```

改完 `lib/` 下的文件，`set_plugin` 关一次再开一次（entry id `include:owso-dashboard`）即可热重载；刷新页面看 Client 半边。
