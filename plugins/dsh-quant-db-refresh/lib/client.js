window.__ModuleLoader__.load({
  id: 'dsh-quant-db-refresh',
  factory: (require) => {
    const module = { exports: {} };
    const React = require('react');
    const h = React.createElement;

    const PANEL = 'quant-db';
    const API = '/quant-db/api/';
    const LABEL = { zh: '数据更新', en: 'Data refresh' };

    let lang = 'zh';

    const CSS = `
.qdb{--qbg:#0b0d12;--qpanel:#12151d;--qpanel2:#161a24;--qline:#232937;--qtxt:#e6e9ef;--qdim:#8b93a3;
  --qacc:#4a9eff;--qok:#1fae7a;--qwarn:#e6a23c;--qbad:#f0483e;
  position:relative;height:100%;overflow:auto;background:var(--qbg);color:var(--qtxt);
  font:13px/1.55 ui-sans-serif,system-ui,"Segoe UI","Microsoft YaHei",sans-serif;padding:18px 20px 48px}
.qdb *{box-sizing:border-box}
.qdb h1{font-size:17px;margin:0;font-weight:600;letter-spacing:.2px}
.qdb h2{font-size:13px;margin:0 0 10px;font-weight:600;color:var(--qtxt)}
.qdb .sub{color:var(--qdim);font-size:12px}
.qdb .head{display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap;margin-bottom:14px}
.qdb .head .grow{flex:1 1 260px;min-width:220px}
.qdb .tabs{display:flex;gap:4px;border-bottom:1px solid var(--qline);margin-bottom:16px;flex-wrap:wrap}
.qdb .tab{padding:7px 15px;border:1px solid transparent;border-bottom:none;border-radius:9px 9px 0 0;cursor:pointer;
  color:var(--qdim);background:transparent;font-size:13px;font-family:inherit}
.qdb .tab:hover{color:var(--qtxt)}
.qdb .tab.on{color:var(--qtxt);background:var(--qpanel);border-color:var(--qline);position:relative;top:1px}
.qdb .card{background:var(--qpanel);border:1px solid var(--qline);border-radius:12px;padding:14px 16px}
.qdb .card + .card{margin-top:12px}
.qdb .card h2 .hint{font-weight:400;color:var(--qdim);font-size:11px;margin-left:8px}
.qdb .grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(340px,1fr))}
.qdb .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.qdb .spread{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.qdb .btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--qline);background:var(--qpanel2);
  color:var(--qtxt);border-radius:9px;padding:7px 13px;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap}
.qdb .btn:hover{border-color:#33405a;background:#1a1f2b}
.qdb .btn.primary{background:#1b4d8f;border-color:#2a67b8;color:#eaf3ff}
.qdb .btn.primary:hover{background:#1f5aa8}
.qdb .btn.ghost{background:transparent}
.qdb .btn.danger{color:#ffb4ae;border-color:#4a2323}
.qdb .btn.danger:hover{background:#2a1414}
.qdb .btn:disabled{opacity:.45;cursor:not-allowed}
.qdb .btn.sm{padding:4px 9px;font-size:11px}
.qdb .badge{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:2px 9px;font-size:11px;
  border:1px solid var(--qline);color:var(--qdim);white-space:nowrap}
.qdb .badge.ok{color:#7fe3bd;border-color:#1c4a3a;background:#0f2a22}
.qdb .badge.warn{color:#f0c674;border-color:#4a3a15;background:#2a2210}
.qdb .badge.bad{color:#ffb4ae;border-color:#4a2323;background:#2a1414}
.qdb .badge.acc{color:#a8cbff;border-color:#26436b;background:#132539}
.qdb .dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.qdb .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:10px;margin-top:10px}
.qdb .stat{background:var(--qpanel2);border:1px solid var(--qline);border-radius:9px;padding:8px 10px}
.qdb .stat .k{color:var(--qdim);font-size:11px}
.qdb .stat .v{font-size:14px;font-variant-numeric:tabular-nums;margin-top:1px}
.qdb .mono{font-family:ui-monospace,SFMono-Regular,Consolas,"Courier New",monospace;font-size:11.5px}
.qdb .path{color:var(--qdim);font-size:11px;word-break:break-all}
.qdb table{border-collapse:collapse;width:100%;font-size:12px}
.qdb th,.qdb td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--qline);white-space:nowrap}
.qdb th{color:var(--qdim);font-weight:500;font-size:11px;text-transform:none}
.qdb tr:last-child td{border-bottom:none}
.qdb td.num{text-align:right;font-variant-numeric:tabular-nums}
.qdb .hm{display:grid;gap:3px;align-items:center}
.qdb .hm .lbl{color:var(--qdim);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.qdb .hm .cell{height:17px;border-radius:3px;background:#1a1f2b;border:1px solid transparent}
.qdb .hm .cell:hover{border-color:#5b6b8c}
.qdb .hm .colhead{color:#5f6a7d;font-size:9.5px;text-align:center;overflow:hidden;white-space:nowrap}
.qdb .legend{display:flex;gap:12px;align-items:center;color:var(--qdim);font-size:11px;margin-top:10px;flex-wrap:wrap}
.qdb .legend i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;vertical-align:-2px}
.qdb pre{margin:0;background:#0a0c11;border:1px solid var(--qline);border-radius:9px;padding:10px 12px;
  max-height:320px;overflow:auto;color:#c3cad8;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;line-height:1.5}
.qdb .slot{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:var(--qpanel2);
  border:1px solid var(--qline);border-radius:10px;padding:9px 11px;margin-bottom:8px}
.qdb .slot.bad{border-color:#5a2020}
.qdb input[type=time],.qdb select{background:#0e1118;border:1px solid var(--qline);color:var(--qtxt);
  border-radius:8px;padding:5px 8px;font-size:12px;font-family:inherit}
.qdb input[type=time]{width:104px}
.qdb input[type=checkbox]{accent-color:#4a9eff;width:14px;height:14px}
.qdb .err{color:#ffb4ae;font-size:11.5px;margin-top:6px}
.qdb .empty{color:var(--qdim);padding:16px;text-align:center;font-size:12px}
.qdb .kv{display:grid;grid-template-columns:112px 1fr;gap:4px 10px;font-size:12px}
.qdb .kv .k{color:var(--qdim)}
.qdb .sep{height:1px;background:var(--qline);margin:12px 0}
.qdb .actions-list{color:var(--qdim);font-size:11.5px;margin:6px 0 0;padding-left:16px}
.qdb .msg{border-radius:9px;padding:8px 11px;font-size:12px;margin-top:10px}
.qdb .msg.ok{background:#0f2a22;border:1px solid #1c4a3a;color:#9fe8cc}
.qdb .msg.bad{background:#2a1414;border:1px solid #4a2323;color:#ffb4ae}
.qdb .msg.info{background:#132539;border:1px solid #26436b;color:#a8cbff}
`;

    // ------------------------------------------------------------------ utils

    async function api(path, options) {
      const opts = Object.assign({ headers: { accept: 'application/json' } }, options || {});
      if (opts.body && typeof opts.body !== 'string') {
        opts.headers = Object.assign({}, opts.headers, { 'content-type': 'application/json' });
        opts.body = JSON.stringify(opts.body);
      }
      try {
        const res = await fetch(API + path, opts);
        let doc = null;
        try {
          doc = await res.json();
        } catch (e) {
          doc = { ok: false, error: 'HTTP ' + res.status };
        }
        return { status: res.status, doc: doc || {} };
      } catch (err) {
        return { status: 0, doc: { ok: false, error: String((err && err.message) || err) } };
      }
    }

    function toMin(hhmm) {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
      if (!m) return null;
      return Number(m[1]) * 60 + Number(m[2]);
    }

    function fmtDay(day) {
      if (!day) return '—';
      const s = String(day).replace(/-/g, '');
      return s.length === 8 ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : s;
    }

    function fmtClock(iso) {
      if (!iso) return '—';
      return String(iso).replace('T', ' ').slice(0, 19);
    }

    function median(values) {
      const v = values.filter((n) => n > 0).sort((a, b) => a - b);
      if (!v.length) return 0;
      const mid = Math.floor(v.length / 2);
      return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
    }

    function fmtNum(n) {
      if (n == null || typeof n !== 'number' || !isFinite(n)) return '—';
      return n.toLocaleString('en-US');
    }

    // 1.6e7 -> "1,600.7 万" so a card stays readable at a glance.
    function fmtWan(n) {
      if (n == null || typeof n !== 'number' || !isFinite(n)) return null;
      if (n < 10000) return fmtNum(n);
      return (n / 10000).toFixed(1).replace(/\.0$/, '') + ' 万';
    }

    // The host reports which stage a refresh is in; a raw "extras:event" means
    // nothing to a reader, so map it to the database it is topping up.
    const EXTRA_LABELS = { fin: 'finance.db', event: 'event.db', ref: 'ref.db' };

    function phaseText(phase) {
      if (!phase) return '准备中';
      if (phase === 'pipeline') return '更新行情三库（daily_pipeline.ps1）';
      if (phase === 'done') return '收尾（写历史、清缓存）';
      if (phase === 'dry-run') return '干跑结束';
      if (phase.indexOf('extras:') === 0) {
        const key = phase.slice(7);
        return '补扩展库 ' + (EXTRA_LABELS[key] || key) + '（fetch_new_dbs.py）';
      }
      return phase;
    }

    function extText(ext) {
      return (ext || [])
        .map((x) => {
          const name = (x.db && EXTRA_LABELS[x.db]) || x.db;
          if (x.error) return name + ' 失败';
          // Exit code 3 is the fetcher telling us another process already owns
          // this database — it did nothing, but nothing went wrong either.
          if (x.skipped || x.code === 3) return name + ' 已在跑（跳过）';
          // A non-zero exit code can mean "killed before it finished" — say so
          // instead of printing it like a normal duration.
          if (x.code != null && x.code !== 0) return name + ' 退出码 ' + x.code;
          return name + ' ' + (x.durationS == null ? '' : x.durationS + 's');
        })
        .join(' · ');
    }

    function stateBadge(state) {
      const map = {
        fresh: { cls: 'ok', text: '已更新' },
        stale: { cls: 'warn', text: '落后' },
        busy: { cls: 'acc', text: '维护中' },
        missing: { cls: 'bad', text: '未找到' },
      };
      const it = map[state] || { cls: '', text: state || '?' };
      return h('span', { className: 'badge ' + it.cls }, h('i', { className: 'dot' }), it.text);
    }

    function Card(props) {
      return h('div', { className: 'card' + (props.className ? ' ' + props.className : '') }, props.children);
    }

    function Stat(props) {
      return h('div', { className: 'stat' }, h('div', { className: 'k' }, props.k), h('div', { className: 'v' }, props.v));
    }

    // -------------------------------------------------------------- heatmap

    function Heatmap(props) {
      const { dates, tables } = props;
      if (!tables || !tables.length) return h('div', { className: 'empty' }, '暂无表数据');
      const labelW = 96;
      const cols = 'minmax(58px,' + labelW + 'px) repeat(' + dates.length + ', minmax(9px,1fr))';
      const rows = [];
      rows.push(
        h(
          'div',
          { key: 'head', className: 'hm', style: { gridTemplateColumns: cols } },
          h('div', { className: 'lbl' }, ''),
          ...dates.map((d, i) =>
            h(
              'div',
              { key: 'h' + i, className: 'colhead', title: fmtDay(d) },
              i % 5 === 0 ? String(d).slice(4) : '',
            ),
          ),
        ),
      );
      tables.forEach((table) => {
        const counts = table.recent || [];
        const med = median(counts.map((r) => r[1]));
        rows.push(
          h(
            'div',
            { key: 'r' + table.name, className: 'hm', style: { gridTemplateColumns: cols } },
            h('div', { className: 'lbl', title: table.name + ' ' + (table.minDate || '') + '..' + (table.maxDate || '') }, table.name),
            ...dates.map((d, i) => {
              const rec = counts[i];
              const n = rec ? rec[1] : 0;
              let bg = '#1a1f2b';
              let note = '无数据';
              if (n > 0) {
                const ratio = med ? n / med : 1;
                if (ratio < 0.75) {
                  bg = 'rgba(230,162,60,' + (0.28 + 0.4 * Math.min(1, ratio)) + ')';
                  note = '行数偏少';
                } else {
                  bg = 'rgba(31,174,122,' + (0.22 + 0.6 * Math.min(1, ratio)) + ')';
                  note = '正常';
                }
              } else {
                bg = 'rgba(240,72,62,0.22)';
              }
              return h('div', {
                key: 'c' + d,
                className: 'cell',
                style: { backgroundColor: bg },
                title: fmtDay(d) + ' · ' + table.name + ' · ' + n + ' 行 · ' + note + (med ? '（近期中位 ' + med + '）' : ''),
              });
            }),
          ),
        );
      });
      return h(
        'div',
        null,
        h('div', { className: 'hm', style: { gridTemplateColumns: cols, gap: '3px' } }, ...rows),
        h(
          'div',
          { className: 'legend' },
          h('span', null, h('i', { style: { background: 'rgba(31,174,122,0.7)' } }), '正常'),
          h('span', null, h('i', { style: { background: 'rgba(230,162,60,0.6)' } }), '行数偏少'),
          h('span', null, h('i', { style: { background: 'rgba(240,72,62,0.3)' } }), '缺失'),
          h('span', { className: 'mono' }, fmtDay(dates[0]) + ' → ' + fmtDay(dates[dates.length - 1])),
        ),
      );
    }

    // -------------------------------------------------------------- overview

    function DbCard(props) {
      const db = props.db;
      const lag = db.lagDays;
      const rowsDoc = props.rows || null;
      const rowOf = {};
      ((rowsDoc && rowsDoc.tables) || []).forEach((t) => {
        rowOf[t.name] = t;
      });
      const totalRows = rowsDoc ? rowsDoc.totalRows : null;
      return h(
        Card,
        null,
        h(
          'div',
          { className: 'spread', style: { marginBottom: 6 } },
          h('div', { style: { minWidth: 0 } }, h('h2', { style: { margin: 0 } }, db.label), h('div', { className: 'path' }, db.role)),
          stateBadge(db.state),
        ),
        h(
          'div',
          { className: 'stats' },
          h(Stat, { k: '最新交易日', v: fmtDay(db.maxDate) }),
          h(Stat, { k: '落后', v: lag == null ? '—' : lag + ' 天' }),
          h(Stat, {
            k: '总行数',
            v: totalRows == null ? '未统计' : fmtNum(totalRows),
          }),
          h(Stat, { k: '文件大小', v: db.sizeGb == null ? '—' : db.sizeGb + ' GB' }),
          h(Stat, { k: '最后写入', v: db.mtime ? db.mtime.slice(5, 16).replace('T', ' ') : '—' }),
        ),
        db.busy && db.busy.length
          ? h('div', { className: 'msg bad' }, '检测到维护锁：' + db.busy.join('、') + '（更新或压缩进行中，此时不读表）')
          : null,
        h(
          'div',
          { className: 'sep' },
        ),
        h(
          'table',
          null,
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              h('th', null, '表 / 是什么'),
              h('th', null, '区间'),
              h('th', { style: { textAlign: 'right' } }, '总行数'),
              h('th', { style: { textAlign: 'right' } }, '最新日'),
              h('th', { style: { textAlign: 'right' } }, '状态'),
            ),
          ),
          h(
            'tbody',
            null,
            (db.tables || []).map((t) => {
              const rc = rowOf[t.name];
              return h(
                'tr',
                { key: t.name },
                h(
                  'td',
                  null,
                  h('span', { className: 'mono' }, t.name),
                  t.note ? h('div', { className: 'sub', style: { marginTop: 2 } }, t.note) : null,
                ),
                h('td', { className: 'path' }, t.exists ? fmtDay(t.minDate) + ' →' + fmtDay(t.maxDate).slice(5) : '—'),
                h(
                  'td',
                  { className: 'num' },
                  t.exists ? (rc && rc.rows != null ? fmtNum(rc.rows) : '未统计') : '—',
                ),
                h('td', { className: 'num' }, t.exists ? String(t.lastCount == null ? '—' : fmtNum(t.lastCount)) : '—'),
                h(
                  'td',
                  null,
                  t.exists
                    ? h('span', { className: 'badge ok' }, h('i', { className: 'dot' }), '可读')
                    : h('span', { className: 'badge bad' }, h('i', { className: 'dot' }), '缺失'),
                ),
              );
            }),
          ),
        ),
        h('div', { className: 'path', style: { marginTop: 8 } }, db.path),
        h('div', { className: 'sub', style: { marginTop: 4 } }, 'Tushare 发布：' + db.published),
      );
    }

    // "What is actually inside each database" -- one row per DB, listing its
    // tables with the real column names (probe reads them via PRAGMA, so this
    // stays correct even if a table is altered).
    function SchemaCard(props) {
      const dbs = props.dbs || [];
      const rowsDoc = props.rows || null;
      const rowTotal = {};
      ((rowsDoc && rowsDoc.dbs) || []).forEach((d) => {
        rowTotal[d.key] = d.totalRows;
      });
      return h(
        Card,
        null,
        h('h2', null, '三个库分别是什么数据', h('span', { className: 'hint' }, '列名读自建表语句，行数来自行数统计')),
        h(
          'div',
          { className: 'kv', style: { gridTemplateColumns: '132px 1fr' } },
          dbs.map((db) =>
            h(
              'div',
              { key: db.key, style: { display: 'contents' } },
              h(
                'div',
                { className: 'k' },
                h('div', { className: 'mono', style: { color: '#e6e9ef' } }, db.label),
                h('div', { className: 'sub', style: { marginTop: 2 } }, db.sizeGb == null ? '' : db.sizeGb + ' GB'),
                rowTotal[db.key] != null
                  ? h('div', { className: 'sub', style: { marginTop: 2 } }, fmtWan(rowTotal[db.key]) + ' 行')
                  : null,
              ),
              h(
                'div',
                null,
                h('div', null, db.desc || db.role),
                h(
                  'div',
                  { style: { marginTop: 6 } },
                  (db.tables || []).map((t) =>
                    h(
                      'div',
                      { key: t.name, style: { marginTop: 4 } },
                      h('span', { className: 'mono', style: { color: '#e6e9ef' } }, t.name),
                      t.note ? h('span', { className: 'sub' }, '　' + t.note) : null,
                      h(
                        'div',
                        { className: 'sub', style: { marginTop: 2, wordBreak: 'break-all' } },
                        '字段：' + ((t.columns || []).join(' · ') || '—'),
                      ),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'sub', style: { marginTop: 6 } },
                  '时间范围 ' + fmtDay(db.tables && db.tables[0] && db.tables[0].minDate) + ' → ' + fmtDay(db.maxDate) + ' · ' + db.published,
                ),
              ),
            ),
          ),
        ),
      );
    }

    function RunPanel(props) {
      const st = props.status;
      const running = props.running;
      if (running) {
        return h(
          Card,
          null,
          h('h2', null, '更新进行中'),
          h(
            'div',
            { className: 'row' },
            h('span', { className: 'badge acc' }, h('i', { className: 'dot' }), '执行中'),
            h('span', { className: 'sub' }, '开始于 ' + fmtClock(running.startedAt) + ' · 已 ' + (running.elapsedS || 0) + ' 秒 · 来源 ' + (running.source || 'manual')),
          ),
          h('div', { className: 'sub', style: { marginTop: 8 } }, '当前阶段：' + phaseText(running.phase)),
          running.ext && running.ext.length
            ? h('div', { className: 'sub', style: { marginTop: 4 } }, '已完成的扩展库：' + extText(running.ext))
            : null,
          h('div', { className: 'sub', style: { marginTop: 8 } }, '更新脚本会先判断缺哪几天，再只补缺失的交易日；主库需要换文件，通常 1-7 分钟。之后按 7 天/每日节奏补扩展三库。'),
        );
      }
      if (!st) {
        return h(Card, null, h('h2', null, '最近一次更新'), h('div', { className: 'empty' }, '还没有运行记录'));
      }
      const ok = st.ok === true;
      const dry = st.dry_run === true;
      return h(
        Card,
        null,
        h(
          'div',
          { className: 'spread' },
          h('h2', { style: { margin: 0 } }, dry ? '最近一次运行（干跑，未写入）' : '最近一次更新'),
          ok ? h('span', { className: 'badge ok' }, h('i', { className: 'dot' }), dry ? '干跑通过' : '通过') : h('span', { className: 'badge bad' }, h('i', { className: 'dot' }), '未完成'),
        ),
        h(
          'div',
          { className: 'kv', style: { marginTop: 10 } },
          h('div', { className: 'k' }, '时间'),
          h('div', null, fmtClock(st.at)),
          h('div', { className: 'k' }, '目标交易日'),
          h('div', null, fmtDay(st.target) + (st.calendar ? '（日历 ' + st.calendar + '）' : '')),
          h('div', { className: 'k' }, '耗时'),
          h('div', null, String(st.duration_s == null ? '—' : st.duration_s) + ' 秒'),
          h('div', { className: 'k' }, '退出码'),
          h('div', { className: 'mono' }, String(st.exit_code == null ? '—' : st.exit_code)),
          h('div', { className: 'k' }, '仍落后'),
          h('div', null, (st.behind || []).length ? (st.behind || []).join('、') : '无'),
        ),
        st.actions && st.actions.length
          ? h('ul', { className: 'actions-list' }, st.actions.map((a, i) => h('li', { key: i }, typeof a === 'string' ? a : JSON.stringify(a))))
          : null,
        st.max_dates
          ? h(
              'div',
              { className: 'sub', style: { marginTop: 8 } },
              '各表最新日：' +
                Object.keys(st.max_dates)
                  .map((k) => k + '=' + fmtDay(st.max_dates[k]))
                  .join(' · '),
            )
          : null,
      );
    }

    function HistoryPanel(props) {
      const runs = props.runs || [];
      if (!runs.length) return null;
      return h(
        Card,
        null,
        h('h2', null, '最近运行记录'),
        h(
          'table',
          null,
          h('thead', null, h('tr', null, h('th', null, '时间'), h('th', null, '来源'), h('th', null, '目标'), h('th', { style: { textAlign: 'right' } }, '耗时'), h('th', null, '结果'))),
          h(
            'tbody',
            null,
            runs.map((r, i) =>
              h(
                'tr',
                { key: i },
                h('td', { className: 'mono' }, fmtClock(r.at)),
                h('td', null, r.source + (r.dryRun ? ' · 干跑' : '')),
                h('td', { className: 'mono' }, r.target ? fmtDay(r.target) : '—'),
                h('td', { className: 'num' }, (r.durationS == null ? '—' : r.durationS + 's')),
                h(
                  'td',
                  null,
                  r.ok ? h('span', { className: 'badge ok' }, '成功') : h('span', { className: 'badge bad' }, 'exit ' + r.code),
                  r.ext && r.ext.length ? h('div', { className: 'sub' }, '扩展库：' + extText(r.ext)) : null,
                  r.extError ? h('div', { className: 'sub', style: { color: '#e6a23c' } }, '扩展库出错：' + String(r.extError).slice(0, 80)) : null,
                ),
              ),
            ),
          ),
        ),
      );
    }

    function LogPanel(props) {
      const [text, setText] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const load = async () => {
        setBusy(true);
        const { doc } = await api('log?lines=200');
        setText(doc.ok ? doc.text || '（空）' : '读取失败：' + (doc.error || ''));
        setBusy(false);
      };
      return h(
        Card,
        null,
        h(
          'div',
          { className: 'spread', style: { marginBottom: text == null ? 0 : 10 } },
          h('h2', { style: { margin: 0 } }, '更新日志', h('span', { className: 'hint' }, 'logs/daily_pipeline.log 尾部 200 行')),
          h('button', { className: 'btn sm' + (busy ? '' : ''), onClick: load, disabled: busy }, busy ? '读取中…' : text == null ? '加载日志' : '刷新日志'),
        ),
        text == null ? null : h('pre', null, text),
      );
    }

    // finance / event / ref: separate databases with their own cadence, so they
    // get compact cards instead of the trading-day grid used above.
    function ExtraCards(props) {
      const extra = props.extra || [];
      const rowsByKey = props.rowsByKey || {};
      if (!extra.length) return null;
      const stateText = {
        fresh: '最新',
        stale: '待更新',
        busy: '写入中',
        snapshot: '快照',
        missing: '库不存在',
      };
      return h(
        'div',
        { style: { marginTop: 12 } },
        h(
          Card,
          null,
          h(
            'h2',
            null,
            '扩展库',
            h('span', { className: 'hint' }, 'finance · event · ref — 财报 / 事件 / 参考数据，各自按发布节奏更新'),
          ),
          h(
            'div',
            { className: 'grid' },
            extra.map((db) => {
              const r = rowsByKey[db.key] || null;
              const total = r ? r.totalRows : null;
              const badge =
                db.state === 'fresh' || db.state === 'snapshot'
                  ? 'ok'
                  : db.state === 'busy'
                    ? 'acc'
                    : 'warn';
              const lagText =
                db.cadence === 'quarterly'
                  ? db.lagPeriods == null
                    ? '—'
                    : db.lagPeriods + ' 期'
                  : db.cadence === 'snapshot'
                    ? db.snapshotAgeHours == null
                      ? '—'
                      : db.snapshotAgeHours + ' 小时前'
                    : db.lagDays == null
                      ? '—'
                      : db.lagDays + ' 天';
              return h(
                'div',
                { key: db.key, className: 'card' },
                h(
                  'div',
                  { className: 'spread' },
                  h('strong', null, db.label),
                  h(
                    'span',
                    { className: 'badge ' + badge },
                    h('i', { className: 'dot' }),
                    (stateText[db.state] || db.state) + (db.busy && db.busy.length ? '（写锁）' : ''),
                  ),
                ),
                h('div', { className: 'path', style: { marginTop: 4 } }, db.role),
                h(
                  'div',
                  { className: 'stats' },
                  h(Stat, {
                    k: '总行数',
                    v: total == null ? (r && r.error ? '读取失败' : '未统计') : fmtNum(total),
                  }),
                  h(Stat, { k: '表', v: db.tablesWithData + '/' + db.tablesTotal }),
                  h(Stat, {
                    k:
                      db.cadence === 'quarterly'
                        ? '最新报告期'
                        : db.cadence === 'snapshot'
                          ? '最后抓取'
                          : '最新交易日',
                    v:
                      db.cadence === 'snapshot'
                        ? db.lastFetched
                          ? String(db.lastFetched).slice(5, 10)
                          : '—'
                        : fmtDay(db.maxDate),
                  }),
                  h(Stat, {
                    k: db.cadence === 'quarterly' ? '落后期数' : db.cadence === 'snapshot' ? '抓取距今' : '落后',
                    v: lagText,
                  }),
                  h(Stat, { k: '文件大小', v: db.sizeGb == null ? '—' : db.sizeGb + ' GB' }),
                ),
                h('div', { className: 'sub', style: { marginTop: 6 } }, '更新节奏：' + db.published),
                // A table can have rows and still only cover the last few days.
                // thinApis compares how many targets each daily interface actually
                // fetched, so a 4-day backfill cannot hide behind "表里有数据".
                db.thinApis && db.thinApis.length
                  ? h(
                      'div',
                      { className: 'sub', style: { marginTop: 4, color: 'var(--dsw-alias-fg-warn, #e6a23c)' } },
                      '覆盖偏浅：' +
                        db.thinApis.map((a) => a.api + '（' + fmtNum(a.done) + '）').join('、') +
                        '，最深的接口已抓 ' +
                        fmtNum(db.coverageDeepest) +
                        ' 天',
                    )
                  : null,
                db.partialRead
                  ? h(
                      'div',
                      { className: 'sub', style: { marginTop: 4 } },
                      '正在写入，本次读取不完整（看到 malformed 不代表库坏了）',
                    )
                  : null,
              );
            }),
          ),
        ),
      );
    }

    // ----------------------------------------------------------------- audit

    function AuditTab(props) {
      const [doc, setDoc] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [busy, setBusy] = React.useState(false);

      const load = async () => {
        const { doc: d } = await api('audit');
        if (!d.ok) {
          setErr(d.error || '读取失败');
          return;
        }
        setDoc(d);
        // A run started from another window (or before this tab mounted) must
        // keep the spinner going instead of looking idle.
        if (d.running) setBusy(true);
        if (d.error) setErr('上次核查失败：' + (d.error.message || '未知原因'));
      };

      React.useEffect(() => {
        load();
      }, []);

      React.useEffect(() => {
        if (!busy) return undefined;
        const id = setInterval(async () => {
          const { doc: d } = await api('audit');
          if (!d.ok || d.running) return;
          setDoc(d);
          setBusy(false);
          // The previous report stays on screen, but the failure reason must
          // not be swallowed or the panel just stops spinning for no reason.
          if (d.error) setErr('上次核查失败：' + (d.error.message || '未知原因'));
        }, 3000);
        return () => clearInterval(id);
      }, [busy]);

      const runAudit = async () => {
        setErr(null);
        const { doc: d } = await api('audit', { method: 'POST' });
        if (d.ok) setBusy(true);
        else setErr(d.error || '核查启动失败');
      };

      const data = doc && doc.data;
      return h(
        'div',
        null,
        h(
          Card,
          null,
          h(
            'div',
            { className: 'spread' },
            h('h2', { style: { margin: 0 } }, '数据库完整性核查', h('span', { className: 'hint' }, '按 Tushare 交易日历逐表比对')),
            h(
              'div',
              { className: 'row' },
              data ? h('span', { className: 'sub' }, '核查于 ' + fmtClock(doc.at) + ' · 耗时 ' + Math.round((data.elapsedMs || 0) / 1000) + 's') : null,
              h('button', { className: 'btn primary', onClick: runAudit, disabled: busy }, busy ? '核查中…' : data ? '重新核查' : '开始核查'),
            ),
          ),
          h(
            'div',
            { className: 'sub', style: { marginTop: 8 } },
            '核查会精确 COUNT(*) 每张表并对比日历，约 10-60 秒；结果缓存 10 分钟。行数偏少的日期用橙色标出。',
          ),
          err ? h('div', { className: 'msg bad' }, err) : null,
          busy ? h('div', { className: 'msg info' }, '正在扫描三个库……可以切走，回来后结果会保留') : null,
        ),
        data
          ? (data.dbs || []).map((db) =>
              h(
                Card,
                { key: db.key },
                h(
                  'div',
                  { className: 'spread', style: { marginBottom: 8 } },
                  h('h2', { style: { margin: 0 } }, db.label),
                  h(
                    'span',
                    { className: 'badge ' + (db.verdict === 'ok' ? 'ok' : db.verdict === 'gaps' ? 'warn' : 'bad') },
                    h('i', { className: 'dot' }),
                    db.verdict === 'ok' ? '完整' : db.verdict === 'gaps' ? '有缺口' : '不可读',
                  ),
                ),
                h('div', { className: 'path' }, db.path),
                h(
                  'table',
                  { style: { marginTop: 8 } },
                  h('thead', null, h('tr', null, h('th', null, '表'), h('th', { style: { textAlign: 'right' } }, '行数'), h('th', null, '区间'), h('th', { style: { textAlign: 'right' } }, '应有'), h('th', { style: { textAlign: 'right' } }, '实有'), h('th', { style: { textAlign: 'right' } }, '缺失'), h('th', { style: { textAlign: 'right' } }, '覆盖'), h('th', null, '重复'))),
                  h(
                    'tbody',
                    null,
                    (db.tables || []).map((t) =>
                      h(
                        'tr',
                        { key: t.name },
                        h('td', null, h('span', { className: 'mono' }, t.name)),
                        h('td', { className: 'num' }, t.rows == null ? '—' : t.rows.toLocaleString()),
                        h('td', { className: 'path' }, t.exists ? fmtDay(t.minDate) + ' → ' + fmtDay(t.maxDate) : '—'),
                        h('td', { className: 'num' }, t.expected == null ? '—' : t.expected),
                        h('td', { className: 'num' }, t.present == null ? '—' : t.present),
                        h(
                          'td',
                          { className: 'num' },
                          t.missingCount == null
                            ? '—'
                            : h('span', { style: { color: t.missingCount > 0 ? '#f0c674' : 'inherit' } }, String(t.missingCount)),
                        ),
                        h('td', { className: 'num' }, t.coveragePct == null ? '—' : t.coveragePct + '%'),
                        h('td', null, t.dupes === 'found' ? h('span', { className: 'badge bad' }, '发现重复') : t.dupes === 0 ? h('span', { className: 'badge ok' }, '无') : '—'),
                      ),
                    ),
                  ),
                ),
                (db.tables || []).some((t) => t.missingDates && t.missingDates.length)
                  ? h(
                      'div',
                      { style: { marginTop: 10 } },
                      h('div', { className: 'sub' }, '缺失日期（最多列 60 个）'),
                      h('div', { className: 'mono', style: { marginTop: 4, lineHeight: 1.8 } }, (db.tables || []).map((t) => (t.missingDates && t.missingDates.length ? t.name + ': ' + t.missingDates.join(' ') : '')).filter(Boolean).join('\n')),
                    )
                  : null,
                (db.tables || []).some((t) => t.missingByYear && Object.keys(t.missingByYear).length)
                  ? h(
                      'div',
                      { style: { marginTop: 10 } },
                      h('div', { className: 'sub' }, '按年缺失分布'),
                      h(
                        'div',
                        { className: 'mono', style: { marginTop: 4 } },
                        (db.tables || [])
                          .map((t) => {
                            const years = Object.keys(t.missingByYear || {});
                            return years.length ? t.name + ': ' + years.map((y) => y + '=' + t.missingByYear[y]).join(' ') : '';
                          })
                          .filter(Boolean)
                          .join('\n'),
                      ),
                    )
                  : null,
                (db.tables || []).some((t) => t.thin && t.thin.length)
                  ? h(
                      'div',
                      { style: { marginTop: 10 } },
                      h('div', { className: 'sub' }, '近期行数偏少（不足中位数 60%）'),
                      h(
                        'div',
                        { className: 'mono', style: { marginTop: 4 } },
                        (db.tables || [])
                          .map((t) => (t.thin && t.thin.length ? t.name + ': ' + t.thin.map((p) => fmtDay(p[0]) + '=' + p[1]).join(' ') : ''))
                          .filter(Boolean)
                          .join('\n'),
                      ),
                    )
                  : null,
              ),
            )
          : h(Card, null, h('div', { className: 'empty' }, busy ? '核查中…' : '还没有核查结果')),
        (function () {
          // The calendar audit only covers the three market DBs; the newer ones
          // report their own fetch marks, which is what "完整" means for them.
          const extra = (props.state && props.state.probe && props.state.probe.extra) || [];
          if (!extra.length) return null;
          return h(
            Card,
            null,
            h('h2', null, '扩展库的抓取情况', h('span', { className: 'hint' }, '按 _fetched 断点标记与各自节奏核对，不做日历比对')),
            h(
              'table',
              null,
              h(
                'thead',
                null,
                h(
                  'tr',
                  null,
                  h('th', null, '库'),
                  h('th', null, '节奏'),
                  h('th', { style: { textAlign: 'right' } }, '表'),
                  h('th', { style: { textAlign: 'right' } }, '已完成标记'),
                  h('th', null, '最新数据'),
                  h('th', null, '最后抓取'),
                  h('th', null, '状态'),
                ),
              ),
              h(
                'tbody',
                null,
                extra.map((db) =>
                  h(
                    'tr',
                    { key: db.key },
                    h('td', null, h('span', { className: 'mono' }, db.label), h('div', { className: 'sub' }, db.role)),
                    h('td', null, db.cadence === 'quarterly' ? '季度' : db.cadence === 'snapshot' ? '快照' : '每日'),
                    h('td', { className: 'num' }, db.tablesWithData + '/' + db.tablesTotal),
                    h('td', { className: 'num' }, db.fetchedMarks == null ? '—' : fmtNum(db.fetchedMarks)),
                    h('td', { className: 'mono' }, db.maxDate ? fmtDay(db.maxDate) : '—'),
                    h('td', { className: 'mono' }, db.lastFetched ? String(db.lastFetched).slice(0, 16) : '—'),
                    h(
                      'td',
                      null,
                      h(
                        'span',
                        {
                          className:
                            'badge ' +
                            (db.state === 'fresh' || db.state === 'snapshot' ? 'ok' : db.state === 'busy' ? 'acc' : 'warn'),
                        },
                        h('i', { className: 'dot' }),
                        db.state === 'fresh'
                          ? '最新'
                          : db.state === 'snapshot'
                            ? '快照'
                            : db.state === 'busy'
                              ? '写入中'
                              : '待更新',
                      ),
                    ),
                  ),
                ),
              ),
            ),
            // Per-interface depth: the table above only says "表有数据". For the
            // daily DBs this shows each interface's finished targets, so a
            // backfill that only covers a few days is visible instead of hidden.
            extra.some((db) => db.cadence === 'daily' && (db.apis || []).length)
              ? h(
                  'table',
                  { style: { marginTop: 12 } },
                  h(
                    'thead',
                    null,
                    h(
                      'tr',
                      null,
                      h('th', null, '接口'),
                      h('th', { style: { textAlign: 'right' } }, '已完成'),
                      h('th', { style: { textAlign: 'right' } }, '标记数'),
                      h('th', null, '覆盖'),
                    ),
                  ),
                  h(
                    'tbody',
                    null,
                    (function () {
                      const rows = [];
                      extra.forEach((db) => {
                        if (db.cadence !== 'daily') return;
                        const thin = {};
                        (db.thinApis || []).forEach((a) => {
                          thin[a.api] = true;
                        });
                        (db.apis || [])
                          .filter((a) => a.unit === 'date')
                          .sort((a, b) => a.done - b.done)
                          .forEach((a) => {
                            rows.push(
                              h(
                                'tr',
                                { key: db.key + a.api },
                                h(
                                  'td',
                                  null,
                                  h('span', { className: 'mono' }, a.api),
                                  h('div', { className: 'sub' }, db.label),
                                ),
                                h(
                                  'td',
                                  { className: 'num', style: thin[a.api] ? { color: 'var(--dsw-alias-fg-warn, #e6a23c)' } : null },
                                  fmtNum(a.done),
                                ),
                                h('td', { className: 'num' }, fmtNum(a.total)),
                                h('td', { className: 'mono' }, fmtDay(a.first) + ' → ' + fmtDay(a.last)),
                              ),
                            );
                          });
                      });
                      return rows;
                    })(),
                  ),
                )
              : null,
          );
        })(),
      );
    }

    // -------------------------------------------------------------- schedule

    function ScheduleTab(props) {
      const schedule = props.state && props.state.schedule;
      const windows = (props.state && props.state.windows) || {};
      const applied = schedule && schedule.slots ? schedule.slots : [];
      const [draft, setDraft] = React.useState(null);
      const [msg, setMsg] = React.useState(null);
      const [errs, setErrs] = React.useState([]);
      const [busy, setBusy] = React.useState(false);

      React.useEffect(() => {
        setDraft(applied.map((s) => ({ kind: s.kind, time: s.time, enabled: s.enabled !== false })));
      }, [JSON.stringify(applied.map((s) => s.kind + s.time + (s.enabled !== false)))]);

      const slots = draft || [];
      const taskDoc = (props.state && props.state.task) || null;
      const task = (taskDoc && taskDoc.task) || null;
      const siblings = (taskDoc && taskDoc.siblings) || [];
      const drift = (props.state && props.state.taskDrift) || null;
      const timer = (props.state && props.state.timer) || null;

      const update = (i, patch) => {
        const next = slots.slice();
        next[i] = Object.assign({}, next[i], patch);
        setDraft(next);
        setMsg(null);
        setErrs([]);
      };
      const addSlot = (kind) => {
        if (slots.length >= 4) return;
        const existsMorning = slots.some((s) => s.kind === 'morning');
        setDraft(slots.concat([{ kind, time: kind === 'morning' ? (existsMorning ? '10:30' : '09:40') : '19:40', enabled: true }]));
        setMsg(null);
      };
      const removeSlot = (i) => {
        setDraft(slots.filter((_, idx) => idx !== i));
        setMsg(null);
      };

      const check = (slot) => {
        // Only enabled slots must respect the publication floor; a disabled one
        // may sit anywhere until it is switched on.
        if (slot.enabled === false) return null;
        const win = windows[slot.kind];
        if (!slot.time || !win) return '时间格式应为 HH:mm';
        const m = toMin(slot.time);
        const lo = toMin(win.min);
        const hi = toMin(win.max);
        if (m == null) return '时间格式应为 HH:mm';
        if (m < lo) return '早于 Tushare 发布时间：最早 ' + win.min;
        if (m > hi) return '超出允许范围：最晚 ' + win.max;
        return null;
      };

      const save = async () => {
        // Mirror the server rule: two enabled triggers at the same minute would
        // both register, and the later one would just be ignored (IgnoreNew).
        const enabledTimes = slots.filter((s) => s.enabled).map((s) => s.time);
        const dupe = enabledTimes.find((t, i) => enabledTimes.indexOf(t) !== i);
        if (dupe) {
          setMsg(null);
          setErrs([dupe + ' 重复：两个启用的时段是同一时刻，删掉一个']);
          return;
        }
        setBusy(true);
        setMsg(null);
        setErrs([]);
        const { status, doc } = await api('schedule', { method: 'POST', body: { slots } });
        if (doc.ok) {
          // ok:true only means the file was written. The Windows task is a
          // separate step that can fail (permissions, task owned elsewhere) and
          // must not be reported as success.
          const reg = doc.applied || {};
          if (reg.ok === false) {
            setErrs(['时段已保存，但计划任务没有同步成功：' + (reg.message || '未知原因') + '。修好后点下面的按钮重试。']);
          } else {
            const regSlots = (doc.task && doc.task.task && doc.task.task.slots) || [];
            setMsg({
              cls: 'ok',
              text: '已保存' + (regSlots.length ? '，计划任务已注册：' + regSlots.join('、') : ''),
            });
          }
          props.onSaved();
        } else {
          setErrs(doc.errors || [doc.error || '保存失败（HTTP ' + status + '）']);
        }
        setBusy(false);
      };

      return h(
        'div',
        null,
        h(
          Card,
          null,
          h('h2', null, '更新时间设置', h('span', { className: 'hint' }, '保存后立即重注册计划任务 Quant-DailyUpdate')),
          h(
            'div',
            { className: 'sub', style: { marginBottom: 10 } },
            '每个时段都必须晚于 Tushare 当天发布数据的时间，否则会白跑一次并记一条“仍落后”。允许范围：',
          ),
          drift && drift.mismatch
            ? h(
                'div',
                { className: 'msg info' },
                h('div', null, '当前计划任务的时间与这里的设置不一致：任务实际 ' + ((drift.registered || []).join('、') || '未注册') + '，面板设置 ' + ((drift.expected || []).join('、') || '无') + '。'),
                h(
                  'div',
                  { className: 'row', style: { marginTop: 8 } },
                  h('button', { className: 'btn sm primary', onClick: save, disabled: busy }, '按当前设置重新注册任务'),
                ),
              )
            : null,
          h(
            'div',
            { className: 'row', style: { marginBottom: 14 } },
            Object.keys(windows).map((k) =>
              h(
                'div',
                { key: k, className: 'stat', style: { minWidth: 220 } },
                h('div', { className: 'k' }, (windows[k].label || k) + '：' + windows[k].min + '-' + windows[k].max),
                h('div', { className: 'sub', style: { marginTop: 4 } }, windows[k].vendor),
              ),
            ),
          ),
          slots.length
            ? slots.map((slot, i) => {
                const problem = check(slot);
                return h(
                  'div',
                  { key: i, className: 'slot' + (problem ? ' bad' : '') },
                  h(
                    'select',
                    { value: slot.kind, onChange: (e) => update(i, { kind: e.target.value }) },
                    h('option', { value: 'morning' }, '早间'),
                    h('option', { value: 'evening' }, '夜间'),
                  ),
                  h('input', { type: 'time', value: slot.time, onChange: (e) => update(i, { time: e.target.value }) }),
                  h(
                    'label',
                    { className: 'row', style: { gap: 6, fontSize: 12, color: '#8b93a3' } },
                    h('input', { type: 'checkbox', checked: slot.enabled !== false, onChange: (e) => update(i, { enabled: e.target.checked }) }),
                    '启用',
                  ),
                  problem ? h('span', { className: 'sub', style: { color: '#ffb4ae' } }, problem) : h('span', { className: 'badge' + (slot.enabled === false ? '' : ' ok') }, slot.enabled === false ? '已停用' : '在允许范围内'),
                  h('div', { style: { flex: 1 } }),
                  h('button', { className: 'btn sm danger', onClick: () => removeSlot(i) }, '删除'),
                );
              })
            : h('div', { className: 'empty' }, '还没有时段，添加一个'),
          h(
            'div',
            { className: 'row', style: { marginTop: 10 } },
            h('button', { className: 'btn ghost', onClick: () => addSlot('morning'), disabled: slots.length >= 4 }, '+ 早间时段'),
            h('button', { className: 'btn ghost', onClick: () => addSlot('evening'), disabled: slots.length >= 4 }, '+ 夜间时段'),
            h('div', { style: { flex: 1 } }),
            h('button', { className: 'btn primary', onClick: save, disabled: busy || slots.length === 0 }, busy ? '保存中…' : '保存并应用'),
          ),
          schedule && schedule.corrupt
            ? h(
                'div',
                { className: 'msg bad' },
                (schedule.note || '设置文件无法解析，已临时回退到默认时段') +
                  '（当前显示 ' +
                  (applied.map((s) => s.time).join('、') || '无') +
                  '）',
              )
            : null,
          msg ? h('div', { className: 'msg ' + msg.cls }, msg.text) : null,
          errs.length ? h('div', { className: 'msg bad' }, errs.map((e, i) => h('div', { key: i }, e))) : null,
        ),
        h(
          Card,
          null,
          h('h2', null, 'Windows 计划任务'),
          task && task.exists
            ? h(
                'div',
                { className: 'kv' },
                h('div', { className: 'k' }, '状态'),
                h('div', null, h('span', { className: 'badge ' + (task.enabled ? 'ok' : 'warn') }, h('i', { className: 'dot' }), task.state || '?')),
                h('div', { className: 'k' }, '下次运行'),
                h('div', { className: 'mono' }, task.nextRun || '—'),
                h('div', { className: 'k' }, '上次运行'),
                h('div', { className: 'mono' }, (task.lastRun || '—') + (task.lastResult ? '  ' + task.lastResult : '')),
                h('div', { className: 'k' }, '已注册时间'),
                h('div', { className: 'mono' }, (task.slots || []).join('  ') || '—'),
              )
            : h(
                'div',
                null,
                h('div', { className: 'msg info' }, '计划任务尚未注册。保存上面的时间即可创建 Quant-DailyUpdate（每天按所选时刻运行 daily_pipeline.ps1）。'),
              ),
          siblings.length
            ? h(
                'div',
                { style: { marginTop: 16 } },
                h(
                  'div',
                  { className: 'sub', style: { marginBottom: 6 } },
                  '同一台机器上还有 ' +
                    siblings.length +
                    ' 个量化任务（不由本插件管理，但它们也会跑同一套流水线，注意别和上面的时段撞车）',
                ),
                h(
                  'div',
                  { className: 'kv' },
                  siblings.map((s) =>
                    h(
                      'div',
                      { key: s.task, style: { display: 'contents' } },
                      h('div', { className: 'k' }, s.task),
                      h(
                        'div',
                        null,
                        h('span', { className: 'badge ' + (s.enabled ? 'warn' : '') }, s.state || '?'),
                        '  ' + ((s.slots || []).join('、') || '无定时'),
                        s.script ? '  ·  ' + s.script : '',
                      ),
                    ),
                  ),
                ),
              )
            : null,
          h(
            'div',
            { className: 'sub', style: { marginTop: 10 } },
            timer && timer.nextAt
              ? '插件内兜底定时器：下次 ' +
                fmtClock(timer.nextAt) +
                (timer.slotId ? '（' + timer.slotId + '）' : '') +
                '。到点若 10 分钟内没有流水线记录，会自己触发一次（电脑休眠/任务被禁用时仍能补上）。'
              : '插件内兜底定时器：当前没有可触发的时段（全部停用时会每 10 分钟重看一次设置）。',
          ),
        ),
        h(
          Card,
          null,
          h('h2', null, '立即执行'),
          h('div', { className: 'sub', style: { marginBottom: 10 } }, '手动刷新只补缺失的交易日，不等待 Tushare 发布；如果今天的数据还没出，会记一条“仍落后”。'),
          h(
            'div',
            { className: 'row' },
            h('button', { className: 'btn primary', onClick: () => props.onRefresh(false), disabled: props.state && props.state.running && props.state.running.refresh }, '立即更新数据'),
            h('button', { className: 'btn', onClick: () => props.onRefresh(true), disabled: props.state && props.state.running && props.state.running.refresh }, '干跑（只检查不写入）'),
          ),
        ),
      );
    }

    // ------------------------------------------------------------------ jobs

    const CHANNEL_TEXT = { panel: '面板流水线', task: '计划任务', extras: '面板附带', manual: '手动重建' };
    const CHANNEL_CLS = { panel: 'ok', task: 'acc', extras: '', manual: '' };
    const TASK_STATE_TEXT = { Ready: '就绪', Running: '运行中', Disabled: '已停用', Queued: '排队中', Unknown: '未知' };

    function jobBadge(channel) {
      return h('span', { className: 'badge ' + (CHANNEL_CLS[channel] || '') }, h('i', { className: 'dot' }), CHANNEL_TEXT[channel] || channel);
    }

    function jobLastText(lastRun) {
      if (!lastRun) return '还没有运行记录';
      const at = fmtClock(lastRun.at) || '未知时间';
      const code = lastRun.code == null ? '' : ' · 退出码 ' + lastRun.code;
      const tail = lastRun.summary ? ' · ' + lastRun.summary : '';
      return at + code + tail;
    }

    function JobsTab(props) {
      const jobs = (props && props.jobs) || [];
      const windows = (props && props.windows) || {};
      const [busy, setBusy] = React.useState({});
      const [draft, setDraft] = React.useState({});
      const [msg, setMsg] = React.useState(null);
      const [confirmKey, setConfirmKey] = React.useState(null);

      if (!jobs.length) {
        return h(Card, null, h('h2', null, '更新任务'), h('div', { className: 'empty' }, '暂时读不到任务列表'));
      }

      function mark(key, value) {
        setBusy((prev) => {
          const next = Object.assign({}, prev);
          if (value) next[key] = value;
          else delete next[key];
          return next;
        });
      }

      async function runJob(job, dryRun) {
        if (job.kind === 'script' && !dryRun && confirmKey !== job.key) {
          setConfirmKey(job.key);
          setMsg({ cls: 'warn', text: job.name + ' 会跑很久（可能几十分钟），再点一次“确认运行”才会开始。' });
          return;
        }
        setConfirmKey(null);
        mark(job.key, dryRun ? 'dry' : 'run');
        setMsg(null);
        const res = await api('jobs/run', { method: 'POST', body: { key: job.key, dryRun: !!dryRun } });
        mark(job.key, null);
        if (!res.doc || res.doc.ok === false) {
          setMsg({ cls: 'bad', text: (res.doc && res.doc.error) || '启动失败' });
          return;
        }
        setMsg({ cls: 'info', text: '已启动：' + job.name + (dryRun ? '（干跑）' : '') });
        if (props.onChanged) props.onChanged();
      }

      async function toggleJob(job, enabled) {
        mark(job.key, 'toggle');
        setMsg(null);
        const res = await api('jobs/toggle', { method: 'POST', body: { key: job.key, enabled } });
        mark(job.key, null);
        if (!res.doc || res.doc.ok === false) {
          setMsg({ cls: 'bad', text: (res.doc && res.doc.error) || '切换失败' });
          return;
        }
        setMsg({ cls: 'info', text: job.name + (enabled ? ' 已启用' : ' 已停用') });
        if (props.onChanged) props.onChanged();
      }

      async function saveTime(job) {
        const time = draft[job.key] || (job.schedule && job.schedule.time) || '';
        mark(job.key, 'time');
        setMsg(null);
        const res = await api('jobs/time', { method: 'POST', body: { key: job.key, time } });
        mark(job.key, null);
        if (!res.doc || res.doc.ok === false) {
          setMsg({ cls: 'bad', text: (res.doc && res.doc.error) || '改时间失败' });
          return;
        }
        setMsg({ cls: 'info', text: job.name + ' 的执行时间已改为 ' + time });
        if (props.onChanged) props.onChanged();
      }

      const rows = jobs.map((job) => {
        const t = job.taskState;
        const win = job.window || windows[job.key] || null;
        const isBusy = !!busy[job.key];
        const running = job.running;
        const canSchedule = job.kind === 'task';
        const head = h(
          'div',
          { className: 'row' },
          jobBadge(job.channel),
          h('span', { style: { fontWeight: 600, fontSize: 13 } }, job.name),
          running ? h('span', { className: 'badge acc' }, h('i', { className: 'dot' }), '正在运行') : null,
          t && t.exists ? h('span', { className: 'badge' }, (TASK_STATE_TEXT[t.state] || t.state) + (t.slots && t.slots.length ? ' · ' + t.slots.join(' / ') : '')) : null,
        );

        const info = [];
        info.push(h(Stat, { key: 'what', k: '更新内容', v: job.what }));
        if (t && t.exists) info.push(h(Stat, { key: 'next', k: '下次', v: t.nextRun || '—' }));
        if (canSchedule) info.push(h(Stat, { key: 'set', k: '面板时间', v: (job.schedule && job.schedule.time) || '—' }));
        if (job.kind === 'extras') info.push(h(Stat, { key: 'cad', k: '触发', v: job.how }));
        if (job.kind === 'script') info.push(h(Stat, { key: 'how', k: '方式', v: job.how }));

        const actions = [];
        actions.push(
          h(
            'button',
            {
              key: 'run',
              className: 'btn' + (job.kind === 'script' && confirmKey === job.key ? ' primary' : ''),
              disabled: isBusy || !!running,
              onClick: () => runJob(job, false),
            },
            confirmKey === job.key ? '确认运行' : '立即运行',
          ),
        );
        if (job.supportsDryRun) {
          actions.push(
            h('button', { key: 'dry', className: 'btn', disabled: isBusy || !!running, onClick: () => runJob(job, true) }, '干跑'),
          );
        }
        if (canSchedule) {
          actions.push(
            h(
              'button',
              { key: 'tg', className: 'btn', disabled: isBusy, onClick: () => toggleJob(job, !(job.schedule && job.schedule.enabled !== false)) },
              job.schedule && job.schedule.enabled !== false ? '停用' : '启用',
            ),
          );
          actions.push(
            h('input', {
              key: 'time',
              type: 'time',
              value: draft[job.key] || (job.schedule && job.schedule.time) || '',
              disabled: isBusy,
              onChange: (e) => setDraft((prev) => Object.assign({}, prev, { [job.key]: e.target.value })),
            }),
          );
          actions.push(
            h(
              'button',
              { key: 'save', className: 'btn', disabled: isBusy || (draft[job.key] || (job.schedule && job.schedule.time)) === (job.schedule && job.schedule.time), onClick: () => saveTime(job) },
              '改时间',
            ),
          );
        }
        if (job.kind === 'extras') {
          actions.push(h('span', { key: 'note', className: 'hint' }, '面板刷新时会自动跟着跑'));
        }
        if (job.kind === 'pipeline') {
          actions.push(h('span', { key: 'note', className: 'hint' }, '时段在“定时”页改'));
        }
        if (job.kind === 'script') {
          actions.push(h('span', { key: 'note', className: 'hint' }, '耗时较长，会二次确认'));
        }

        return h(
          Card,
          { key: job.key, className: 'jobcard' },
          head,
          h('div', { className: 'grid', style: { marginTop: 10 } }, info),
          h('div', { className: 'sub', style: { marginTop: 8 } }, '上次：' + jobLastText(job.lastRun)),
          win ? h('div', { className: 'hint', style: { marginTop: 4 } }, '允许时间 ' + win.min + '–' + win.max + '（' + win.note + '）') : null,
          h('div', { className: 'row', style: { marginTop: 10 } }, actions),
        );
      });

      return h(
        'div',
        null,
        h(
          Card,
          null,
          h('h2', null, '本机全部数据更新任务', h('span', { className: 'hint' }, '共 ' + jobs.length + ' 条')),
          h(
            'div',
            { className: 'sub' },
            '这里列出所有会写数据库或重建数据的任务：面板流水线、Windows 计划任务、面板附带的扩展库抓取，以及两个手动重建脚本。计划任务类可以在这里改时间、启停；手动重建需要二次确认。',
          ),
          msg ? h('div', { className: 'msg ' + msg.cls }, msg.text) : null,
        ),
        h('div', { className: 'grid', style: { marginTop: 12 } }, rows),
      );
    }

    // ----------------------------------------------------------------- panel

    function Panel() {
      const [tab, setTab] = React.useState('overview');
      const [state, setState] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [busy, setBusy] = React.useState(false);

      const running = !!(state && state.running && state.running.refresh);

      const load = React.useCallback(async (force) => {
        const { doc } = await api('state' + (force ? '?force=1' : ''));
        if (doc && doc.ok) {
          setState(doc);
          setErr(null);
        } else {
          setErr((doc && doc.error) || '加载失败');
        }
      }, []);

      React.useEffect(() => {
        load(false);
      }, [load]);

      React.useEffect(() => {
        const ms = running ? 4000 : 20000;
        const id = setInterval(() => load(false), ms);
        return () => clearInterval(id);
      }, [running, load]);

      const doRefresh = async (dryRun) => {
        setBusy(true);
        const { doc } = await api('refresh', { method: 'POST', body: { dryRun: !!dryRun } });
        if (!doc.ok) setErr(doc.error || '启动失败');
        // A forced probe would block for ~5 s while the pipeline just started;
        // the running flag is already set, so the 4 s poll picks it up instead.
        await load(false);
        setBusy(false);
      };

      const doRows = async () => {
        setBusy(true);
        const { doc } = await api('rows', { method: 'POST' });
        if (!doc.ok) setErr(doc.error || '行数统计启动失败');
        await load(false);
        setBusy(false);
      };

      const probe = state && state.probe;
      const dbs = (probe && probe.dbs) || [];
      const extra = (probe && probe.extra) || [];
      const dates = (probe && probe.recentDates) || [];
      const rowsDoc = (state && state.rows) || null;
      const rowsByKey = {};
      ((rowsDoc && rowsDoc.dbs) || []).forEach((d) => {
        rowsByKey[d.key] = d;
      });
      const rowsBusy = !!(rowsDoc && rowsDoc.running);

      let body = null;
      if (tab === 'overview') {
        body = h(
          'div',
          null,
          h(
            Card,
            null,
            h(
              'div',
              { className: 'spread' },
              h(
                'div',
                null,
                h('h2', { style: { margin: 0 } }, '总览', h('span', { className: 'hint' }, probe && probe.ok ? '探测耗时 ' + (probe.elapsedMs || 0) + 'ms · ' + fmtClock(probe.at) : '')),
                h(
                  'div',
                  { className: 'sub', style: { marginTop: 4 } },
                  probe && probe.ok
                    ? '目标交易日 ' + fmtDay(probe.target) + '（' + (probe.targetNote === 'before-16:00' ? '16:00 前，按前一交易日计' : '16:00 后，含当日') + '）· 日历 ' + (probe.calendar ? probe.calendar.source : '?') + ' · 共 ' + (probe.calendar ? probe.calendar.days : '?') + ' 个交易日' + (state && state.probeAgeS > 5 ? ' · 快照 ' + state.probeAgeS + 's 前' + (state.probeRefreshing ? '，后台刷新中' : '') : '')
                    : '探测失败，显示的是旧的解析结果',
                ),
              ),
              h(
                'div',
                { className: 'row' },
                h('button', { className: 'btn', onClick: () => load(true) }, '刷新状态'),
                h('button', { className: 'btn primary', onClick: () => doRefresh(false), disabled: busy || running }, running ? '更新中…' : '立即更新'),
              ),
            ),
            err ? h('div', { className: 'msg bad' }, err) : null,
            probe && probe.ok === false
              ? h(
                  'div',
                  { className: 'msg bad' },
                  '探测失败：' + (probe.error || '未知原因') + '。卡片与热力图可能来自上一次成功探测。',
                )
              : null,
            state && state.probeRefreshing
              ? h('div', { className: 'sub', style: { marginTop: 6 } }, '正在后台重新探测六个库……')
              : null,
            h(
              'div',
              { className: 'spread', style: { marginTop: 10 } },
              h(
                'div',
                { className: 'sub' },
                rowsDoc && rowsDoc.hasData
                  ? '行数统计于 ' + fmtClock(rowsDoc.at) + '（缓存 ' + Math.round((rowsDoc.ttlS || 0) / 3600) + ' 小时）'
                  : '还没统计过行数',
                rowsBusy ? ' · 统计中…' : '',
                rowsDoc && rowsDoc.hasData && rowsDoc.stale ? ' · 已过期，后台重新统计中' : '',
                rowsDoc && rowsDoc.error ? ' · 上次统计失败：' + (rowsDoc.error.message || '未知原因') : '',
              ),
              h(
                'button',
                { className: 'btn', onClick: doRows, disabled: busy || rowsBusy },
                rowsBusy ? '统计中…' : '重新统计行数',
              ),
            ),
          ),
          h(
            'div',
            { className: 'grid', style: { marginTop: 12 } },
            dbs.map((db) => h(DbCard, { key: db.key, db, rows: rowsByKey[db.key] })),
          ),
          h('div', { style: { marginTop: 12 } }, h(SchemaCard, { dbs, rows: rowsDoc })),
          h(ExtraCards, { extra, rowsByKey }),
          h(
            'div',
            { style: { marginTop: 12 } },
            h(
              Card,
              null,
              h('h2', null, '覆盖热力图', h('span', { className: 'hint' }, '最近 ' + dates.length + ' 个交易日 · 每行一张表')),
              dates.length ? h(Heatmap, { dates, tables: dbs.reduce((acc, db) => acc.concat((db.tables || []).filter((t) => t.exists).map((t) => Object.assign({ dbKey: db.key }, t))), []) }) : h('div', { className: 'empty' }, '暂无日期数据'),
            ),
          ),
          h('div', { style: { marginTop: 12 } }, h(RunPanel, { status: state && state.status, running: state && state.running && state.running.refresh })),
          h('div', { style: { marginTop: 12 } }, h(HistoryPanel, { runs: state && state.history })),
          h('div', { style: { marginTop: 12 } }, h(LogPanel, null)),
        );
      } else if (tab === 'audit') {
        body = h(AuditTab, { state });
      } else if (tab === 'jobs') {
        body = h(JobsTab, { jobs: state && state.jobs, windows: state && state.jobWindows, onChanged: () => load(true) });
      } else {
        body = h(ScheduleTab, { state, onSaved: () => load(true), onRefresh: doRefresh });
      }

      return h(
        'div',
        { className: 'qdb' },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h(
          'div',
          { className: 'head' },
          h(
            'div',
            { className: 'grow' },
            h('h1', null, '量化数据更新'),
            h(
              'div',
              { className: 'sub', style: { marginTop: 3 } },
              'local_kline.db · daily_basic.db · stk_limit.db · finance.db · event.db · ref.db — 自动更新、完整性核查与定时设置',
            ),
          ),
          running ? h('span', { className: 'badge acc' }, h('i', { className: 'dot' }), '更新进行中') : null,
          (function () {
            const drift = state && state.taskDrift;
            if (!drift || !drift.exists) {
              return h('span', { className: 'badge warn' }, h('i', { className: 'dot' }), '计划任务未注册');
            }
            if (drift.mismatch) {
              return h('span', { className: 'badge warn' }, h('i', { className: 'dot' }), '任务时间待同步');
            }
            return h('span', { className: 'badge ok' }, h('i', { className: 'dot' }), '计划任务已注册');
          })(),
        ),
        h(
          'div',
          { className: 'tabs' },
          [['overview', '总览'], ['jobs', '更新任务'], ['audit', '完整性'], ['schedule', '定时']].map(([key, text]) =>
            h('button', { key, className: 'tab' + (tab === key ? ' on' : ''), onClick: () => setTab(key) }, text),
          ),
        ),
        body,
      );
    }

    class Boundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }
      static getDerivedStateFromError(error) {
        return { error };
      }
      componentDidCatch(error) {
        try {
          console.error('[quant-db-refresh]', error);
        } catch (e) {
          /* ignore */
        }
      }
      render() {
        if (this.state.error) {
          return h(
            'div',
            { style: { padding: 24, color: '#ffb4ae', fontFamily: 'sans-serif' } },
            h('div', { style: { fontSize: 15, marginBottom: 8 } }, '数据更新面板出错了'),
            h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: 12 } }, String(this.state.error && this.state.error.message ? this.state.error.message : this.state.error)),
            h(
              'button',
              { style: { marginTop: 12, padding: '6px 12px' }, onClick: () => this.setState({ error: null }) },
              '重试',
            ),
          );
        }
        return this.props.children;
      }
    }

    function Guarded() {
      return h(Boundary, null, h(Panel, null));
    }

    function Icon(props) {
      const size = (props && props.size) || 18;
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        h('ellipse', { cx: 12, cy: 5.5, rx: 6.5, ry: 2.6 }),
        h('path', { d: 'M5.5 5.5v6.3c0 1.4 2.9 2.6 6.5 2.6s6.5-1.2 6.5-2.6V5.5' }),
        h('path', { d: 'M5.5 11.8v6.3c0 1.4 2.9 2.6 6.5 2.6 1.1 0 2.1-.1 3-.4' }),
        h('path', { d: 'M19.6 17.2a3.1 3.1 0 1 1-.9-2.2' }),
        h('path', { d: 'M19.8 12.6v3h-3' }),
      );
    }

    function apply(ctx) {
      try {
        ctx.inject(['locale'], (c) => {
          try {
            lang = (c.locale.getSnapshot() && c.locale.getSnapshot().active) || 'zh';
            c.on('locale/change', (s) => {
              lang = (s && s.active) || 'zh';
            });
          } catch (e) {
            /* ignore */
          }
        });
      } catch (e) {
        /* ignore */
      }

      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          {
            name: 'sidebar.panellist',
            id: PANEL,
            order: 11,
            label: () => LABEL[lang] || LABEL.zh,
          },
          Icon,
        ),
      );

      ctx.slots.inject('main', () =>
        ctx.slots.register(
          {
            name: 'main',
            key: PANEL,
          },
          Guarded,
        ),
      );
    }

    module.exports.isPlugin = true;
    module.exports.inject = ['slots'];
    module.exports.apply = apply;
    // Exposed for the offline render smoke test (no effect on the real client).
    module.exports.__internals = { Panel, AuditTab, ScheduleTab, JobsTab, jobBadge, jobLastText, CHANNEL_TEXT, DbCard, SchemaCard, ExtraCards, Card, Stat, Heatmap, RunPanel, HistoryPanel, phaseText, extText };
    return module.exports;
  },
});
