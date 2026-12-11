/* eslint-disable */
/**
 * 抖音复盘看板 — 浏览器端
 *
 * 形态：右侧栏的一个 tab 类型。点击引导胶囊（或再次点击图标）即开一个新面板。
 * 数据：同源 GET /plugin/douyin-panel/data，POST /plugin/douyin-panel/refresh 触发抓取。
 * 尺寸由右栏决定，不做任何像素宽度假设；颜色全部走 --dsw-alias-* token。
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-douyin-panel',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useState } = React

    const TAB_ID = 'douyin-panel'
    const NS = 'douyinPanel'
    const API = '/plugin/douyin-panel'

    /* ── 文案 ─────────────────────────────────────────────── */
    const DICT = {
      zh: {
        tabTitle: '抖音复盘',
        guideTitle: '打开复盘看板',
        guideDesc: '作品 · 内容线 · 投资对照',
        refresh: '刷新数据',
        refreshing: '刷新中',
        loading: '读取中…',
        emptyTitle: '还没有采集数据',
        emptyHint: '先跑一次 douyin-dashboard/refresh.ps1，再点「刷新数据」。',
        errorTitle: '读取失败',
        works: '公开作品',
        digg: '总赞',
        collect: '总收藏',
        delta: '本次增量',
        lines: '内容线',
        weeks: '近 8 周节奏',
        invest: '投资对照',
        latest: '最近发布',
        updated: '更新于',
        avgDigg: '均赞',
        colRate: '收藏率',
        target: '标的',
      },
      en: {
        tabTitle: 'Douyin Review',
        guideTitle: 'Open review panel',
        guideDesc: 'Works · lines · trade review',
        refresh: 'Refresh',
        refreshing: 'Refreshing',
        loading: 'Loading…',
        emptyTitle: 'No data yet',
        emptyHint: 'Run douyin-dashboard/refresh.ps1 once, then hit Refresh.',
        errorTitle: 'Failed to load',
        works: 'Works',
        digg: 'Likes',
        collect: 'Saves',
        delta: 'Delta',
        lines: 'Content lines',
        weeks: 'Last 8 weeks',
        invest: 'Trade review',
        latest: 'Latest posts',
        updated: 'Updated',
        avgDigg: 'avg like',
        colRate: 'save rate',
        target: 'Target',
      },
    }

    function makeT(ctx) {
      let bound = null
      try {
        bound = ctx.locale.bind(NS)
      } catch (error) {
        bound = null
      }
      return (key) => {
        try {
          if (bound) {
            const value = bound(key)
            if (typeof value === 'string' && value.length > 0 && value !== key) return value
          }
        } catch (error) {
          /* fall through */
        }
        return DICT.zh[key] || key
      }
    }

    /* ── 主题 token ───────────────────────────────────────── */
    const C = {
      text: 'var(--dsw-alias-label-primary)',
      sub: 'var(--dsw-alias-label-secondary)',
      dim: 'var(--dsw-alias-label-tertiary)',
      line: 'var(--dsw-alias-border-l2)',
      lineSoft: 'var(--dsw-alias-border-l1)',
      card: 'var(--dsw-alias-card-fill)',
      hover: 'var(--dsw-alias-interactive-bg-hover)',
      brand: 'var(--dsw-alias-brand-primary)',
      ok: 'var(--dsw-alias-state-success-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      bad: 'var(--dsw-alias-state-error-primary)',
    }

    /* ── 业务逻辑（与 douyin-dashboard/template.html 保持一致） ── */
    const CATS = [
      { k: '投资股市', color: C.brand, re: /股|JYGF|jygf|HTFZ|SZSM|RTDL|NVDA|算力|涨停|打板|止损|主力|散户|异动|科技股|达链|量价|大盘|A股|格局|国家队|军工|题材/ },
      { k: '运动健身', color: C.ok, re: /篮球|游泳|健身|训练|哑铃|🏋|🏀|球场|自由泳|手臂|周四/ },
      { k: '健康', color: C.bad, re: /突聋|吊瓶|地塞米松|耳聋/ },
      { k: '人物长文', color: C.warn, re: /帅虎|虎子哥/ },
      { k: '生活随拍', color: C.dim, re: null },
    ]

    function lineKey(work) {
      const desc = work.desc || ''
      for (const c of CATS) {
        if (c.re && c.re.test(desc)) return c.k
      }
      return '生活随拍'
    }

    function colorOf(key) {
      const hit = CATS.find((c) => c.k === key)
      return hit ? hit.color : C.dim
    }

    function avg(list, pick) {
      if (!list.length) return 0
      let sum = 0
      for (const item of list) sum += pick(item)
      return sum / list.length
    }

    const n1 = (value) => (Math.round(value * 10) / 10).toFixed(1)
    const n0 = (value) => String(Math.round(value))
    const pct = (value) => (value * 100).toFixed(1) + '%'
    const signed = (value) => (value > 0 ? '+' : '') + n0(value)

    function verdictTone(text) {
      const v = text || ''
      if (/^对$/.test(v)) return C.ok
      if (/^错/.test(v)) return C.bad
      if (/待验证/.test(v)) return C.dim
      return C.warn
    }

    function buildModel(data) {
      const works = (data && data.works) || []
      const daily = (data && data.daily) || []
      const notes = (data && data.notes && data.notes.items) || []
      const last = daily[0] || {}

      const lines = CATS.map((c) => {
        const list = works.filter((w) => lineKey(w) === c.k)
        const digg = avg(list, (w) => w.digg)
        const collect = avg(list, (w) => w.collect)
        return {
          key: c.k,
          color: c.color,
          count: list.length,
          avgDigg: digg,
          avgComment: avg(list, (w) => w.comment),
          saveRate: digg > 0 ? collect / digg : 0,
        }
      })
        .filter((row) => row.count > 0)
        .sort((a, b) => b.avgDigg - a.avgDigg)

      const maxAvg = lines.reduce((m, r) => Math.max(m, r.avgDigg), 1)

      // 近 8 周：以最新一条作品的日期为右端，按 7 天分桶
      const weeks = []
      if (works.length) {
        const newest = new Date(works[0].day + 'T00:00:00Z')
        const labels = []
        for (let i = 7; i >= 0; i -= 1) {
          const d = new Date(newest.getTime() - i * 7 * 86400000)
          labels.push(d.toISOString().slice(0, 10))
        }
        const buckets = labels.map((label) => ({ label, total: 0, invest: 0 }))
        const firstMs = new Date(labels[0] + 'T00:00:00Z').getTime()
        for (const work of works) {
          const ms = new Date(work.day + 'T00:00:00Z').getTime()
          if (ms < firstMs) continue
          let idx = 0
          for (let i = 0; i < labels.length; i += 1) {
            if (new Date(labels[i] + 'T00:00:00Z').getTime() <= ms) idx = i
          }
          buckets[idx].total += 1
          if (lineKey(work) === '投资股市') buckets[idx].invest += 1
        }
        const maxTotal = buckets.reduce((m, b) => Math.max(m, b.total), 1)
        for (const b of buckets) weeks.push({ ...b, ratio: b.total / maxTotal })
      }

      const invest = notes
        .slice()
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))

      const latest = works.slice(0, 4)

      return {
        works: works.length,
        avgDigg: avg(works, (w) => w.digg),
        totals: {
          digg: works.reduce((s, w) => s + (w.digg || 0), 0),
          comment: works.reduce((s, w) => s + (w.comment || 0), 0),
          collect: works.reduce((s, w) => s + (w.collect || 0), 0),
        },
        delta: { digg: last.d_digg || 0, comment: last.d_cm || 0, collect: last.d_col || 0 },
        runAt: last.run_at || '',
        prevAt: last.prev_at || '',
        newCount: last.new_count || 0,
        goneCount: last.gone_count || 0,
        lines,
        maxAvg,
        weeks,
        invest,
        latest,
      }
    }

    /* ── 组件 ─────────────────────────────────────────────── */
    const S = {
      root: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        background: 'var(--dsw-alias-bg-base)',
        color: C.text,
        fontSize: 12.5,
        lineHeight: 1.6,
      },
      head: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '10px 14px',
        borderBottom: `1px solid ${C.lineSoft}`,
        flex: '0 0 auto',
      },
      title: { fontSize: 13, fontWeight: 600, letterSpacing: '0.02em' },
      meta: { fontSize: 11, color: C.dim, marginLeft: 'auto', whiteSpace: 'nowrap' },
      btn: {
        border: `1px solid ${C.line}`,
        background: C.card,
        color: C.sub,
        borderRadius: 6,
        padding: '3px 9px',
        fontSize: 11.5,
        cursor: 'pointer',
      },
      body: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '12px 14px 22px' },
      kpis: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, background: C.lineSoft, border: `1px solid ${C.lineSoft}`, borderRadius: 8, overflow: 'hidden' },
      kpi: { background: C.card, padding: '9px 11px' },
      kpiLabel: { fontSize: 10.5, color: C.dim, letterSpacing: '0.04em' },
      kpiValue: { fontSize: 21, fontWeight: 600, fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 },
      kpiNote: { fontSize: 10.5, color: C.dim },
      section: { marginTop: 20 },
      h2: { fontSize: 11, color: C.dim, letterSpacing: '0.1em', marginBottom: 8, fontWeight: 500 },
      lineRow: { display: 'grid', gridTemplateColumns: '74px 1fr 92px', alignItems: 'center', gap: 8, padding: '4px 0' },
      lineName: { color: C.sub, fontSize: 12, whiteSpace: 'nowrap' },
      track: { height: 7, borderRadius: 4, background: C.lineSoft, overflow: 'hidden' },
      fill: { height: '100%', borderRadius: 4 },
      lineStat: { fontSize: 10.5, color: C.dim, textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
      weeks: { display: 'flex', alignItems: 'flex-end', gap: 4, height: 62, paddingTop: 4 },
      week: { flex: '1 1 0', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' },
      weekBar: { width: '100%', borderRadius: '2px 2px 0 0', minHeight: 2, position: 'relative', overflow: 'hidden' },
      weekInv: { position: 'absolute', left: 0, right: 0, bottom: 0, background: C.brand },
      weekLabel: { fontSize: 9, color: C.dim, textAlign: 'center', marginTop: 4, whiteSpace: 'nowrap' },
      note: { borderLeft: `2px solid ${C.line}`, padding: '7px 0 7px 10px', marginBottom: 8 },
      noteTop: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 },
      chip: { fontSize: 10, padding: '0 5px', borderRadius: 3, border: '1px solid currentColor', whiteSpace: 'nowrap' },
      noteTitle: { fontSize: 12, color: C.text, fontWeight: 500 },
      noteLine: { fontSize: 11, color: C.sub },
      noteDim: { fontSize: 10.5, color: C.dim },
      item: { padding: '7px 0', borderBottom: `1px solid ${C.lineSoft}` },
      itemTop: { display: 'flex', gap: 6, alignItems: 'baseline' },
      itemDesc: { fontSize: 12, color: C.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 auto' },
      itemNum: { fontSize: 10.5, color: C.dim, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
      center: { padding: '28px 16px', textAlign: 'center', color: C.dim, fontSize: 12 },
      centerTitle: { color: C.text, fontSize: 13, marginBottom: 6 },
      hint: { fontSize: 11, color: C.dim, marginTop: 6 },
    }

    function Kpi({ label, value, note }) {
      return h(
        'div',
        { style: S.kpi },
        h('div', { style: S.kpiLabel }, label),
        h('div', { style: S.kpiValue }, value),
        note ? h('div', { style: S.kpiNote }, note) : null,
      )
    }

    function Panel() {
      const [view, setView] = useState({ status: 'loading' })
      const [busy, setBusy] = useState(false)
      const [note, setNote] = useState('')

      const load = useCallback(async () => {
        try {
          const res = await fetch(API + '/data', { cache: 'no-store' })
          const json = await res.json()
          if (json && json.empty) {
            setView({ status: 'empty', message: json.message || '', dataDir: json.dataDir || '' })
            return
          }
          setView({ status: 'ready', data: json })
        } catch (error) {
          setView({ status: 'error', message: String((error && error.message) || error) })
        }
      }, [])

      useEffect(() => {
        load()
        const timer = setInterval(load, 5 * 60 * 1000)
        return () => clearInterval(timer)
      }, [load])

      const refresh = useCallback(async () => {
        if (busy) return
        setBusy(true)
        setNote('')
        try {
          const res = await fetch(API + '/refresh', { method: 'POST' })
          const json = await res.json()
          await load()
          setNote(json && json.ok ? '已重新抓取' : '抓取失败：' + String((json && json.log) || '').split('\n').slice(-2).join(' '))
        } catch (error) {
          setNote('抓取失败：' + String((error && error.message) || error))
        } finally {
          setBusy(false)
        }
      }, [busy, load])

      const model = useMemo(() => (view.status === 'ready' ? buildModel(view.data) : null), [view])

      const head = h(
        'div',
        { style: S.head },
        h('div', { style: S.title }, '抖音复盘'),
        model && model.runAt ? h('div', { style: S.meta }, model.runAt.slice(5, 16)) : null,
        h(
          'button',
          { style: { ...S.btn, marginLeft: model && model.runAt ? 8 : 'auto' }, onClick: refresh, disabled: busy },
          busy ? '刷新中' : '刷新',
        ),
      )

      if (view.status === 'loading') {
        return h('div', { style: S.root }, head, h('div', { style: S.center }, '读取中…'))
      }

      if (view.status === 'error' || view.status === 'empty') {
        return h(
          'div',
          { style: S.root },
          head,
          h(
            'div',
            { style: S.center },
            h('div', { style: S.centerTitle }, view.status === 'empty' ? '还没有采集数据' : '读取失败'),
            h('div', null, view.status === 'empty' ? '先跑一次 douyin-dashboard/refresh.ps1' : view.message),
            view.dataDir ? h('div', { style: S.hint }, view.dataDir) : null,
          ),
        )
      }

      const kpis = h(
        'div',
        { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 1, background: C.lineSoft, border: `1px solid ${C.lineSoft}`, borderRadius: 8, overflow: 'hidden' } },
        h(Kpi, { key: 'w', label: '公开作品', value: n0(model.works), note: model.newCount > 0 ? `新增 ${model.newCount}` : model.goneCount > 0 ? `消失 ${model.goneCount}` : '' }),
        h(Kpi, { key: 'd', label: '总赞', value: n0(model.totals.digg), note: `均 ${n1(model.avgDigg)}` }),
        h(Kpi, { key: 'c', label: '总收藏', value: n0(model.totals.collect) }),
        h(Kpi, { key: 'x', label: '本次增量', value: signed(model.delta.digg), note: `评 ${signed(model.delta.comment)} · 藏 ${signed(model.delta.collect)}` }),
      )

      // 均赞用的是全量而不是 latest，修正：
      const lines = model.lines.map((row) =>
        h(
          'div',
          { key: row.key, style: S.lineRow },
          h('div', { style: S.lineName }, `${row.key} ${row.count}`),
          h(
            'div',
            { style: S.track },
            h('div', { style: { ...S.fill, width: Math.max(2, (row.avgDigg / model.maxAvg) * 100) + '%', background: row.color } }),
          ),
          h('div', { style: S.lineStat }, `赞 ${n1(row.avgDigg)} · 藏 ${pct(row.saveRate)}`),
        ),
      )

      const weeks = model.weeks.map((week) =>
        h(
          'div',
          { key: week.label, style: S.week, title: `${week.label}：${week.total} 条（投资 ${week.invest}）` },
          h(
            'div',
            { style: { ...S.weekBar, height: Math.max(3, week.ratio * 100) + '%', background: C.lineSoft } },
            week.invest > 0
              ? h('div', { style: { ...S.weekInv, height: week.total ? (week.invest / week.total) * 100 + '%' : '0%' } })
              : null,
          ),
          h('div', { style: S.weekLabel }, week.label.slice(5)),
        ),
      )

      const invest = model.invest.map((row) =>
        h(
          'div',
          { key: row.id + row.date, style: S.note },
          h(
            'div',
            { style: S.noteTop },
            h('span', { style: { ...S.chip, color: verdictTone(row.verdict) } }, row.verdict),
            h('span', { style: S.noteDim }, String(row.date).slice(5, 10)),
            h('span', { style: S.noteDim }, row.target),
          ),
          h('div', { style: S.noteTitle }, row.view),
          row.result ? h('div', { style: S.noteLine }, row.result) : null,
        ),
      )

      const latest = model.latest.map((work) =>
        h(
          'div',
          { key: work.id, style: S.item },
          h(
            'div',
            { style: S.itemTop },
            h('span', { style: { ...S.chip, color: colorOf(lineKey(work)) } }, lineKey(work)),
            h('span', { style: S.itemNum }, String(work.day).slice(5)),
            h('span', { style: S.itemNum }, `赞 ${work.digg} · 评 ${work.comment} · 藏 ${work.collect}`),
          ),
          h('div', { style: S.itemDesc }, (work.desc || '').replace(/\s+/g, ' ').slice(0, 34) || '（无文案）'),
        ),
      )

      return h(
        'div',
        { style: S.root },
        head,
        h(
          'div',
          { style: S.body },
          kpis,
          note ? h('div', { style: { ...S.hint, marginTop: 8 } }, note) : null,
          h('div', { style: S.section }, h('div', { style: S.h2 }, '内容线'), ...lines),
          h('div', { style: S.section }, h('div', { style: S.h2 }, '近 8 周节奏'), h('div', { style: S.weeks }, ...weeks)),
          h('div', { style: S.section }, h('div', { style: S.h2 }, '投资对照'), ...invest),
          h('div', { style: S.section }, h('div', { style: S.h2 }, '最近发布'), ...latest),
          model.prevAt ? h('div', { style: { ...S.hint, marginTop: 18 } }, `上次同步 ${String(model.prevAt).slice(5, 16)}`) : null,
        ),
      )
    }

    function Icon() {
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('rect', { x: 2.5, y: 3.5, width: 19, height: 14, rx: 2.2 }),
        h('path', { d: 'M2.5 9.5h19' }),
        h('path', { d: 'M6.4 14.2l2.6-2.4 2.2 1.7 3.3-3.3' }),
      )
    }

    /* ── 插件入口 ─────────────────────────────────────────── */
    return {
      inject: ['slots', 'locale', 'sidebarRightTabs'],
      apply(ctx) {
        const t = makeT(ctx)

        ctx.effect(
          () => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }),
          'douyin-panel: locale',
        )

        ctx.effect(() => {
          try {
            return ctx.sidebarRightTabs.register({
              id: TAB_ID,
              kind: TAB_ID,
              priority: 'builtin',
              title: () => t('tabTitle'),
              guide: [
                {
                  id: 'open',
                  order: 10,
                  title: () => t('guideTitle'),
                  description: () => t('guideDesc'),
                  icon: Icon,
                },
              ],
            })
          } catch (error) {
            console.warn('[douyin-panel] tab type register failed', error)
            return () => {}
          }
        }, 'douyin-panel: tab type')

        ctx.effect(() => {
          try {
            return ctx.slots.inject('sidebar.right.pane.tab', () =>
              ctx.slots.register(
                { name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS },
                Panel,
              ),
            )
          } catch (error) {
            console.warn('[douyin-panel] pane body register failed', error)
            return () => {}
          }
        }, 'douyin-panel: pane body')
      },
    }
  },
})
