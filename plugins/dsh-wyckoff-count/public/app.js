(() => {
  'use strict'

  const $ = (id) => document.getElementById(id)
  const state = { data: null, busy: false }

  const I18N = {
    zh: {},
    en: {
      title: 'Wyckoff Count',
      subtitle: 'Point & figure · horizontal / vertical count · targets',
      disclaimerShort: 'A count is a measure, not a promise',
      code: 'Ticker',
      span: 'Window',
      box: 'Box size',
      boxManual: 'Value',
      reversal: 'Reversal',
      adj: 'Adjust',
      run: 'Draw chart',
      save: 'Save to disk',
      saveDir: 'Folder (absolute path, blank = default)',
      saveGo: 'Save this chart',
      emptyTitle: 'Enter a ticker to draw the point & figure chart',
      emptyHint: 'Box size sets sensitivity: smaller boxes add noise, a 3-box reversal is the classic setting.',
      count: 'Wyckoff count',
      plan: 'Trade plan',
      volume: 'Volume & divergence',
      resonance: 'Weekly / daily resonance',
      events: 'Wyckoff events',
      confidence: 'Count confidence',
      waiting: 'Waiting for a chart',
      footLeft: 'Source: Tushare daily + adj_factor; adjusted prices are recomputed as raw × factor ÷ latest factor.',
      footRight: 'Wyckoff counting measures cause and effect: sideways building, breakout result.',
    },
  }
  let lang = 'zh'

  function applyLocale(next) {
    lang = next === 'en' ? 'en' : 'zh'
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'
    const dict = I18N[lang] || {}
    for (const node of document.querySelectorAll('[data-i18n]')) {
      const key = node.dataset.i18n
      if (dict[key]) node.textContent = dict[key]
      else if (node.dataset.zh) node.textContent = node.dataset.zh
    }
    if (state.data) render(state.data)
  }

  // 记下中文原文，切到英文再切回来时能还原
  for (const node of document.querySelectorAll('[data-i18n]')) node.dataset.zh = node.textContent

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const num = (v, p = 2) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(p))
  const pct = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%`)

  function banner(message) {
    const el = $('banner')
    if (!message) {
      el.hidden = true
      el.textContent = ''
      return
    }
    el.hidden = false
    el.textContent = message
  }

  function phaseClass(code) {
    if (code === 'accumulation' || code === 'accumulation-late') return 'acc'
    if (code === 'markup') return 'markup'
    if (code === 'distribution') return 'dist'
    if (code === 'markdown') return 'markdown'
    return 'unknown'
  }

  // ---------------------------------------------------------------- chart
  function renderChart(data) {
    const wrap = $('chartWrap')
    const a = data.analysis
    const built = window.WyckoffChart ? window.WyckoffChart.buildChartSvg(a) : null
    if (!built) {
      wrap.innerHTML = '<div class="empty"><p>点数图没有生成列</p></div>'
      $('legendNote').textContent = ''
      return
    }
    wrap.innerHTML = built.svg
    $('legendNote').textContent = built.note
  }

  // ---------------------------------------------------------------- panels
  function renderSide(data) {
    const a = data.analysis
    const hz = a.horizontal
    const vt = a.vertical
    const plan = a.plan

    // 阶段徽章
    const badge = $('phaseBadge')
    badge.innerHTML = `<span class="phase-pill ${phaseClass(a.phase.code)}">${esc(a.phase.label)}</span>`

    // 计数
    if (hz) {
      const dirWord = hz.direction === 'up' ? '上方' : '下方'
      const upside = plan && a.lastClose ? ((plan.target - a.lastClose) / a.lastClose) * 100 : null
      const quality = hz.reliable ? '可靠' : (hz.narrow ? '参考' : '偏弱')
      const rows = [
        `<div class="kv"><span>区间支撑 / 阻力</span><b>${num(hz.support)} / ${num(hz.resistance)}</b></div>`,
        `<div class="kv"><span>基数规模</span><b>${hz.width} 列 × ${hz.height} 格</b><em class="tag ${hz.reliable ? 'ok' : 'warn'}">${quality}</em></div>`,
        `<div class="kv"><span>计数线 / 区间</span><b>${num(hz.countLine)} · ${esc(`${hz.startDate || ''}~${hz.endDate || ''}`.replace(/^~|~$/g, ''))}</b></div>`,
        `<div class="rule"></div>`,
        `<div class="kv"><span>水平计数（横盘筑因）</span><b>${num(hz.count)} 元</b></div>`,
        `<div class="formula">${hz.width} 列 × ${a.reversal} 反转 × ${a.box} 元 = ${num(hz.count)} 元</div>`,
        `<div class="kv ${hz.direction === 'up' ? 'up' : 'down'}"><span>水平目标</span><b>${hz.target === null ? '不可用' : num(hz.target)}</b></div>`,
        hz.target === null
          ? `<div class="meta">${esc(hz.note || '计数目标无效')}</div>`
          : `<div class="meta">自 ${num(hz.direction === 'up' ? hz.breakoutUp : hz.breakoutDown)} 向${dirWord}投射${upside == null ? '' : `，距现价 ${pct(upside)}`}</div>`,
      ]
      if (vt) {
        rows.push(`<div class="rule"></div>`)
        rows.push(`<div class="kv"><span>垂直计数（推进段）</span><b>${num(vt.count)} 元</b></div>`)
        rows.push(`<div class="formula">${vt.boxes} 格 × ${a.reversal} 反转 × ${a.box} 元 = ${num(vt.count)} 元</div>`)
        rows.push(`<div class="kv ${vt.direction === 'up' ? 'up' : 'down'}"><span>垂直目标</span><b>${num(vt.target)}</b></div>`)
      }
      if (a.phase.note) rows.push(`<div class="meta">${esc(a.phase.note)}</div>`)
      $('countBox').innerHTML = rows.join('')
    } else {
      $('countBox').innerHTML = `<p class="ph">${esc(a.note || '点数图列数不足，无法计数')}</p>`
    }

    // 交易计划
    if (plan) {
      const up = plan.direction === 'up'
      const eta = plan.etaDays > 250 ? '> 1 年' : (plan.etaDays > 0 ? `约 ${plan.etaDays} 个交易日` : '—')
      const rows = [
        `<div class="kv"><span>方向</span><b>${up ? '做多' : '做空（破位跟随）'}</b><em class="tag ${plan.conditional ? 'warn' : 'ok'}">${plan.conditional ? '条件单' : '已触发'}</em></div>`,
        `<div class="kv"><span>入场</span><b>${num(plan.entry)}</b></div>`,
        `<div class="meta">${esc(plan.note || '')}</div>`,
        `<div class="rule"></div>`,
        `<div class="kv down"><span>止损</span><b>${num(plan.stop)}</b></div>`,
        `<div class="kv"><span>风险</span><b>${num(plan.risk)} 元（${up ? '-' : '+'}${num(plan.riskPct, 1)}%）</b></div>`,
        `<div class="rule"></div>`,
        `<div class="kv up"><span>第一目标（${plan.source === 'horizontal' ? '水平计数' : '垂直计数'}）</span><b>${num(plan.target)}</b></div>`,
        `<div class="kv"><span>空间</span><b>${up ? '+' : '-'}${num(plan.rewardPct, 1)}%</b></div>`,
        `<div class="kv"><span>第二目标</span><b>${num(plan.target2)}</b></div>`,
        `<div class="rule"></div>`,
        `<div class="kv"><span>盈亏比</span><b>${num(plan.rr)}</b></div>`,
        `<div class="kv"><span>参考用时</span><b>${eta}</b></div>`,
        `<div class="kv"><span>近 5 日量能</span><b>${num(plan.volRatio)}×</b></div>`,
      ]
      $('planBox').innerHTML = rows.join('')
    } else {
      $('planBox').innerHTML = `<p class="ph">${esc(a.planNote || '没有有效计数目标，不给计划——等区间重新成形更稳。')}</p>`
    }

    // 量价背离
    const vol = a.volume
    if (vol) {
      const vcode = vol.verdict?.code
      $('volBadge').innerHTML = `<span class="tag ${vcode === 'distribution' ? 'warn' : vcode === 'absorption' ? 'ok' : ''}">${esc((vol.verdict?.label || '').replace('量价背离：', ''))}</span>`
      const rows = [
        `<div class="kv"><span>最近一列日均量</span><b>${num(vol.latestRatio)}× 样本均量</b></div>`,
        `<div class="meta">${esc(vol.verdict?.note || '')}</div>`,
      ]
      const ds = vol.divergences || []
      if (ds.length) {
        rows.push('<div class="rule"></div>')
        for (const d of ds.slice(-4).reverse()) {
          rows.push(`<div class="kv ${d.bias === 'bullish' ? 'up' : 'down'}"><span>${esc(d.date)} ${esc(d.label)}</span><b>${num(d.price)}</b></div>`)
          rows.push(`<div class="meta">${esc(d.note)}</div>`)
        }
      }
      const prof = a.volumeProfile
      if (prof && prof.poc != null) {
        rows.push('<div class="rule"></div>')
        rows.push(`<div class="kv"><span>成交量密集区（POC）</span><b>${num(prof.poc)}</b></div>`)
        rows.push(`<div class="meta">高量档：${(prof.top || []).map((t) => `${num(t.price)}（${t.share}%）`).join(' · ')}</div>`)
      }
      $('volBox').innerHTML = rows.join('')
    } else {
      $('volBox').innerHTML = '<p class="ph">没有成交量数据，无法做量价判定。</p>'
      $('volBadge').innerHTML = ''
    }

    // 双周期共振
    const res = data.resonance
    const w = data.weekly
    if (w) {
      const good = res && (res.code === 'aligned-up' || res.code === 'aligned-down' || res.code === 'pullback')
      $('resBadge').innerHTML = `<span class="tag ${good ? 'ok' : 'warn'}">${esc(res ? res.label : '单周期')}</span>`
      const rows = [
        `<div class="kv"><span>周线阶段</span><b>${esc(w.phase)}</b></div>`,
        `<div class="kv"><span>周线格子 / 列数</span><b>${num(w.box)} 元 · ${w.columns} 列（${w.bars} 周）</b></div>`,
        `<div class="kv"><span>周线支撑 / 阻力</span><b>${num(w.support)} / ${num(w.resistance)}</b></div>`,
        `<div class="kv"><span>周线计数目标</span><b>${w.target === null ? '不可用' : `${num(w.target)}（${w.targetDirection === 'up' ? '向上' : '向下'}）`}</b></div>`,
      ]
      if (res) rows.push(`<div class="meta">${esc(res.note)}</div>`)
      $('resBox').innerHTML = rows.join('')
    } else {
      $('resBadge').innerHTML = ''
      $('resBox').innerHTML = '<p class="ph">周线样本不足（少于 20 周），本次只做日线判定。</p>'
    }

    // 事件
    const events = a.events || []
    if (events.length) {
      $('eventBox').innerHTML = `<div class="events">${events.map((e) => `
        <div class="event">
          <i class="dot ${esc(e.type)}"></i>
          <div class="body"><b>${esc(e.label)}</b><em>${esc(e.date)}</em><p>${esc(e.note)}</p></div>
        </div>`).join('')}</div>`
    } else {
      $('eventBox').innerHTML = '<p class="ph">本段区间没有识别出 Spring / 上冲回落 / SOS 等典型信号。</p>'
    }

    // 置信度
    const conf = a.confidence || { score: 0, grade: 'C', reasons: [] }
    $('confBox').innerHTML = `
      <div class="conf-meter">
        <span class="conf-score">${conf.score}</span>
        <span class="grade">${esc(conf.grade)}</span>
        <span class="conf-bar"><i style="width:${Math.max(4, conf.score)}%"></i></span>
      </div>
      <ul class="reasons">${(conf.reasons || []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`
  }

  function render(data) {
    const a = data.analysis
    const empty = $('chartEmpty')
    if (empty) empty.remove()
    banner('')
    $('stockTitle').textContent = `${data.code} ${data.name || ''}`.trim()
    $('stockMeta').textContent = [
      data.industry,
      a.range.startDate ? `${a.range.startDate} → ${a.range.endDate}` : '',
      `${a.bars} 根日线`,
      data.adj === 'qfq' ? '前复权' : '不复权',
    ].filter(Boolean).join(' · ')

    const chips = [
      `<span class="chip">现价 <b>${num(a.lastClose)}</b></span>`,
      a.phase ? `<span class="chip">${esc(a.phase.label)}</span>` : '',
      a.position ? `<span class="chip">${esc(a.position.label)} <b>${num(a.position.pct, 0)}%</b></span>` : '',
      a.horizontal ? `<span class="chip">支撑 <b>${num(a.horizontal.support)}</b></span>` : '',
      a.horizontal ? `<span class="chip">阻力 <b>${num(a.horizontal.resistance)}</b></span>` : '',
      a.plan ? `<span class="chip">${a.plan.conditional ? '条件目标' : '计数目标'} <b>${num(a.plan.target)}</b></span>` : '',
      a.vertical ? `<span class="chip">垂直目标 <b>${num(a.vertical.target)}</b></span>` : '',
      a.confidence ? `<span class="chip">置信度 <b>${a.confidence.score}${a.confidence.grade}</b></span>` : '',
    ].filter(Boolean)
    $('chips').innerHTML = chips.join('')

    // 图例里的数据源标记
    $('srcBadge').textContent = data.adj === 'qfq' ? 'Tushare · 前复权' : 'Tushare · 不复权'

    renderChart(data)
    renderSide(data)
  }

  // ---------------------------------------------------------------- fetch
  function setBusy(busy) {
    state.busy = busy
    const btn = $('go')
    btn.disabled = busy
    btn.textContent = busy ? '生成中…' : (I18N[lang] && I18N[lang].run) || '生成点数图'
  }

  async function load() {
    if (state.busy) return
    const code = ($('code').value || '').trim() || '600519'
    const params = new URLSearchParams({
      code,
      days: $('days').value,
      adj: $('adj').value,
      reversal: $('reversal').value,
    })
    if ($('boxMode').value === 'manual') {
      const box = Number($('box').value)
      if (box > 0) params.set('box', String(box))
    }
    setBusy(true)
    banner('')
    try {
      const res = await fetch(`./api/pnf?${params.toString()}`, { headers: { accept: 'application/json' } })
      const json = await res.json().catch(() => null)
      if (!json) throw new Error(`接口返回异常（HTTP ${res.status}）`)
      if (!json.ok) throw new Error(json.error || '生成失败')
      state.data = json
      try { localStorage.setItem('wyckoff:code', code) } catch { /* 忽略 */ }
      render(json)
    } catch (error) {
      banner(error && error.message ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  // ---------------------------------------------------------------- 保存到本地
  async function saveChart() {
    const data = state.data
    if (!data) {
      banner('先生成一张点数图再保存')
      return
    }
    const btn = $('saveGo')
    const hint = $('saveHint')
    btn.disabled = true
    hint.textContent = '保存中…'
    hint.className = 'savehint'
    try {
      const dir = ($('saveDir').value || '').trim()
      try { localStorage.setItem('wyckoff:saveDir', dir) } catch { /* 忽略 */ }
      const res = await fetch('./api/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          code: data.code,
          days: $('days').value,
          adj: $('adj').value,
          reversal: $('reversal').value,
          box: $('boxMode').value === 'manual' ? Number($('box').value) || 0 : 0,
          dir,
          scheme: document.documentElement.dataset.scheme === 'dark' ? 'dark' : 'light',
        }),
      })
      const json = await res.json().catch(() => null)
      if (!json) throw new Error(`接口返回异常（HTTP ${res.status}）`)
      if (!json.ok) throw new Error(json.error || '保存失败')
      const svg = (json.files || []).find((f) => f.kind === 'svg')
      hint.textContent = `已保存 ${json.code} → ${json.dir}`
      hint.title = (json.files || []).map((f) => f.path).join('\n')
      hint.className = 'savehint ok'
      if (svg) console.info('点数图已保存：', svg.path)
    } catch (error) {
      hint.textContent = error && error.message ? error.message : String(error)
      hint.className = 'savehint bad'
    } finally {
      btn.disabled = false
    }
  }

  $('save').addEventListener('click', () => {
    const bar = $('savebar')
    bar.hidden = !bar.hidden
    if (!bar.hidden) {
      if (!$('saveDir').value) {
        let last = ''
        try { last = localStorage.getItem('wyckoff:saveDir') || '' } catch { /* 忽略 */ }
        $('saveDir').value = last
      }
      $('saveDir').focus()
    }
  })
  $('saveGo').addEventListener('click', saveChart)
  $('saveDir').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveChart()
  })

  // ---------------------------------------------------------------- boot
  const QUICK = [
    { code: '600519', label: '贵州茅台' },
    { code: '000001', label: '平安银行' },
    { code: '300750', label: '宁德时代' },
    { code: '601318', label: '中国平安' },
    { code: '000858', label: '五粮液' },
  ]
  $('quick').innerHTML = QUICK.map((q) => `<button type="button" data-code="${q.code}">${q.label} ${q.code}</button>`).join('')
  $('quick').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-code]')
    if (!btn) return
    $('code').value = btn.dataset.code
    load()
  })

  $('go').addEventListener('click', load)
  $('code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') load()
  })
  for (const id of ['days', 'reversal', 'adj']) $(id).addEventListener('change', load)
  $('boxMode').addEventListener('change', () => {
    const manual = $('boxMode').value === 'manual'
    $('box').disabled = !manual
    if (manual && !Number($('box').value)) $('box').value = state.data ? state.data.analysis.box : ''
    if (!manual) load()
  })
  $('box').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') load()
  })

  let saved = ''
  try { saved = localStorage.getItem('wyckoff:code') || '' } catch { /* 忽略 */ }
  $('code').value = saved || '600519'

  // 跟随 DSH 的主题
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  document.documentElement.dataset.scheme = media.matches ? 'dark' : 'light'

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return
    const data = event.data || {}
    if (data.type === 'wyckoff-count:scheme') {
      document.documentElement.dataset.scheme = data.scheme === 'dark' ? 'dark' : 'light'
    }
    if (data.type === 'wyckoff-count:locale') applyLocale(data.lang)
  })

  load()
})()
