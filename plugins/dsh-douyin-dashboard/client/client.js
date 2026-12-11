/**
 * Douyin dashboard client plugin: a sidebar entry plus the root-scoped main panel.
 *
 * The panel reads the Host route /douyin/panel.json (same origin) and can trigger
 * /douyin/refresh. It deliberately renders React here instead of framing the
 * standalone HTML page, so theme tokens, locale and panel focus follow the shell.
 */
window.__ModuleLoader__.load({
  id: "dsh-douyin-dashboard",
  factory: (require) => {
    const React = require("react")
    const h = React.createElement
    const NS = "dsh-douyin-dashboard"
    const PANEL_ID = "douyin-dashboard"
    const PANEL_URL = "/douyin/panel.json"
    const REFRESH_URL = "/douyin/refresh"
    const FULL_PAGE_URL = "/douyin/"

    const zh = {
      panel: "抖音复盘",
      subtitle: "作品 · 粉丝 · 互动 · 内容线 · 投资线",
      refresh: "刷新数据",
      refreshing: "刷新中…",
      refreshed: "已刷新",
      openFull: "完整看板",
      fans: "粉丝",
      works: "公开作品",
      likes: "总赞",
      comments: "总评论",
      collects: "总收藏",
      shares: "总转发",
      engagement: "互动强度",
      delta: "本次增量",
      avgLikes: "均 {n}",
      commentRate: "评论率 {p}",
      collectRate: "收藏率 {p}",
      shareRate: "转发率 {p}",
      engagementHint: "(评+藏+转) / 赞",
      last30: "近 30 天 {n} 条",
      syncTitle: "本次同步",
      syncAt: "同步于 {time}",
      newWorks: "新增",
      goneWorks: "消失",
      noChange: "无新增互动",
      dLikes: "赞 +{n}",
      dComments: "评 +{n}",
      dCollects: "藏 +{n}",
      dShares: "转 +{n}",
      fansUnknown: "未接入（见说明）",
      fansHint: "抖音开放接口没有粉丝数。在 data/fans.csv 追加一行“2026-12-11,312”，下次刷新就会画出粉丝曲线。",
      fansAt: "截至 {date}",
      trendTitle: "每次同步的互动增量",
      trendLegend: "赞 · 评 · 藏 · 转",
      trendEmpty: "还没有可画曲线同步记录",
      worksTitle: "作品明细",
      worksHint: "点表头排序，默认最新在前",
      colDate: "发布",
      colTitle: "标题",
      colCat: "分类",
      colLikes: "赞",
      colComments: "评",
      colCollects: "藏",
      colShares: "转",
      colEngagement: "互动",
      notesTitle: "投资线对照",
      notesHint: "观点 → 依据 → 走势 → 判定",
      verdict: "判定",
      result: "之后走势",
      noNotes: "还没有判定记录",
      loading: "正在读取看板…",
      loadFailed: "看板数据读取失败：{msg}",
      retry: "重试",
      noData: "还没有 panel.json。先运行一次 refresh.ps1，或点“刷新数据”。",
      updated: "更新于 {time}",
      footer: "数据源：抖音开放平台 · 每天 22:30 自动同步 · 数据只保存在本机",
      typeImage: "图文",
      typeVideo: "视频",
      catInvest: "投资股市",
      catSport: "运动健身",
      catHealth: "健康",
      catLife: "生活随拍",
      catPerson: "人物长文",
    }

    const en = {
      panel: "Douyin review",
      subtitle: "Works · followers · engagement · content lines · investment notes",
      refresh: "Refresh",
      refreshing: "Refreshing…",
      refreshed: "Refreshed",
      openFull: "Full dashboard",
      fans: "Followers",
      works: "Public works",
      likes: "Likes",
      comments: "Comments",
      collects: "Collects",
      shares: "Shares",
      engagement: "Engagement",
      delta: "This sync",
      avgLikes: "avg {n}",
      commentRate: "comments {p}",
      collectRate: "collects {p}",
      shareRate: "shares {p}",
      engagementHint: "(comments + collects + shares) / likes",
      last30: "{n} in 30 days",
      syncTitle: "Latest sync",
      syncAt: "Synced {time}",
      newWorks: "new",
      goneWorks: "gone",
      noChange: "No engagement change",
      dLikes: "likes +{n}",
      dComments: "comments +{n}",
      dCollects: "collects +{n}",
      dShares: "shares +{n}",
      fansUnknown: "Not connected (see note)",
      fansHint: "The Douyin API exposes no follower count. Append a line like 2026-12-11,312 to data/fans.csv and the next refresh draws the follower curve.",
      fansAt: "as of {date}",
      trendTitle: "Engagement gained per sync",
      trendLegend: "likes · comments · collects · shares",
      trendEmpty: "No sync records to chart yet",
      worksTitle: "Works",
      worksHint: "Click a header to sort; newest first by default",
      colDate: "Published",
      colTitle: "Title",
      colCat: "Line",
      colLikes: "Likes",
      colComments: "Comments",
      colCollects: "Collects",
      colShares: "Shares",
      colEngagement: "Engaged",
      notesTitle: "Investment notes",
      notesHint: "View → basis → outcome → verdict",
      verdict: "Verdict",
      result: "Outcome",
      noNotes: "No verdicts recorded yet",
      loading: "Reading dashboard…",
      loadFailed: "Could not read dashboard data: {msg}",
      retry: "Retry",
      noData: "No panel.json yet. Run refresh.ps1 once, or press Refresh.",
      updated: "Updated {time}",
      footer: "Source: Douyin Open Platform · auto-sync daily at 22:30 · data stays on this machine",
      typeImage: "Image",
      typeVideo: "Video",
      catInvest: "Investing",
      catSport: "Fitness",
      catHealth: "Health",
      catLife: "Daily life",
      catPerson: "Profile",
    }

    const CSS = `
.dyb-root{height:100%;min-height:0;overflow:auto;background:var(--dsw-alias-bg-base,#faf9f6);color:var(--dsw-alias-label-primary,#1d1b18);font:inherit}
.dyb-wrap{max-width:1120px;margin:0 auto;padding:calc(18px + var(--dsh-frame-top-clearance,0px)) 28px 48px}
.dyb-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding-bottom:14px;border-bottom:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12))}
.dyb-title{margin:0;font-size:24px;font-weight:600;letter-spacing:.01em}
.dyb-sub{margin:5px 0 0;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a847a)}
.dyb-actions{display:flex;align-items:center;gap:8px}
.dyb-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));background:transparent;color:var(--dsw-alias-label-primary,#1d1b18);border-radius:8px;padding:6px 12px;font:inherit;font-size:12.5px;cursor:pointer;text-decoration:none}
.dyb-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.dyb-btn:disabled{opacity:.55;cursor:default}
.dyb-btn-primary{background:var(--dsw-alias-button-primary-fill,#1d1b18);border-color:transparent;color:var(--dsw-alias-label-primary-foreground,#fff)}
.dyb-btn-primary:hover{filter:none;background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill,#1d1b18))}
.dyb-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:18px 0 0}
@media (max-width:900px){.dyb-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.dyb-kpi{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:12px;padding:13px 16px;min-width:0}
.dyb-kpi b{display:block;font-size:11px;font-weight:500;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary,#8a847a)}
.dyb-kpi strong{display:block;margin-top:3px;font-size:26px;font-weight:550;line-height:1.15;font-variant-numeric:tabular-nums}
.dyb-kpi small{display:block;margin-top:2px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8a847a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dyb-cols{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:12px;margin-top:12px}
@media (max-width:900px){.dyb-cols{grid-template-columns:minmax(0,1fr)}}
.dyb-card{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:12px;padding:15px 18px;min-width:0}
.dyb-card h2,.dyb-sec h2{margin:0;font-size:14px;font-weight:600}
.dyb-hint{margin:3px 0 0;font-size:11px;color:var(--dsw-alias-label-tertiary,#8a847a)}
.dyb-sec{margin-top:22px}
.dyb-chart{display:block;width:100%;height:auto;margin-top:8px;overflow:visible}
.dyb-legend{display:flex;gap:14px;margin-top:6px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8a847a);flex-wrap:wrap}
.dyb-dot{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:5px;vertical-align:1px}
.dyb-sync-line{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:10px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#5f5a52)}
.dyb-sync-line b{font-weight:600;color:var(--dsw-alias-label-primary,#1d1b18);font-variant-numeric:tabular-nums}
.dyb-fans{margin-top:12px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));font-size:12px;color:var(--dsw-alias-label-tertiary,#8a847a);line-height:1.55}
.dyb-fans strong{display:block;font-size:22px;color:var(--dsw-alias-label-primary,#1d1b18);font-weight:550;margin-top:2px;font-variant-numeric:tabular-nums}
.dyb-table-wrap{overflow:auto;margin-top:10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));border-radius:10px}
.dyb-table{width:100%;border-collapse:collapse;font-size:12.5px}
.dyb-table th{position:sticky;top:0;z-index:1;background:var(--dsw-alias-bg-layer-2,#f6f4ef);color:var(--dsw-alias-label-tertiary,#8a847a);font-weight:500;text-align:left;padding:7px 10px;border-bottom:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));white-space:nowrap}
.dyb-table th.dyb-num{text-align:right}
.dyb-table td{padding:7px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.05));vertical-align:middle}
.dyb-table td.dyb-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.dyb-table tr:last-child td{border-bottom:0}
.dyb-table tbody tr:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.03))}
.dyb-date{white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8a847a);font-variant-numeric:tabular-nums}
.dyb-name{max-width:460px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dyb-pill{display:inline-block;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));font-size:11px;white-space:nowrap}
.dyb-notes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:10px}
@media (max-width:900px){.dyb-notes{grid-template-columns:minmax(0,1fr)}}
.dyb-note{border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));border-radius:10px;padding:11px 13px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dyb-note-top{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.dyb-note-date{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a847a);font-variant-numeric:tabular-nums}
.dyb-note-title{font-size:13px;font-weight:550;margin:4px 0 2px;line-height:1.4}
.dyb-note-result{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a847a);line-height:1.45}
.dyb-v{font-size:11px;font-weight:600;white-space:nowrap}
.dyb-v-good{color:var(--dsw-alias-state-success-primary,#3e7a4e)}
.dyb-v-bad{color:var(--dsw-alias-state-error-primary,#b23a2b)}
.dyb-v-mixed{color:var(--dsw-alias-state-warn-primary,#a9741c)}
.dyb-v-part{color:var(--dsw-alias-label-primary-bluish,#3f5f8a)}
.dyb-v-todo{color:var(--dsw-alias-label-tertiary,#8a847a)}
.dyb-banner{margin-top:14px;border-radius:10px;padding:10px 14px;font-size:12.5px;line-height:1.5}
.dyb-banner-err{border:1px solid var(--dsw-alias-state-error-primary,#b23a2b);color:var(--dsw-alias-state-error-primary,#b23a2b)}
.dyb-banner-ok{border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));color:var(--dsw-alias-label-secondary,#5f5a52)}
.dyb-empty{padding:40px 8px;text-align:center;color:var(--dsw-alias-label-tertiary,#8a847a);font-size:13px}
.dyb-footer{margin-top:30px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));font-size:11px;color:var(--dsw-alias-label-tertiary,#8a847a);line-height:1.6}
`

    const CATS = [
      { key: "catInvest", test: /股|JYGF|jygf|HTFZ|SZSM|RTDL|NVDA|算力|涨停|打板|止损|主力|散户|异动|科技股|达链|量价|大盘|A股|格局|国家队|军工|题材|消费|白酒|楼市|房地产|会议精神/ },
      { key: "catSport", test: /篮球|游泳|健身|训练|哑铃|🏋|🏀|球场|自由泳|手臂|周四/ },
      { key: "catHealth", test: /突聋|吊瓶|地塞米松|耳聋/ },
      { key: "catPerson", test: /帅虎|虎子哥/ },
      { key: "catLife", test: null },
    ]

    function categoryOf(work) {
      const text = String(work.desc || "")
      for (const cat of CATS) if (cat.test && cat.test.test(text)) return cat.key
      return "catLife"
    }

    function verdictClass(verdict) {
      const v = String(verdict || "")
      if (v.includes("逻辑对")) return "dyb-v-mixed"
      if (v.includes("部分对")) return "dyb-v-part"
      if (v.includes("待验证")) return "dyb-v-todo"
      if (v.startsWith("对")) return "dyb-v-good"
      if (v.includes("错")) return "dyb-v-bad"
      return "dyb-v-todo"
    }

    const nf = new Intl.NumberFormat("zh-CN")

    function num(value) {
      return nf.format(Number(value) || 0)
    }

    function pct(part, whole) {
      if (!whole) return "0.0%"
      return `${(100 * part / whole).toFixed(1)}%`
    }

    function formatTemplate(template, params) {
      return Object.keys(params).reduce(
        (text, key) => text.split(`{${key}}`).join(String(params[key])),
        template,
      )
    }

    async function loadPanel() {
      const response = await fetch(PANEL_URL, { cache: "no-store" })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const text = await response.text()
      return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
    }

    function usePanel() {
      const [state, setState] = React.useState({ status: "loading", data: null, error: null })
      const load = React.useCallback(async () => {
        setState(current => ({ status: "loading", data: current.data, error: null }))
        try {
          const data = await loadPanel()
          setState({ status: "ready", data, error: null })
        } catch (error) {
          setState({ status: "error", data: null, error: String(error && error.message || error) })
        }
      }, [])
      React.useEffect(() => { load() }, [load])
      return { state, reload: load }
    }

    function Kpi({ label, value, sub }) {
      return h("div", { className: "dyb-kpi" },
        h("b", null, label),
        h("strong", null, value),
        sub ? h("small", null, sub) : null,
      )
    }

    function TrendChart({ daily, t }) {
      const records = React.useMemo(() => {
        const rows = Array.isArray(daily) ? [...daily].reverse() : []
        const kept = rows.filter(record => {
          const delta = (Number(record.d_digg) || 0) + (Number(record.d_cm) || 0)
            + (Number(record.d_col) || 0) + (Number(record.d_sh) || 0)
          return delta > 0 || (Number(record.new_count) || 0) < 20
        })
        return kept.map(record => ({
          label: String(record.run_at || "").slice(5, 10),
          values: [Number(record.d_digg) || 0, Number(record.d_cm) || 0, Number(record.d_col) || 0, Number(record.d_sh) || 0],
        }))
      }, [daily])
      if (records.length === 0) {
        return h("div", { className: "dyb-empty" }, t("trendEmpty"))
      }
      const width = 760
      const height = 205
      const padLeft = 34
      const padBottom = 26
      const plotHeight = 138
      const colors = ["#a63d2f", "#3f6b46", "#b07a1e", "#5a6472"]
      const maxValue = Math.max(1, ...records.flatMap(record => record.values))
      const group = (width - padLeft - 10) / records.length
      const barWidth = Math.max(3, Math.min(11, group * 0.16))
      const gap = 1
      const top = height - padBottom - plotHeight
      const y = value => top + plotHeight - (value / maxValue) * plotHeight
      const step = Math.max(1, Math.ceil(records.length / 6))
      const grid = [0, 0.5, 1].map(ratio => {
        const value = Math.round(maxValue * ratio)
        const yy = y(value)
        return h("g", { key: `grid-${ratio}` },
          h("line", { x1: padLeft, x2: width - 6, y1: yy, y2: yy, stroke: "rgba(0,0,0,.08)", strokeDasharray: "3 4" }),
          h("text", { x: padLeft - 6, y: yy + 3.5, textAnchor: "end", fontSize: 9, fill: "var(--dsw-alias-label-tertiary,#8a847a)" }, value),
        )
      })
      const bars = records.flatMap((record, index) => record.values.map((value, seriesIndex) => {
        if (!value) return null
        const totalWidth = barWidth * 4 + gap * 3
        const x = padLeft + index * group + (group - totalWidth) / 2 + seriesIndex * (barWidth + gap)
        return h("rect", {
          key: `bar-${index}-${seriesIndex}`,
          x, y: y(value), width: barWidth, height: Math.max(1, y(0) - y(value)),
          fill: colors[seriesIndex], rx: 1.5,
        })
      }))
      const labels = records.map((record, index) => (
        index % step === 0
          ? h("text", {
            key: `label-${index}`,
            x: padLeft + index * group + group / 2,
            y: height - 8,
            textAnchor: "middle",
            fontSize: 9,
            fill: "var(--dsw-alias-label-tertiary,#8a847a)",
          }, record.label)
          : null
      ))
      return h(React.Fragment, null,
        h("svg", { className: "dyb-chart", viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": t("trendTitle") },
          grid, bars, labels,
        ),
        h("div", { className: "dyb-legend" },
          [t("colLikes"), t("colComments"), t("colCollects"), t("colShares")].map((label, index) =>
            h("span", { key: label }, h("i", { className: "dyb-dot", style: { background: colors[index] } }), label),
          ),
        ),
      )
    }

    function SyncCard({ latest, fans, fanDate, fanDelta, t }) {
      if (!latest) return h("div", { className: "dyb-card dyb-empty" }, t("noChange"))
      const delta = (Number(latest.d_digg) || 0) + (Number(latest.d_cm) || 0)
        + (Number(latest.d_col) || 0) + (Number(latest.d_sh) || 0)
      return h("div", { className: "dyb-card" },
        h("h2", null, t("syncTitle")),
        h("p", { className: "dyb-hint" }, formatTemplate(t("syncAt"), { time: latest.run_at || "—" })),
        h("div", { className: "dyb-sync-line" },
          h("span", null, h("b", null, Number(latest.new_count) || 0), " ", t("newWorks")),
          latest.gone_count ? h("span", null, h("b", null, latest.gone_count), " ", t("goneWorks")) : null,
          h("span", null, h("b", null, delta > 0 ? `+${delta}` : "0"), " ", t("delta")),
        ),
        delta > 0
          ? h("div", { className: "dyb-sync-line" },
            h("span", null, formatTemplate(t("dLikes"), { n: Number(latest.d_digg) || 0 })),
            h("span", null, formatTemplate(t("dComments"), { n: Number(latest.d_cm) || 0 })),
            h("span", null, formatTemplate(t("dCollects"), { n: Number(latest.d_col) || 0 })),
            h("span", null, formatTemplate(t("dShares"), { n: Number(latest.d_sh) || 0 })),
          )
          : h("div", { className: "dyb-sync-line" }, t("noChange")),
        h("div", { className: "dyb-fans" },
          h("b", null, t("fans")),
          fans == null ? h("strong", null, "—") : h("strong", null, num(fans)),
          fans == null
            ? h("div", null, t("fansHint"))
            : h("div", null,
              fanDelta != null ? `${fanDelta > 0 ? "+" : ""}${num(fanDelta)} · ` : "",
              formatTemplate(t("fansAt"), { date: fanDate || "—" }),
            ),
        ),
      )
    }

    function sortWorks(works, key, direction) {
      const list = [...works]
      list.sort((left, right) => {
        if (key === "date") return direction * ((Number(left.ts) || 0) - (Number(right.ts) || 0))
        if (key === "title") return direction * String(left.desc || "").localeCompare(String(right.desc || ""), "zh")
        if (key === "engagement") {
          const total = work => (Number(work.digg) || 0) + (Number(work.comment) || 0) + (Number(work.collect) || 0) + (Number(work.share) || 0)
          return direction * (total(left) - total(right))
        }
        return direction * ((Number(left[key]) || 0) - (Number(right[key]) || 0))
      })
      return list
    }

    function WorksTable({ works, t }) {
      const [sort, setSort] = React.useState({ key: "date", direction: -1 })
      const rows = React.useMemo(
        () => sortWorks(works, sort.key, sort.direction).slice(0, 15),
        [works, sort],
      )
      const toggle = key => {
        setSort(current => current.key === key
          ? { key, direction: -current.direction }
          : { key, direction: key === "title" ? 1 : -1 })
      }
      const header = (key, label, numeric) => h("th", {
        key,
        className: numeric ? "dyb-num" : undefined,
        style: { cursor: "pointer" },
        onClick: () => toggle(key),
        title: t("worksHint"),
      }, label, sort.key === key ? (sort.direction < 0 ? " ↓" : " ↑") : "")
      return h("div", null,
        h("h2", null, t("worksTitle")),
        h("p", { className: "dyb-hint" }, t("worksHint")),
        h("div", { className: "dyb-table-wrap" },
          h("table", { className: "dyb-table" },
            h("thead", null, h("tr", null,
              header("date", t("colDate")),
              header("title", t("colTitle")),
              header("cat", t("colCat")),
              header("digg", t("colLikes"), true),
              header("comment", t("colComments"), true),
              header("collect", t("colCollects"), true),
              header("share", t("colShares"), true),
              header("engagement", t("colEngagement"), true),
            )),
            h("tbody", null, rows.map(work => {
              const total = (Number(work.digg) || 0) + (Number(work.comment) || 0)
                + (Number(work.collect) || 0) + (Number(work.share) || 0)
              return h("tr", { key: work.id },
                h("td", { className: "dyb-date" }, work.date || ""),
                h("td", null, h("div", { className: "dyb-name", title: String(work.desc || "") },
                  String(work.desc || "").split("\n")[0] || "—")),
                h("td", null, h("span", { className: "dyb-pill" }, t(categoryOf(work)))),
                h("td", { className: "dyb-num" }, num(work.digg)),
                h("td", { className: "dyb-num" }, num(work.comment)),
                h("td", { className: "dyb-num" }, num(work.collect)),
                h("td", { className: "dyb-num" }, num(work.share)),
                h("td", { className: "dyb-num" }, num(total)),
              )
            })),
          ),
        ),
      )
    }

    function NotesGrid({ notes, t }) {
      if (!notes.length) return h("div", { className: "dyb-card dyb-empty" }, t("noNotes"))
      return h("div", { className: "dyb-notes" }, notes.map((note, index) => h("div", { className: "dyb-note", key: note.id || index },
        h("div", { className: "dyb-note-top" },
          h("span", { className: "dyb-note-date" }, note.date || ""),
          h("span", { className: `dyb-v ${verdictClass(note.verdict)}` }, note.verdict || "—"),
        ),
        h("div", { className: "dyb-note-title" }, note.title || "—"),
        h("div", { className: "dyb-note-result" }, note.result || ""),
      )))
    }

    function DashboardPage({ t }) {
      const { state, reload } = usePanel()
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState("")
      const [refreshError, setRefreshError] = React.useState("")

      const refresh = async () => {
        setBusy(true)
        setNotice("")
        setRefreshError("")
        try {
          const response = await fetch(REFRESH_URL, { method: "POST" })
          const body = await response.json().catch(() => null)
          if (!response.ok || !body || body.ok !== true) {
            throw new Error(body && (body.error || body.output) || `HTTP ${response.status}`)
          }
          setNotice(t("refreshed"))
          await reload()
        } catch (error) {
          setRefreshError(String(error && error.message || error))
        } finally {
          setBusy(false)
        }
      }

      const data = state.data
      const works = data && Array.isArray(data.works) ? data.works : []
      const daily = data && Array.isArray(data.daily) ? data.daily : []
      const latest = daily[0] || null
      const fans = data && Array.isArray(data.fans) ? data.fans : []
      const latestFan = fans.length ? fans[fans.length - 1] : null
      const previousFan = fans.length > 1 ? fans[fans.length - 2] : null
      const notes = data && data.notes && Array.isArray(data.notes.items) ? data.notes.items : []
      const totals = works.reduce((acc, work) => {
        acc.digg += Number(work.digg) || 0
        acc.comment += Number(work.comment) || 0
        acc.collect += Number(work.collect) || 0
        acc.share += Number(work.share) || 0
        return acc
      }, { digg: 0, comment: 0, collect: 0, share: 0 })
      const engagement = (totals.comment + totals.collect + totals.share) / (totals.digg || 1)
      const syncDelta = latest
        ? (Number(latest.d_digg) || 0) + (Number(latest.d_cm) || 0) + (Number(latest.d_col) || 0) + (Number(latest.d_sh) || 0)
        : 0
      const recent30 = works.filter(work => (Number(work.ts) || 0) * 1000 > Date.now() - 30 * 86400000).length

      const kpis = [
        { label: t("fans"), value: latestFan ? num(latestFan.count) : "—", sub: latestFan
          ? formatTemplate(t("fansAt"), { date: latestFan.date })
          : t("fansUnknown") },
        { label: t("works"), value: num(works.length), sub: formatTemplate(t("last30"), { n: recent30 }) },
        { label: t("likes"), value: num(totals.digg), sub: formatTemplate(t("avgLikes"), { n: (totals.digg / (works.length || 1)).toFixed(1) }) },
        { label: t("comments"), value: num(totals.comment), sub: formatTemplate(t("commentRate"), { p: pct(totals.comment, totals.digg) }) },
        { label: t("collects"), value: num(totals.collect), sub: formatTemplate(t("collectRate"), { p: pct(totals.collect, totals.digg) }) },
        { label: t("shares"), value: num(totals.share), sub: formatTemplate(t("shareRate"), { p: pct(totals.share, totals.digg) }) },
        { label: t("engagement"), value: `${(engagement * 100).toFixed(1)}%`, sub: t("engagementHint") },
        { label: t("delta"), value: syncDelta > 0 ? `+${syncDelta}` : "0", sub: latest
          ? `赞 +${Number(latest.d_digg) || 0} · 评 +${Number(latest.d_cm) || 0} · 藏 +${Number(latest.d_col) || 0} · 转 +${Number(latest.d_sh) || 0}`
          : t("noChange") },
      ]

      return h("div", { className: "dyb-root" },
        h("style", null, CSS),
        h("div", { className: "dyb-wrap" },
          h("header", { className: "dyb-head" },
            h("div", null,
              h("h1", { className: "dyb-title" }, t("panel")),
              h("p", { className: "dyb-sub" }, t("subtitle")),
            ),
            h("div", { className: "dyb-actions" },
              h("button", {
                type: "button",
                className: "dyb-btn dyb-btn-primary",
                disabled: busy,
                onClick: refresh,
              }, busy ? t("refreshing") : t("refresh")),
              h("a", { className: "dyb-btn", href: FULL_PAGE_URL, target: "_blank", rel: "noreferrer" }, t("openFull"), " ↗"),
            ),
          ),

          state.status === "error"
            ? h("div", { className: "dyb-banner dyb-banner-err" },
              formatTemplate(t("loadFailed"), { msg: state.error || "" }), " ",
              h("button", { type: "button", className: "dyb-btn", style: { marginLeft: 8 }, onClick: reload }, t("retry")))
            : null,
          refreshError
            ? h("div", { className: "dyb-banner dyb-banner-err" }, refreshError)
            : null,
          notice ? h("div", { className: "dyb-banner dyb-banner-ok" }, notice) : null,

          state.status === "loading" && !data
            ? h("div", { className: "dyb-empty" }, t("loading"))
            : !data
              ? h("div", { className: "dyb-empty" }, t("noData"))
              : h(React.Fragment, null,
                h("div", { className: "dyb-kpis" }, kpis.map(kpi => h(Kpi, { key: kpi.label, ...kpi }))),

                h("div", { className: "dyb-cols" },
                  h("section", { className: "dyb-card" },
                    h("h2", null, t("trendTitle")),
                    h("p", { className: "dyb-hint" }, t("trendLegend")),
                    h(TrendChart, { daily, t }),
                  ),
                  h(SyncCard, {
                    latest,
                    fans: latestFan ? latestFan.count : null,
                    fanDate: latestFan ? latestFan.date : null,
                    fanDelta: latestFan && previousFan ? latestFan.count - previousFan.count : null,
                    t,
                  }),
                ),

                h("section", { className: "dyb-sec" },
                  h(WorksTable, { works, t }),
                ),

                h("section", { className: "dyb-sec" },
                  h("h2", null, t("notesTitle")),
                  h("p", { className: "dyb-hint" }, t("notesHint")),
                  h(NotesGrid, { notes, t }),
                ),

                h("footer", { className: "dyb-footer" },
                  t("footer"),
                  data.generated_at ? ` · ${formatTemplate(t("updated"), { time: data.generated_at })}` : "",
                ),
              ),
        ),
      )
    }

    function DouyinIcon({ size }) {
      const edge = size || 18
      return h("svg", {
        width: edge,
        height: edge,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.7,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
      },
        h("path", { d: "M4 19v-7" }),
        h("path", { d: "M9.5 19V6" }),
        h("path", { d: "M15 19v-5" }),
        h("path", { d: "M20.5 19V9" }),
      )
    }

    const inject = ["slots", "locale"]

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "douyin-dashboard: dictionaries")
      const t = ctx.locale.bind(NS)

      ctx.slots.inject("main", () => ctx.slots.register({
        name: "main",
        key: PANEL_ID,
        locale: NS,
        inject: () => ({ t }),
      }, DashboardPage))

      ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
        name: "sidebar.panellist",
        id: PANEL_ID,
        order: 12,
        locale: NS,
        label: () => t("panel"),
      }, DouyinIcon))
    }

    return { name: "dsh-douyin-dashboard", inject, apply }
  },
})
