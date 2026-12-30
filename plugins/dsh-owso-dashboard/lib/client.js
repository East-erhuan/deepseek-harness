window.__ModuleLoader__.load({
  id: 'dsh-owso-dashboard',
  factory: (require) => {
    const module = { exports: {} }
    const React = require('react')
    const h = React.createElement

    const PANEL = 'owso'
    const API = '/owso/api/'
    const LABEL = { zh: 'owso 看板', en: 'owso Dashboard' }
    const POLL_MS = 120000

    // 与 market-dashboard/template.html 完全一致的深色配色
    const C = {
      bg: '#0a0c11',
      panel: '#12151d',
      panel2: '#161a24',
      line: '#232937',
      txt: '#e6e9ef',
      dim: '#8b93a3',
      dim2: '#5d6577',
      up: '#f0483e',
      up2: '#ff6b60',
      down: '#1fae7a',
      warn: '#e6a23c',
      info: '#4a9eff',
      gold: '#c9a227',
      out: '#2b6cb0',
    }

    let lang = 'zh'

    const TT = {
      zh: {
        refresh: '刷新数据',
        refreshing: '更新中…',
        open: '打开完整看板',
        loading: '正在读看板数据…',
        empty: '还没有看板快照',
        emptyHint: '跑一次更新就会生成 out/snapshot_<日期>.json，面板读数与完整看板同源。',
        failed: '读不到看板数据',
        retry: '重试',
        stale: '今日未更新',
        done: '更新完成',
        copyFailed: '更新失败',
        dataAsOf: '数据截至',
        generated: '生成于',
        position: '综合仓位',
        score: '状态分',
        upCount: '涨停',
        downCount: '跌停',
        broken: '炸板率',
        brokenShort: '炸板',
        strong: '最强',
        weak: '最弱',
      },
      en: {
        refresh: 'Refresh',
        refreshing: 'Updating…',
        open: 'Open full board',
        loading: 'Loading dashboard…',
        empty: 'No snapshot yet',
        emptyHint: 'Run an update to write out/snapshot_<date>.json.',
        failed: 'Cannot read dashboard',
        retry: 'Retry',
        stale: 'Not updated today',
        done: 'Updated',
        copyFailed: 'Update failed',
        dataAsOf: 'as of',
        generated: 'generated',
        position: 'position',
        score: 'score',
        upCount: 'up',
        downCount: 'down',
        broken: 'broken rate',
        brokenShort: 'broken',
        strong: 'Strongest',
        weak: 'Weakest',
      },
    }

    const t = (key) => (TT[lang] || TT.zh)[key] ?? (TT.zh[key] ?? key)

    // ------------------------------------------------------------------- css

    const CSS = `
.ow{height:100%;width:100%;background:#0a0c11;color:#e6e9ef;
 font-family:"PingFang SC","Microsoft YaHei",-apple-system,"Segoe UI",sans-serif;
 font-size:13px;-webkit-font-smoothing:antialiased;overflow-y:auto;overflow-x:hidden}
.ow *{box-sizing:border-box}
.ow .num{font-family:"SF Mono","Cascadia Mono",Consolas,monospace;font-variant-numeric:tabular-nums}
.ow .wrap{max-width:1680px;margin:0 auto;padding:16px 20px 40px}
.ow header{display:flex;align-items:flex-end;gap:22px;padding:10px 0 12px;
 border-bottom:1px solid #232937;margin-bottom:14px;flex-wrap:wrap;
 position:sticky;top:0;z-index:6;background:#0a0c11}
.ow h1{font-size:19px;font-weight:600;letter-spacing:.5px;line-height:1.35}
.ow h1 span{color:#5d6577;font-weight:400;font-size:12px;margin-left:10px;letter-spacing:0}
.ow .hdate{font-size:22px;font-weight:600;letter-spacing:1px;line-height:1.2}
.ow .hsub{color:#8b93a3;font-size:12px;line-height:1.7;margin-top:2px}
.ow .badge{margin-left:auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.ow .btn{appearance:none;border:1px solid #232937;background:#161a24;color:#e6e9ef;
 border-radius:5px;padding:5px 12px;font-size:12px;line-height:18px;cursor:pointer;
 font-family:inherit;white-space:nowrap;transition:border-color .12s,color .12s}
.ow .btn:hover{border-color:rgba(74,158,255,.55);color:#fff}
.ow .btn[disabled]{opacity:.5;cursor:default}
.ow .btn.primary{background:rgba(74,158,255,.14);border-color:rgba(74,158,255,.45);color:#9dc8ff}
.ow .btn.primary:hover{background:rgba(74,158,255,.22);color:#fff}
.ow .state{display:flex;align-items:center;gap:12px;padding:8px 18px;border-radius:6px;
 border:1px solid;background:rgba(255,255,255,.02)}
.ow .state .sn{font-size:20px;font-weight:700;letter-spacing:2px;line-height:1.2}
.ow .state .sp{font-size:16px;font-weight:600;line-height:1.2}
.ow .state .sl{font-size:11px;color:#8b93a3;line-height:1.5}
.ow .read{background:linear-gradient(90deg,rgba(74,158,255,.06),transparent);
 border-left:2px solid #4a9eff;padding:10px 14px;margin-bottom:14px;
 display:flex;flex-wrap:wrap;gap:6px 26px;font-size:12.5px;line-height:1.9}
.ow .read i{color:#5d6577;font-style:normal;margin-right:6px}
.ow .read b{font-weight:600}
.ow .read .warn{color:#e6a23c}.ow .read .up{color:#f0483e}
.ow .read .down{color:#1fae7a}.ow .read .red{color:#f0483e}.ow .read .grn{color:#1fae7a}
.ow .grid{display:grid;grid-template-columns:repeat(12,1fr);gap:12px}
.ow .grid.mt{margin-top:12px}
.ow .card{background:#12151d;border:1px solid #232937;border-radius:8px;
 padding:12px 14px;position:relative;min-width:0}
.ow .card h3{font-size:11.5px;font-weight:500;color:#8b93a3;letter-spacing:.6px;
 display:flex;align-items:center;gap:8px;margin-bottom:8px;min-height:16px}
.ow .card h3 em{font-style:normal;color:#5d6577;font-size:10.5px;font-weight:400}
.ow .card h3 .tag{margin-left:auto;font-size:10px;color:#5d6577;border:1px solid #232937;
 border-radius:3px;padding:1px 5px;white-space:nowrap;flex:0 0 auto}
.ow .kpi{grid-column:span 3}
.ow .kpi .v{font-size:23px;font-weight:600;letter-spacing:-.5px;line-height:1.25}
.ow .kpi .d{font-size:11.5px;margin-top:3px;color:#8b93a3}
.ow .kpi .s{font-size:10.5px;color:#5d6577;margin-top:5px;line-height:1.5}
.ow .red{color:#f0483e}.ow .grn{color:#1fae7a}.ow .gry{color:#8b93a3}
.ow .c-main{grid-column:span 12}.ow .c-half{grid-column:span 6}
.ow .c-third{grid-column:span 4}.ow .ind{grid-column:span 12}
.ow .plwrap{position:relative;width:100%}
.ow .ylab{position:absolute;right:100%;margin-right:6px;transform:translateY(-50%);
 font-size:10px;color:#5d6577;white-space:nowrap}
.ow .yrlab{position:absolute;left:100%;margin-left:6px;transform:translateY(-50%);
 font-size:10px;color:#5d6577;white-space:nowrap}
.ow .xlab{position:absolute;top:100%;margin-top:5px;transform:translateX(-50%);
 font-size:10px;color:#5d6577;white-space:nowrap}
.ow .legend{display:flex;gap:14px;font-size:10.5px;color:#5d6577;margin-top:6px;flex-wrap:wrap}
.ow .legend i{display:inline-block;width:8px;height:8px;border-radius:2px;
 margin-right:4px;vertical-align:middle}
.ow .indgrid{display:grid;grid-template-columns:repeat(8,1fr);gap:6px}
.ow .cell{border-radius:5px;padding:7px 8px;border:1px solid rgba(255,255,255,.05);
 transition:transform .12s,border-color .12s}
.ow .cell:hover{transform:translateY(-2px);border-color:rgba(255,255,255,.25)}
.ow .cell .n{font-size:11.5px;font-weight:600;display:flex;justify-content:space-between;gap:4px}
.ow .cell .r{font-size:15px;font-weight:600;margin-top:3px;letter-spacing:-.3px}
.ow .cell .m{font-size:9.5px;opacity:.72;margin-top:2px;display:flex;justify-content:space-between}
.ow .rb{margin:9px 0}
.ow .rb .t{display:flex;justify-content:space-between;font-size:11.5px;color:#8b93a3;
 margin-bottom:4px;gap:8px}
.ow .rb .t b{color:#e6e9ef;font-weight:600}
.ow .bar{height:5px;background:#1c2130;border-radius:3px;position:relative;overflow:hidden}
.ow .bar i{position:absolute;left:0;top:0;bottom:0;border-radius:3px}
.ow .secbar{grid-column:1/-1;display:flex;align-items:baseline;gap:9px;
 margin:2px 0 -4px;padding:4px 0 7px;border-bottom:1px solid #232937}
.ow .secbar .sbn{width:3px;height:13px;border-radius:2px;background:#c9a227;flex:0 0 3px;
 transform:translateY(2px)}
.ow .secbar .sbt{font-size:12px;font-weight:700;letter-spacing:.08em;color:#e6e9ef}
.ow .secbar .sbx{font-size:11px;color:#5d6577}
.ow .secbar .sbm{margin-left:auto;font-size:10.5px;color:#5d6577}
.ow .lstrip{display:flex;flex-wrap:wrap;align-items:baseline;gap:5px 16px;
 padding:0 0 9px;margin:0 0 10px;border-bottom:1px solid #232937}
.ow .lstrip .lsrow{display:flex;align-items:baseline;gap:6px;font-size:11px;min-width:0}
.ow .lstrip .lsb{font-weight:700;color:#f0483e;flex:0 0 auto}
.ow .lstrip .lsn{color:#5d6577;font-size:10px}
.ow .lstrip .lsnm{color:#8b93a3;font-size:10.5px;max-width:420px;overflow:hidden;
 text-overflow:ellipsis;white-space:nowrap}
.ow .secgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px 14px}
.ow .secblk{border:1px solid #232937;border-radius:8px;padding:7px 9px 8px;
 background:rgba(255,255,255,.015);min-width:0}
.ow .sechd{display:flex;align-items:baseline;gap:7px;margin-bottom:6px;min-width:0}
.ow .secrk{flex:0 0 15px;width:15px;height:15px;border-radius:4px;font-size:9.5px;
 font-weight:700;display:grid;place-items:center;background:#c9a227;color:#12151d}
.ow .secnm{font-size:12.5px;font-weight:700;color:#e6e9ef;white-space:nowrap}
.ow .secst{margin-left:auto;font-size:10px;color:#5d6577;white-space:nowrap}
.ow .secch{display:flex;flex-wrap:wrap;gap:4px 5px}
.ow .chip{display:inline-flex;align-items:baseline;gap:4px;font-size:10.5px;
 padding:1px 6px;border-radius:5px;border:1px solid;line-height:1.5;white-space:nowrap}
.ow .chip b{font-weight:600}
.ow .chip i{font-style:normal;font-size:9.5px;opacity:.75}
.ow .chip.b1{color:#9aa4b4;border-color:rgba(154,164,180,.28);background:rgba(154,164,180,.07)}
.ow .chip.b2{color:#f0a35e;border-color:rgba(240,163,94,.34);background:rgba(240,163,94,.09)}
.ow .chip.b3,.ow .chip.b4{color:#ff7b6b;border-color:rgba(255,123,107,.4);background:rgba(255,123,107,.12)}
.ow .chip.b5,.ow .chip.b6,.ow .chip.b7,.ow .chip.b8{color:#ffd166;border-color:rgba(255,209,102,.45);
 background:rgba(255,209,102,.13)}
@media (max-width:1180px){.ow .secgrid{grid-template-columns:1fr}}
.ow .lad{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.ow .lad .row{display:flex;align-items:center;gap:8px;font-size:11.5px}
.ow .lad .k{width:34px;color:#c9a227;font-weight:600;text-align:right;flex:0 0 34px}
.ow .lad .nm{color:#8b93a3;font-size:10.5px;flex:1;overflow:hidden;
 text-overflow:ellipsis;white-space:nowrap}
.ow .slist{display:grid;grid-template-columns:1fr 1fr;gap:3px 14px;margin-top:8px}
.ow .srow{display:flex;align-items:center;gap:6px;font-size:11px;min-width:0}
.ow .srow i{width:7px;height:7px;border-radius:50%;flex:0 0 7px}
.ow .srow .snm{color:#8b93a3;font-size:10.5px;flex:1;overflow:hidden;
 text-overflow:ellipsis;white-space:nowrap}
.ow .esrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;margin-bottom:6px}
.ow .esitem{display:flex;align-items:baseline;gap:6px}
.ow .esitem .eslab{font-size:10.5px;color:#5d6577}
.ow .esitem b{font-size:13.5px;font-weight:600;color:#e6e9ef}
.ow .esjudge{margin-left:auto;font-size:11px;padding:3px 9px;border-radius:4px;
 border:1px solid;background:rgba(255,255,255,.02)}
.ow .esgroups{display:flex;flex-direction:column;gap:5px;margin-top:10px}
.ow .esg{display:flex;align-items:center;gap:9px;font-size:11.5px}
.ow .esg .gn{flex:0 0 84px;color:#c8cdd8;display:flex;align-items:baseline;gap:4px}
.ow .esg .gn em{font-style:normal;font-size:9.5px;color:#5d6577}
.ow .esg .gv{flex:0 0 58px;text-align:right;color:#8b93a3;font-size:11px}
.ow .esg .gbar{position:relative;flex:1;height:9px;background:#1c2130;border-radius:3px}
.ow .esg .gbar i{position:absolute;left:0;top:0;bottom:0;border-radius:3px}
.ow .esg .gbar u{position:absolute;top:-2px;bottom:-2px;width:1px;background:rgba(240,72,62,.6);
 text-decoration:none}
.ow .esg .gr{flex:0 0 44px;text-align:right;font-weight:600}
.ow .esg .gspark{flex:0 0 74px;height:20px;display:flex;align-items:center}
.ow .esg .g5{flex:0 0 62px;text-align:right;color:#5d6577;font-size:10.5px}
.ow .foot{margin-top:18px;padding-top:12px;border-top:1px solid #232937;
 color:#5d6577;font-size:11px;line-height:1.9}
.ow .foot b{color:#8b93a3;font-weight:600}
.ow .note{margin-top:10px;font-size:11px;line-height:1.65;color:#5d6577;
 border-left:2px solid #e8a33d;padding:2px 0 2px 9px}
.ow .bars{display:flex;align-items:flex-end;gap:3px;width:100%}
.ow .bars .col{flex:1;display:flex;flex-direction:column;justify-content:flex-end;
 align-items:center;height:100%;min-width:0}
.ow .bars .col .b{width:70%;border-radius:2px 2px 0 0}
/* ---------- 近 7 日复盘 ---------- */
.ow .rot7{font-size:11px}
.ow .rot7h,.ow .rot7r{display:grid;grid-template-columns:62px repeat(7,1fr) 46px 34px;
 gap:3px;align-items:center}
.ow .rot7h{color:#5d6577;font-size:10px;padding-bottom:5px}
.ow .rot7r{padding:2px 0;border-top:1px solid rgba(35,41,55,.5)}
.ow .rot7 .rn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8b93a3}
.ow .rot7 .rd{text-align:center;border-radius:3px;padding:3px 0;font-size:10px;line-height:1.1}
.ow .rot7 .rc,.ow .rot7 .rz{text-align:right;font-size:10.5px}
.ow .rot7 .rz{color:#c9a227}
.ow .fl7{display:flex;flex-direction:column;gap:3px;font-size:11px}
.ow .fl7r{display:grid;grid-template-columns:62px 1fr 58px;gap:8px;align-items:center}
.ow .fl7 .fn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8b93a3}
.ow .fl7 .fb{position:relative;height:10px;background:rgba(28,33,48,.65);border-radius:2px}
.ow .fl7 .fb i{position:absolute;top:0;bottom:0;border-radius:2px;min-width:1px}
.ow .fl7 .fv{text-align:right}
.ow .zt7{display:flex;flex-direction:column;gap:5px;font-size:11px}
.ow .zt7r{display:grid;grid-template-columns:62px 1fr auto 32px;gap:8px;align-items:center}
.ow .zt7 .zn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8b93a3}
.ow .zt7 .zb{height:11px;background:rgba(28,33,48,.65);border-radius:2px;overflow:hidden}
.ow .zt7 .zb i{display:block;height:100%;border-radius:2px;
 background:linear-gradient(270deg,rgba(240,72,62,.92),rgba(240,72,62,.32))}
.ow .zt7 .zd{display:flex;gap:4px}
.ow .zt7 .zd b{display:inline-block;width:16px;text-align:center;font-size:9px;
 font-weight:400;color:#5d6577}
.ow .zt7 .zd b.on{color:#c9a227;background:rgba(201,162,39,.13);border-radius:2px}
.ow .zt7 .zv{text-align:right;color:#f0483e}
.ow .day7{font-size:11px}
.ow .day7h,.ow .day7r{display:grid;grid-template-columns:50px 44px 44px 46px 1fr;
 gap:6px;align-items:center}
.ow .day7h{color:#5d6577;font-size:10px;padding-bottom:5px}
.ow .day7r{padding:5px 0;border-top:1px solid rgba(35,41,55,.5)}
.ow .day7 .wide{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ow .day7 .wide em{font-style:normal;font-size:10.5px}
.ow .emo7{font-size:11px}
.ow .emo7r{display:grid;grid-template-columns:56px repeat(9,1fr);gap:6px;
 align-items:center;padding:5px 0;border-top:1px solid rgba(35,41,55,.5)}
.ow .emo7r span{text-align:right}
.ow .emo7r span:first-child{text-align:left;color:#8b93a3}
.ow .emo7h{border-top:0;color:#5d6577;font-size:10px;padding-bottom:6px}
.ow .th7{display:flex;flex-direction:column;gap:6px;font-size:11px}
.ow .th7r{display:grid;grid-template-columns:86px 1fr 96px;gap:9px;align-items:center}
.ow .th7 .tn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8b93a3}
.ow .th7 .tb{height:11px;background:rgba(28,33,48,.65);border-radius:2px;overflow:hidden}
.ow .th7 .tb i{display:block;height:100%;border-radius:2px;
 background:linear-gradient(270deg,rgba(240,72,62,.9),rgba(201,162,39,.5))}
.ow .th7 .tv{text-align:right;font-size:10.5px;color:#5d6577}
.ow .mf7{display:grid;grid-template-columns:1fr 1fr;gap:16px;font-size:11px}
.ow .mf7c{display:flex;flex-direction:column;gap:4px}
.ow .mf7t{font-size:10.5px;padding-bottom:3px;border-bottom:1px solid rgba(35,41,55,.6);margin-bottom:2px}
.ow .mf7r{display:grid;grid-template-columns:1fr 72px 48px;gap:6px;align-items:center}
.ow .mf7r .mn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e6e9ef}
.ow .mf7r span{text-align:right}
.ow .mf7r .mr{color:#8b93a3}
.ow .toast{font-size:11px;padding:6px 10px;border-radius:5px;margin-bottom:12px;
 display:inline-block;border:1px solid}
.ow .empty{display:flex;flex-direction:column;align-items:center;justify-content:center;
 height:100%;gap:12px;padding:40px;text-align:center}
/* ---------- 短线增强 · 同花顺 × 本地 ---------- */
.ow .stkpis{display:flex;flex-wrap:wrap;gap:5px 18px;align-items:baseline;margin:0 0 8px}
.ow .stkpi{display:flex;align-items:baseline;gap:5px;white-space:nowrap}
.ow .stkpi .l{font-size:10px;color:#5d6577}
.ow .stkpi .v{font-size:15px;font-weight:600;letter-spacing:-.2px}
.ow .stkpi .s{font-size:10px;color:#5d6577}
.ow .stscroll{overflow:auto;max-height:560px}
.ow table.sttbl{width:100%;border-collapse:collapse}
.ow .sttbl th{font-weight:400;font-size:10px;color:#5d6577;text-align:right;padding:3px 5px;
 border-bottom:1px solid #232937;white-space:nowrap}
.ow .sttbl td{font-size:10.8px;padding:3px 5px;text-align:right;
 border-bottom:1px solid rgba(35,41,55,.5);white-space:nowrap}
.ow .sttbl th:first-child,.ow .sttbl td:first-child{text-align:left}
.ow .sttbl tbody tr:hover{background:rgba(74,158,255,.06)}
.ow .sttbl .stleft{text-align:left}
.ow .sttbl .rs{max-width:460px;overflow:hidden;text-overflow:ellipsis;color:#8b93a3}
.ow .stb{display:inline-block;min-width:28px;text-align:center;font-size:10px;line-height:15px;
 padding:0 4px;border-radius:4px;border:1px solid;font-weight:600}
.ow .stb1{color:#9aa4b4;border-color:rgba(154,164,180,.3);background:rgba(154,164,180,.08)}
.ow .stb2{color:#f0a35e;border-color:rgba(240,163,94,.35);background:rgba(240,163,94,.1)}
.ow .stb3,.ow .stb4{color:#ff7b6b;border-color:rgba(255,123,107,.4);background:rgba(255,123,107,.12)}
.ow .stb5,.ow .stb6,.ow .stb7,.ow .stb8,.ow .stb9{color:#ffd166;border-color:rgba(255,209,102,.45);background:rgba(255,209,102,.13)}
.ow .stflag{font-style:normal;margin-left:4px;font-size:9px;color:#e6a23c;
 border:1px solid rgba(230,162,60,.4);border-radius:3px;padding:0 3px}
.ow .stsub{font-size:10.5px;color:#8b93a3;margin:9px 0 4px;letter-spacing:.3px}
.ow .stlad{display:flex;flex-direction:column}
.ow .stlv{border-top:1px solid rgba(35,41,55,.65);padding:5px 0 4px}
.ow .stlv:first-child{border-top:0}
.ow .stlvh{display:flex;align-items:center;gap:8px;font-size:11px}
.ow .stlvh b{font-weight:600}
.ow .stlvh em{font-style:normal;color:#5d6577;font-size:10px;margin-left:auto}
.ow .stnmline{font-size:10.5px;color:#8b93a3;line-height:1.7;margin-top:2px}
.ow .stlblist{display:flex;flex-direction:column;gap:4px}
.ow .stlbr{display:grid;grid-template-columns:34px 62px 1fr 52px;gap:6px;align-items:center;font-size:10.8px}
.ow .stlbr .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.ow .stlbr .rs{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#5d6577;font-size:10px}
.ow .stlbr .num{text-align:right;color:#8b93a3}
.ow .sthist{margin-top:8px;border-top:1px solid rgba(35,41,55,.65);padding-top:5px}
.ow .stspec{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
.ow .stsp{border:1px solid rgba(35,41,55,.7);border-radius:6px;padding:7px 9px;background:rgba(255,255,255,.015);min-width:0}
.ow .stsp .spn{font-size:10.5px;color:#8b93a3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ow .stsp .spv{font-size:17px;font-weight:600;letter-spacing:-.3px;margin-top:2px}
.ow .stsp .spr{font-size:10px;color:#5d6577;margin-top:1px}
.ow .stsp .spb{display:flex;align-items:flex-end;gap:2px;height:16px;margin-top:5px}
.ow .stsp .spb i{flex:1;border-radius:1px 1px 0 0;min-height:2px}
.ow .stlu{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:8px}
.ow .stlu .stlul{font-size:10px;color:#5d6577;margin-right:2px}
.ow .stluc{display:inline-flex;align-items:baseline;gap:4px;font-size:10.5px;padding:1px 6px;
 border:1px solid rgba(201,162,39,.3);border-radius:4px;color:#c8b36a;background:rgba(201,162,39,.07)}
.ow .stluc b{color:#ffd166;font-weight:600}
.ow .stldb{font-style:normal;font-size:9px;color:#c9a227;margin-left:4px;border:1px solid rgba(201,162,39,.35);
 border-radius:3px;padding:0 3px}
.ow .stnew{font-style:normal;font-size:9px;color:#4a9eff;margin-left:3px;border:1px solid rgba(74,158,255,.35);
 border-radius:3px;padding:0 2px}
.ow .stu{font-style:normal;font-size:9px;color:#f0483e;margin-left:3px}
.ow .std{font-style:normal;font-size:9px;color:#1fae7a;margin-left:3px}
.ow .stlhbcols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-top:10px}
.ow .stlbrow{display:flex;justify-content:space-between;gap:8px;font-size:10.8px;padding:2px 0;min-width:0}
.ow .stlbrow span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#8b93a3}
.ow .stlbrow span:last-child{flex:0 0 auto}
@media(max-width:1180px){.ow .stspec{grid-template-columns:repeat(2,minmax(0,1fr))}
 .ow .stlhbcols{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:1500px){.ow .indgrid{grid-template-columns:repeat(6,1fr)}}
@media(max-width:1180px){.ow .kpi{grid-column:span 4}
 .ow .c-half,.ow .c-third{grid-column:span 12}
 .ow .indgrid{grid-template-columns:repeat(4,1fr)}}
`

    // --------------------------------------------------------------- helpers

    const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

    function fmtBig(v, digits = 2) {
      if (!isNum(v)) return '—'
      if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(digits)}万亿`
      return `${v.toFixed(0)}亿`
    }

    function sgn(v, digits = 1) {
      if (!isNum(v)) return '—'
      return `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`
    }

    function pctText(v, digits = 1) {
      if (!isNum(v)) return '—'
      return `${(v * 100).toFixed(digits)}%`
    }

    function cssColor(tone) {
      if (tone === 'up' || tone === 'red') return C.up
      if (tone === 'down' || tone === 'grn') return C.down
      return C.dim
    }

    function md(date) {
      if (typeof date !== 'string' || date.length < 8) return date || ''
      return `${date.slice(4, 6)}/${date.slice(6, 8)}`
    }

    function niceDomain(lists, count) {
      let lo = Infinity
      let hi = -Infinity
      for (const arr of lists) {
        for (const v of arr || []) {
          if (!isNum(v)) continue
          if (v < lo) lo = v
          if (v > hi) hi = v
        }
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1, ticks: [0, 0.5, 1] }
      if (lo === hi) {
        const d = Math.abs(lo) * 0.05 || 1
        lo -= d
        hi += d
      }
      const span = hi - lo
      const raw = span / Math.max(1, count - 1)
      const mag = Math.pow(10, Math.floor(Math.log10(raw)))
      const norm = raw / mag
      const step0 = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
      let step = step0
      let ticks = []
      // 刻度按 1/2/5 递进，直到条数不超过想要的数量（避免两年级别时间轴把左轴挤满）
      for (let guard = 0; guard < 8; guard += 1) {
        const first = Math.floor(lo / step) * step
        const last = Math.ceil(hi / step) * step
        ticks = []
        for (let v = first; v <= last + step * 1e-9; v += step) ticks.push(Number(v.toFixed(10)))
        if (ticks.length <= Math.max(2, count)) break
        step *= 2
      }
      return { lo: ticks[0], hi: ticks[ticks.length - 1], ticks }
    }

    function runsOf(values) {
      const out = []
      let cur = null
      for (let i = 0; i < values.length; i += 1) {
        const v = values[i]
        if (isNum(v)) {
          if (!cur) {
            cur = []
            out.push(cur)
          }
          cur.push([i, v])
        } else {
          cur = null
        }
      }
      return out
    }

    const xAt = (i, n) => (n > 1 ? (i / (n - 1)) * 100 : 0)

    function linePath(run, n, yOf) {
      if (!run || run.length < 2) return ''
      return run
        .map(([i, v], k) => `${k ? 'L' : 'M'}${xAt(i, n).toFixed(2)},${yOf(v).toFixed(2)}`)
        .join(' ')
    }

    function areaPath(run, n, yOf, base = 100) {
      if (!run || run.length < 2) return ''
      const body = linePath(run, n, yOf)
      const first = run[0][0]
      const last = run[run.length - 1][0]
      return `${body} L${xAt(last, n).toFixed(2)},${base} L${xAt(first, n).toFixed(2)},${base} Z`
    }

    function xLabelsFor(dates, count, fmt) {
      const n = dates.length
      if (!n) return []
      const step = Math.max(1, Math.floor(n / count))
      const out = []
      for (let i = 0; i < n; i += step) out.push({ x: xAt(i, n), text: (fmt || md)(dates[i]) })
      return out
    }

    // 跨年时间轴用 年/月，避免两年多的横轴只看月日分不清年份
    const ym = (d) => (d && String(d).length >= 6 ? `${String(d).slice(2, 4)}/${String(d).slice(4, 6)}` : String(d))

    // ------------------------------------------------------------------ plot

    function Plot(props) {
      const { height, pad, y, right, xLabels, grid = true, axisLine = true, children } = props
      const kids = children == null ? [] : Array.isArray(children) ? children : [children]
      const [pt, pr, pb, pl] = pad || [18, 16, 26, 56]
      const pos = (v) => ((y.hi - v) / (y.hi - y.lo || 1)) * 100
      const rpos = (v) => (right ? ((right.hi - v) / (right.hi - right.lo || 1)) * 100 : 0)
      return h(
        'div',
        { className: 'plwrap', style: { height } },
        h(
          'div',
          { style: { position: 'absolute', left: pl, right: pr, top: pt, bottom: pb } },
          h(
            'svg',
            {
              viewBox: '0 0 100 100',
              preserveAspectRatio: 'none',
              style: { position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' },
            },
            ...(grid
              ? (y.ticks || []).map((v, i) =>
                  h('line', {
                    key: `g${i}`,
                    x1: 0,
                    x2: 100,
                    y1: pos(v),
                    y2: pos(v),
                    stroke: 'rgba(35,41,55,.55)',
                    strokeWidth: 1,
                    vectorEffect: 'non-scaling-stroke',
                  }),
                )
              : []),
            axisLine
              ? h('line', {
                  key: 'axis',
                  x1: 0,
                  x2: 100,
                  y1: 100,
                  y2: 100,
                  stroke: C.line,
                  strokeWidth: 1,
                  vectorEffect: 'non-scaling-stroke',
                })
              : null,
            ...kids,
          ),
          ...(y.ticks || []).map((v, i) =>
            h('div', { key: `yl${i}`, className: 'ylab', style: { top: `${pos(v)}%` } }, y.fmt ? y.fmt(v) : String(v)),
          ),
          ...(right
            ? (right.ticks || []).map((v, i) =>
                h(
                  'div',
                  { key: `yr${i}`, className: 'yrlab', style: { top: `${rpos(v)}%` } },
                  right.fmt ? right.fmt(v) : String(v),
                ),
              )
            : []),
          ...(xLabels || []).map((l, i) =>
            h('div', { key: `xl${i}`, className: 'xlab', style: { left: `${l.x}%` } }, l.text),
          ),
        ),
      )
    }

    function Card(props) {
      return h(
        'div',
        { className: `card ${props.span || 'c-half'}` },
        h(
          'h3',
          null,
          props.title,
          props.sub ? h('em', null, props.sub) : null,
          props.tag
            ? h(
                'span',
                { className: 'tag', style: props.tagColor ? { color: props.tagColor, borderColor: `${props.tagColor}66` } : undefined },
                props.tag,
              )
            : null,
        ),
        props.children,
      )
    }

    // -------------------------------------------------------------- section: head

    function Header(props) {
      const { d, busy, toast, onRefresh, onOpen } = props
      const s = d.state || {}
      const color = s.color || C.info
      return h(
        'header',
        null,
        h(
          'div',
          null,
          h('h1', null, LABEL[lang] || LABEL.zh, h('span', null, '0AMV 活筹 × 广度 × 结构')),
          h(
            'div',
            { className: 'hsub' },
            `${t('dataAsOf')} `,
            h('span', { className: 'num' }, d.date || '—'),
            `（${d.weekday || ''}）· ${t('generated')} `,
            h('span', { className: 'num' }, d.gen || '—'),
            d.stale ? h('span', { style: { color: C.warn, marginLeft: 8 } }, `· ${t('stale')}`) : null,
          ),
        ),
        h('div', { className: 'hdate num' }, md(d.date)),
        h(
          'div',
          { className: 'badge' },
          toast
            ? h(
                'span',
                {
                  className: 'toast',
                  style: {
                    marginBottom: 0,
                    color: toast.ok === false ? C.up : C.down,
                    background: toast.ok === false ? 'rgba(240,72,62,.10)' : 'rgba(31,174,122,.10)',
                    borderColor: toast.ok === false ? 'rgba(240,72,62,.35)' : 'rgba(31,174,122,.35)',
                  },
                },
                toast.ok === false
                  ? `${t('copyFailed')}${toast.error ? `：${toast.error}` : ''}`
                  : `${t('done')} · ${toast.seconds ?? '—'}s`,
              )
            : null,
          h('button', { type: 'button', className: 'btn', onClick: onRefresh, disabled: busy }, busy ? t('refreshing') : t('refresh')),
          h('button', { type: 'button', className: 'btn primary', onClick: onOpen }, t('open')),
          h(
            'div',
            { className: 'state', style: { borderColor: color, color, background: `${color}14` } },
            h('div', null, h('div', { className: 'sn' }, s.name || '—'), h('div', { className: 'sl' }, s.pos || '—')),
            h(
              'div',
              null,
              h('div', { className: 'sp num' }, s.score || '—'),
              h('div', { className: 'sl' }, t('position')),
            ),
          ),
        ),
      )
    }

    function ReadStrip(props) {
      const items = props.items || []
      if (!items.length) return null
      return h(
        'div',
        { className: 'read' },
        ...items.map((r, i) =>
          h('span', {
            key: i,
            dangerouslySetInnerHTML: { __html: `<i>·</i>${r}` },
          }),
        ),
      )
    }

    // ---------------------------------------------------------------- section: kpi

    function KpiGrid(props) {
      const items = props.items || []
      if (!items.length) return null
      return h(
        'div',
        { className: 'grid' },
        ...items.map((k, i) =>
          h(
            'div',
            { className: 'card kpi', key: i },
            h('h3', null, k.t, k.sub ? h('em', null, k.sub) : null),
            h('div', { className: `v num ${k.cls || ''}` }, k.v),
            h('div', { className: `d ${k.dcls || ''}` }, k.d || ''),
            h('div', { className: 's' }, k.s || ''),
          ),
        ),
      )
    }

    // ------------------------------------------------------------- section: charts

    // ------------------------------------------------------------- 蜡烛图零件

    function candlesOf(opts) {
      const open = opts.open || []
      const high = opts.high || []
      const low = opts.low || []
      const close = opts.close || []
      const n = opts.n
      const yOf = opts.yOf
      const step = n > 1 ? 100 / (n - 1) : 100
      const w = Math.max(step * (opts.barRatio || 0.62), 0.16)
      const out = []
      for (let i = 0; i < n; i += 1) {
        const o = open[i]
        const c = close[i]
        if (!isNum(o) || !isNum(c)) continue
        const up = c >= o
        const col = up ? C.up : C.down
        const x = xAt(i, n)
        if (isNum(high[i]) && isNum(low[i]) && high[i] !== low[i]) {
          out.push(
            h('line', {
              key: `w${i}`,
              x1: x,
              x2: x,
              y1: yOf(high[i]),
              y2: yOf(low[i]),
              stroke: col,
              strokeWidth: 1,
              vectorEffect: 'non-scaling-stroke',
            }),
          )
        }
        const top = yOf(Math.max(o, c))
        const band = yOf(Math.min(o, c)) - top
        out.push(
          h('rect', { key: `b${i}`, x: x - w / 2, y: top, width: w, height: Math.max(band, 0.55), fill: col }),
        )
      }
      return out
    }

    // 异动标记：单日涨跌幅越过阈值时在高/低点外画一个金色小三角
    function flagMarks(flags, high, low, yOf, n, key) {
      const out = []
      const s = Math.max(100 / Math.max(n - 1, 1) / 2, 0.42)
      flags.forEach((f) => {
        const base = f.dir > 0 ? yOf(high[f.i]) - 0.5 : yOf(low[f.i]) + 0.5
        const d =
          f.dir > 0
            ? `M${(xAt(f.i, n) - s).toFixed(2)},${base.toFixed(2)} L${(xAt(f.i, n) + s).toFixed(2)},${base.toFixed(2)} L${xAt(f.i, n).toFixed(2)},${(base - 1.5).toFixed(2)} Z`
            : `M${(xAt(f.i, n) - s).toFixed(2)},${base.toFixed(2)} L${(xAt(f.i, n) + s).toFixed(2)},${base.toFixed(2)} L${xAt(f.i, n).toFixed(2)},${(base + 1.5).toFixed(2)} Z`
        out.push(h('path', { key: `${key}${f.i}`, d, fill: C.gold }))
      })
      return out
    }

    function pctSeries(v) {
      return v.map((x, i) => (i > 0 && isNum(v[i - 1]) && v[i - 1] ? (x / v[i - 1] - 1) * 100 : null))
    }

    // ------------------------------------------------------- 卡：上证指数日K

    const lastN = (arr, count) =>
      Array.isArray(arr) ? arr.slice(Math.max(0, arr.length - count)) : []

    function KlineChart(props) {
      const zoom = props.zoom || 0
      const src = props.kline || null
      if (!src || !Array.isArray(src.c) || !src.c.length) return null
      const k = zoom
        ? {
            d: lastN(src.d, zoom),
            o: lastN(src.o, zoom),
            h: lastN(src.h, zoom),
            l: lastN(src.l, zoom),
            c: lastN(src.c, zoom),
            amt: lastN(src.amt, zoom),
            ma20: lastN(src.ma20, zoom),
          }
        : src
      const n = k.c.length
      const dom = niceDomain([k.h, k.l, k.ma20], zoom ? 5 : 6)
      const yOf = (x) => ((dom.hi - x) / (dom.hi - dom.lo || 1)) * 100
      const amt = k.amt || []
      const amtTop = Math.max(1, ...amt.filter(isNum))
      const last = k.c[n - 1]
      const prev = n > 1 && isNum(k.c[n - 2]) ? k.c[n - 2] : last
      const chg = prev ? (last / prev - 1) * 100 : 0
      const maRun = runsOf(k.ma20 || [])
      const lastAmt = amt[n - 1]

      return h(
        Card,
        {
          span: 'c-main',
          title: zoom ? `上证指数 · 近 ${zoom} 日` : '上证指数',
          sub: zoom ? '日K 放大 · 成交额（亿元）' : '日K · 成交额（亿元）· 自 2024-09-24',
          tag: `${last.toFixed(2)}  ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`,
          tagColor: chg >= 0 ? C.up : C.down,
        },
        h(
          Plot,
          {
            height: zoom ? 178 : 236,
            pad: [16, 58, 4, 56],
            y: { lo: dom.lo, hi: dom.hi, ticks: dom.ticks, fmt: (x) => x.toFixed(0) },
            xLabels: [],
          },
          ...candlesOf({ open: k.o, high: k.h, low: k.l, close: k.c, n, yOf }),
          ...maRun.map((r, i) =>
            h('path', {
              key: `kma${i}`,
              d: linePath(r, n, yOf),
              fill: 'none',
              stroke: C.warn,
              strokeWidth: 1,
              strokeDasharray: '4 3',
              vectorEffect: 'non-scaling-stroke',
            }),
          ),
        ),
        h(
          Plot,
          {
            height: zoom ? 54 : 74,
            pad: [2, 58, zoom ? 20 : 24, 56],
            y: { lo: 0, hi: amtTop, ticks: [], fmt: (x) => String(x) },
            axisLine: false,
            grid: false,
            xLabels: xLabelsFor(k.d || [], zoom ? 6 : 10, zoom ? md : ym),
          },
          ...(k.amt || []).map((a, i) => {
            if (!isNum(a)) return null
            const up = isNum(k.c[i]) && isNum(k.c[i - 1]) ? k.c[i] >= k.c[i - 1] : true
            const step = n > 1 ? 100 / (n - 1) : 100
            const w = Math.max(step * 0.62, 0.16)
            const y = 100 - (a / amtTop) * 100
            return h('rect', {
              key: `amt${i}`,
              x: xAt(i, n) - w / 2,
              y,
              width: w,
              height: Math.max(100 - y, 0.4),
              fill: up ? 'rgba(240,72,62,.55)' : 'rgba(31,174,122,.5)',
            })
          }),
        ),
        h(
          'div',
          { className: 'legend' },
          h('span', null, h('i', { style: { background: C.up } }), '阳线（收涨）'),
          h('span', null, h('i', { style: { background: C.down } }), '阴线（收跌）'),
          h('span', null, h('i', { style: { background: C.warn } }), 'MA20'),
          h('span', null, h('i', { style: { background: 'rgba(240,72,62,.55)' } }), '成交额（下方柱）'),
        ),
        h(
          'div',
          { className: 'note' },
          (zoom ? `近 ${n} 个交易日；` : `自 2024-09-24 起 ${n} 个交易日；`) +
            `最新 ${last.toFixed(2)}，MA20 ` +
            `${isNum(k.ma20?.[n - 1]) ? k.ma20[n - 1].toFixed(2) : '—'}，成交额 ` +
            `${isNum(lastAmt) ? `${lastAmt.toFixed(0)} 亿` : '—'}。`,
        ),
      )
    }

    // --------------------------------------------------- 卡：0AMV 活跃市值日K

    function AmvChart(props) {
      const zoom = props.zoom || 0
      const src = props.amv || {}
      const a = zoom
        ? {
            ...src,
            d: lastN(src.d, zoom),
            v: lastN(src.v, zoom),
            ma13: lastN(src.ma13, zoom),
            eq: lastN(src.eq, zoom),
            above: lastN(src.above, zoom),
          }
        : src
      const v = a.v || []
      const n = v.length
      if (!n) return null

      // 指南针原版形态：以昨收为开盘、今收为收盘画蜡烛，没有上下影
      const open = v.map((x, i) => (i > 0 && isNum(v[i - 1]) ? v[i - 1] : x))
      const close = v
      const high = v.map((x, i) => Math.max(open[i], x))
      const low = v.map((x, i) => Math.min(open[i], x))

      const ma = a.ma13 || []
      const dom = niceDomain([v, ma], 6)
      const rDom = niceDomain([a.eq], 5)
      const yOf = (x) => ((dom.hi - x) / (dom.hi - dom.lo || 1)) * 100
      const rY = (x) => ((rDom.hi - x) / (rDom.hi - rDom.lo || 1)) * 100

      const pcts = pctSeries(v)
      const BIG_UP = 4
      const BIG_DN = -2
      const ups = []
      const dns = []
      pcts.forEach((p, i) => {
        if (p == null) return
        if (p >= BIG_UP) ups.push({ i, p, dir: 1 })
        if (p <= BIG_DN) dns.push({ i, p, dir: -1 })
      })

      const maRun = runsOf(ma)
      const eqRun = runsOf(a.eq || [])
      const lastPct = pcts[n - 1]
      const recent = [...ups, ...dns].sort((x, y) => y.i - x.i).slice(0, 4)
      const fd = (x) => `${String(x).slice(4, 6)}/${String(x).slice(6, 8)}`

      return h(
        Card,
        {
          span: 'c-main',
          title: zoom ? `0AMV 活跃市值 · 近 ${zoom} 日` : '0AMV 活跃市值',
          sub: zoom ? '指南针活筹口径 · 日K蜡烛（放大）' : '指南针活筹口径 · 日K蜡烛 · 自 2024-09-24',
          tag: a.tag || '',
          tagColor: Boolean(a.lastAbove) ? C.up : C.out,
        },
        h(
          Plot,
          {
            height: zoom ? 250 : 340,
            pad: [18, 58, zoom ? 26 : 30, 56],
            y: { lo: dom.lo, hi: dom.hi, ticks: dom.ticks, fmt: (x) => `${(x / 10000).toFixed(1)}万亿` },
            right: { lo: rDom.lo, hi: rDom.hi, ticks: rDom.ticks, fmt: (x) => x.toFixed(0) },
            xLabels: xLabelsFor(a.d || [], zoom ? 6 : 10, zoom ? md : ym),
          },
          ...eqRun.map((r, i) =>
            h('path', {
              key: `eq${i}`,
              d: linePath(r, n, rY),
              fill: 'none',
              stroke: 'rgba(139,147,163,.35)',
              strokeWidth: 1,
              vectorEffect: 'non-scaling-stroke',
            }),
          ),
          ...candlesOf({ open, high, low, close, n, yOf }),
          ...maRun.map((r, i) =>
            h('path', {
              key: `ma${i}`,
              d: linePath(r, n, yOf),
              fill: 'none',
              stroke: C.warn,
              strokeWidth: 1,
              strokeDasharray: '4 3',
              vectorEffect: 'non-scaling-stroke',
            }),
          ),
          ...flagMarks(ups, high, low, yOf, n, 'up'),
          ...flagMarks(dns, high, low, yOf, n, 'dn'),
        ),
        h(
          'div',
          { className: 'legend' },
          h('span', null, h('i', { style: { background: C.up } }), '红烛（当日活筹增加）'),
          h('span', null, h('i', { style: { background: C.down } }), '绿烛（当日活筹减少）'),
          h('span', null, h('i', { style: { background: C.gold } }), `金三角：单日 ≥+${BIG_UP}% / ≤${BIG_DN}%`),
          h('span', null, h('i', { style: { background: C.warn } }), 'MA13'),
          h('span', null, h('i', { style: { background: '#8b93a3' } }), '全A等权（右轴）'),
        ),
        h(
          'div',
          { className: 'note' },
          `活筹 ${fmtBig(v[n - 1])}，当日 ${isNum(lastPct) ? `${lastPct >= 0 ? '+' : ''}${lastPct.toFixed(2)}%` : '—'}，` +
            `MA13 ${isNum(ma[n - 1]) ? fmtBig(ma[n - 1]) : '—'}（差值 ` +
            `${isNum(ma[n - 1]) ? `${(((v[n - 1] - ma[n - 1]) / ma[n - 1]) * 100).toFixed(1)}%` : '—'}）；` +
            `${zoom ? `近 ${n} 个交易日` : '区间内'} ≥+${BIG_UP}% ${ups.length} 次、≤${BIG_DN}% ${dns.length} 次` +
            (recent.length
              ? `；最近：${recent.map((r) => `${fd((a.d || [])[r.i])} ${r.p >= 0 ? '+' : ''}${r.p.toFixed(1)}%`).join('、')}`
              : ''),
        ),
      )
    }

    function BreadthChart(props) {
      const b = props.breadth || {}
      const v = b.v || []
      const n = v.length
      if (!n) return null
      const dom = { lo: 0, hi: 1, ticks: [0, 0.25, 0.5, 0.75, 1] }
      const yOf = (x) => (1 - x) * 100
      const last = (() => {
        for (let i = n - 1; i >= 0; i -= 1) if (isNum(v[i])) return v[i]
        return null
      })()
      const tone = last == null ? C.dim : last >= 0.55 ? C.up : last >= 0.35 ? C.warn : C.down
      return h(
        Card,
        {
          title: '市场广度',
          sub: '站上 MA20 的个股占比',
          tag: '35% / 55% 分界',
          tagColor: tone,
        },
        h(
          Plot,
          {
            height: 206,
            pad: [14, 16, 26, 44],
            y: { ...dom, fmt: (x) => `${(x * 100).toFixed(0)}%` },
            xLabels: xLabelsFor(b.d || [], 6),
          },
          h(
            'defs',
            { key: 'defs' },
            h(
              'linearGradient',
              { id: 'owsoBreadthFill', x1: 0, y1: 0, x2: 0, y2: 1 },
              h('stop', { offset: 0, stopColor: 'rgba(74,158,255,.28)' }),
              h('stop', { offset: 1, stopColor: 'rgba(74,158,255,0)' }),
            ),
          ),
          h('line', {
            key: 'm55',
            x1: 0,
            x2: 100,
            y1: yOf(0.55),
            y2: yOf(0.55),
            stroke: 'rgba(240,72,62,.45)',
            strokeWidth: 1,
            strokeDasharray: '4 3',
            vectorEffect: 'non-scaling-stroke',
          }),
          h('line', {
            key: 'm35',
            x1: 0,
            x2: 100,
            y1: yOf(0.35),
            y2: yOf(0.35),
            stroke: 'rgba(31,174,122,.45)',
            strokeWidth: 1,
            strokeDasharray: '4 3',
            vectorEffect: 'non-scaling-stroke',
          }),
          ...runsOf(v).map((r, i) => h('path', { key: `a${i}`, d: areaPath(r, n, yOf), fill: 'url(#owsoBreadthFill)' })),
          ...runsOf(v).map((r, i) =>
            h('path', {
              key: `l${i}`,
              d: linePath(r, n, yOf),
              fill: 'none',
              stroke: C.info,
              strokeWidth: 1.6,
              vectorEffect: 'non-scaling-stroke',
            }),
          ),
        ),
        h(
          'div',
          { className: 'legend' },
          h('span', null, h('i', { style: { background: C.info } }), `站上 MA20 ${last == null ? '—' : pctText(last)}`),
          h('span', null, h('i', { style: { background: 'rgba(240,72,62,.6)' } }), '≥55% 广度强'),
          h('span', null, h('i', { style: { background: 'rgba(31,174,122,.6)' } }), '≤35% 广度弱'),
        ),
      )
    }

    function DistChart(props) {
      const d = props.dist || {}
      const vals = d.vals || []
      if (!vals.length) return null
      const max = Math.max(...vals.filter(isNum), 1)
      const total = vals.reduce((a, b) => a + (isNum(b) ? b : 0), 0)
      return h(
        Card,
        { title: '今日涨跌分布', sub: '个股涨跌幅直方图', tag: `全 A ${total} 只` },
        h(
          'div',
          { style: { height: 206, display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4 } },
          h(
            'div',
            { style: { flex: 1, display: 'flex', alignItems: 'flex-end', gap: 3 } },
            ...vals.map((v, i) =>
              h(
                'div',
                {
                  key: i,
                  style: { flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', height: '100%' },
                  title: `${d.labels?.[i] || ''}：${v} 只`,
                },
                h('span', { className: 'num', style: { fontSize: 9, color: C.dim2, marginBottom: 2 } }, v >= max * 0.06 ? v : ''),
                h('div', {
                  style: {
                    width: '70%',
                    height: `${Math.max(1, (v / max) * 100)}%`,
                    background: d.colors?.[i] || C.dim,
                    borderRadius: '2px 2px 0 0',
                  },
                }),
              ),
            ),
          ),
          h(
            'div',
            { style: { display: 'flex', gap: 3, borderTop: `1px solid ${C.line}`, paddingTop: 4 } },
            ...vals.map((v, i) =>
              h(
                'div',
                {
                  key: i,
                  className: 'num',
                  style: { flex: 1, textAlign: 'center', fontSize: 9, color: C.dim2, whiteSpace: 'nowrap', overflow: 'hidden' },
                },
                (d.labels?.[i] || '').replace('~', '/'),
              ),
            ),
          ),
        ),
      )
    }

    function LadderCard(props) {
      const L = props.lim
      const old = props.limit || {}
      const hhmm = (m) =>
        m == null || !isNum(m) ? '—' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
      const ladder = ((L && L.ladder) || []).filter((x) => x.n > 0)
      const secs = (L && L.sectors) || []

      if (!L || !secs.length) {
        // 兜底：lim 缺失时退回旧的连板结构条
        const lad = (old.ladder || []).filter((x) => x.n > 0)
        const max = Math.max(1, ...lad.map((x) => x.n))
        return h(
          Card,
          { span: 'c-third', title: t('ladder'), sub: t('struct'), tag: `${t('upCount')} ${old.up ?? '—'} / ${t('downCount')} ${old.down ?? '—'}` },
          lad.map((x, i) =>
            h(
              'div',
              { key: i, className: 'row' },
              h('span', { className: 'k' }, `${x.s}板`),
              h('span', { className: 'nm' }, (x.names || []).join(' · ') || '—'),
              h('span', { className: 'num' }, x.n),
              h('div', { style: { height: 3, width: `${Math.max(4, (x.n / max) * 100)}%`, background: C.up, borderRadius: 2 } }),
            ),
          ),
        )
      }

      const sealTxt = L.seal == null ? '' : ` · 封板率 ${(L.seal * 100).toFixed(0)}%`
      const allUp = isNum(old.up) ? old.up : null
      const stGap = isNum(L.up) && allUp != null ? allUp - L.up : null
      return h(
        Card,
        {
          span: 'c-main',
          title: '涨停梯队 · 板块 × 连板',
          sub: '非ST涨停按申万一级归类（limit_list_d / 开盘啦口径），强度 = 最高板×10 + 二板以上×4 + 涨停数×3 − 平均炸板×2',
          tag: `非ST涨停 ${L.up} · 炸板 ${L.broken} · 最高 ${L.maxb}板${sealTxt}`,
        },
        h(
          'div',
          { className: 'lstrip' },
          ...ladder.map((x, i) =>
            h(
              'div',
              { className: 'lsrow', key: i },
              h('span', { className: 'lsb' }, `${x.b}板`),
              h('span', { className: 'lsn' }, `${x.n}`),
              h(
                'span',
                { className: 'lsnm' },
                ((x.names || []).slice(0, 6).join(' · ') || '—') + (x.n > Math.min(6, (x.names || []).length) ? ` · +${x.n - Math.min(6, (x.names || []).length)}` : ''),
              ),
            ),
          ),
        ),
        h(
          'div',
          { className: 'secgrid' },
          ...secs.map((s, i) =>
            h(
              'div',
              { className: 'secblk', key: i },
              h(
                'div',
                { className: 'sechd' },
                h('span', { className: 'secrk' }, `${i + 1}`),
                h('span', { className: 'secnm' }, s.name),
                h(
                  'span',
                  { className: 'secst' },
                  `${s.n}涨停 · 最高${s.maxb}板 · 二板${s.nb2} · 首封${hhmm(s.first)}`,
                ),
              ),
              h(
                'div',
                { className: 'secch' },
                ...(s.stocks || []).map((k, j) =>
                  h(
                    `span`,
                    {
                      key: j,
                      className: `chip b${Math.min(8, Math.max(1, k.b || 1))}`,
                      title: [k.i, k.s, k.o ? `炸板${k.o}次` : '', k.a != null ? `${k.a}亿` : '']
                        .filter(Boolean)
                        .join(' · '),
                    },
                    h('b', null, k.n),
                    h('i', null, `${k.b}板`),
                  ),
                ),
              ),
            ),
          ),
        ),
        stGap != null && stGap > 0
          ? h(
              'div',
              { className: 'note' },
              `口径：本卡只用不含 ST 的涨停明细，所以榜单、炸板数和封板率都是非ST口径；`
                + `上方 KPI 涨停 ${allUp} 含 ST，差额 ${stGap} 只，两者不要直接对比。`,
            )
          : null,
      )
    }

    function arc(cx, cy, r, a0, a1) {
      const p = (deg) => {
        const rad = (deg * Math.PI) / 180
        return [cx + r * Math.cos(rad), cy - r * Math.sin(rad)]
      }
      const [x0, y0] = p(a0)
      const [x1, y1] = p(a1)
      const large = Math.abs(a0 - a1) > 180 ? 1 : 0
      return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`
    }

    function MoodCard(props) {
      const lim = props.limit || {}
      const touched = lim.touched || 0
      const rate = touched ? (lim.broken || 0) / touched : 0
      const tone = rate > 0.45 ? C.up : rate > 0.25 ? C.warn : C.down
      const a = (v) => 200 - 220 * Math.max(0, Math.min(1, v))
      return h(
        Card,
        { span: 'c-half', title: '情绪温度', sub: '涨跌停 / 炸板', tag: `${t('brokenShort')} ${(rate * 100).toFixed(0)}%` },
        h(
          'div',
          { style: { display: 'flex', justifyContent: 'center' } },
          h(
            'svg',
            {
              viewBox: '0 0 200 146',
              preserveAspectRatio: 'xMidYMid meet',
              style: { width: '100%', maxWidth: 360, height: 186, display: 'block' },
            },
            h('path', { d: arc(100, 94, 66, 200, 150), fill: 'none', stroke: 'rgba(31,174,122,.28)', strokeWidth: 9 }),
            h('path', { d: arc(100, 94, 66, 150, 95), fill: 'none', stroke: 'rgba(230,162,60,.28)', strokeWidth: 9 }),
            h('path', { d: arc(100, 94, 66, 95, -20), fill: 'none', stroke: 'rgba(240,72,62,.28)', strokeWidth: 9 }),
            h('path', { d: arc(100, 94, 66, 200, a(rate)), fill: 'none', stroke: tone, strokeWidth: 9 }),
            h('text', { x: 100, y: 86, textAnchor: 'middle', fill: tone, fontSize: 26, fontWeight: 600, fontFamily: '"SF Mono",Consolas,monospace' }, `${(rate * 100).toFixed(0)}%`),
            h('text', { x: 100, y: 104, textAnchor: 'middle', fill: C.dim2, fontSize: 10 }, t('broken')),
            h('text', { x: 14, y: 138, textAnchor: 'start', fill: C.dim2, fontSize: 10 }, `涨停 ${lim.up ?? '—'}`),
            h('text', { x: 186, y: 138, textAnchor: 'end', fill: C.dim2, fontSize: 10 }, `跌停 ${lim.down ?? '—'}`),
            h('text', { x: 100, y: 22, textAnchor: 'middle', fill: C.dim2, fontSize: 10 }, `触及涨停 ${touched} · 炸板 ${lim.broken ?? '—'}`),
          ),
        ),
      )
    }

    function StyleCard(props) {
      const items = props.style || []
      if (!items.length) return null
      const maxAbs =
        Math.max(1, ...items.reduce((acc, q) => acc.concat([Math.abs(q.x || 0), Math.abs(q.y || 0)]), [])) * 1.25
      const cx = 150
      const cy = 92
      const sx = 118 / maxAbs
      const sy = 66 / maxAbs
      return h(
        Card,
        { span: 'c-half', title: '风格四象限', sub: '横 20 日 · 纵 60 日（原点是相对强弱分界）' },
        h(
          'svg',
          {
            viewBox: '0 0 300 200',
            preserveAspectRatio: 'xMidYMid meet',
            style: { width: '100%', height: 150, display: 'block' },
          },
          h('line', { x1: 20, x2: 280, y1: cy, y2: cy, stroke: C.line, strokeWidth: 1 }),
          h('line', { x1: cx, x2: cx, y1: 12, y2: 172, stroke: C.line, strokeWidth: 1 }),
          ...items.map((q, i) => {
            const px = cx + (q.x || 0) * sx
            const py = cy - (q.y || 0) * sy
            const tone = (q.r20 || 0) >= 0 ? C.up : C.down
            return h(
              'g',
              { key: i },
              h('circle', { cx: px, cy: py, r: 4.5, fill: tone, opacity: 0.95 }),
              h(
                'text',
                {
                  x: px + (px > cx ? 8 : -8),
                  y: py + 3.5,
                  textAnchor: px > cx ? 'start' : 'end',
                  fill: C.dim,
                  fontSize: 9.5,
                },
                q.name,
              ),
            )
          }),
          h('text', { x: 24, y: 16, fill: C.dim2, fontSize: 9 }, '60日强'),
          h('text', { x: 276, y: 188, textAnchor: 'end', fill: C.dim2, fontSize: 9 }, '20日强'),
        ),
        h(
          'div',
          { className: 'slist' },
          ...items.map((q, i) => {
            const tone = (q.r20 || 0) >= 0 ? C.up : C.down
            return h(
              'div',
              { key: i, className: 'srow' },
              h('i', { style: { background: tone } }),
              h('span', { className: 'snm' }, q.name),
              h('span', { className: 'num', style: { color: tone } }, sgn(q.r20)),
              h('span', { className: 'num', style: { color: C.dim2 } }, `60日 ${sgn(q.y)}`),
            )
          }),
        ),
      )
    }

    function IndustryCard(props) {
      const all = props.industry?.all || []
      if (!all.length) return null
      const max = Math.max(0.6, ...all.map((x) => Math.abs(x.r1 || 0)))
      const col = (v) => {
        const tt = Math.min(Math.abs(v || 0) / max, 1)
        return v >= 0 ? `rgba(240,72,62,${(0.1 + tt * 0.72).toFixed(3)})` : `rgba(31,174,122,${(0.1 + tt * 0.72).toFixed(3)})`
      }
      return h(
        Card,
        { span: 'ind', title: '申万一级行业热力', sub: '今日涨跌着色 · 20 日涨幅 · 成交额占比', tag: `${all.length} 个行业` },
        h(
          'div',
          { className: 'indgrid' },
          ...all.map((x, i) =>
            h(
              'div',
              {
                key: i,
                className: 'cell',
                style: { background: col(x.r1) },
                title: `${x.name}｜今日 ${sgn(x.r1)}｜20日 ${sgn(x.r20)}｜成交占比 ${((x.share || 0) * 100).toFixed(1)}%｜涨停 ${x.lu || 0}`,
              },
              h(
                'div',
                { className: 'n' },
                h('span', null, x.name),
                h('span', { className: 'num', style: { fontSize: 9.5, opacity: 0.7 } }, x.lu ? `${x.lu}板` : ''),
              ),
              h('div', { className: 'r num' }, `${sgn(x.r1)}`),
              h(
                'div',
                { className: 'm' },
                h('span', null, `20日 ${sgn(x.r20)}`),
                h('span', null, `${((x.share || 0) * 100).toFixed(1)}%`),
              ),
            ),
          ),
        ),
      )
    }

    // ------------------------------------------------------- section: 近 7 日复盘

    function heatCol(v, max) {
      const t = Math.min(Math.abs(v || 0) / Math.max(max || 1, 0.01), 1)
      return v >= 0 ? `rgba(240,72,62,${(0.1 + t * 0.72).toFixed(3)})` : `rgba(31,174,122,${(0.1 + t * 0.72).toFixed(3)})`
    }

    function Rot7Card(props) {
      const R = props.review7
      if (!R || !R.ind || !R.ind.length) return null
      const ds = R.d
      const mx = Math.max(0.6, ...R.ind.map((x) => Math.max(0, ...x.p.filter((v) => v != null).map((v) => Math.abs(v)))))
      return h(
        Card,
        { span: 'c-half', title: '复盘 · 板块轮动', sub: '近 7 个交易日申万一级涨跌 · 右列为累计与涨停数', tag: `${ds.length} 天` },
        h(
          'div',
          { className: 'rot7' },
          h(
            'div',
            { className: 'rot7h' },
            h('span', { className: 'rn' }, '行业'),
            ...ds.map((x, i) => h('span', { key: i, className: 'rd num' }, md(x))),
            h('span', { className: 'rc num' }, '7日'),
            h('span', { className: 'rz num' }, '涨停'),
          ),
          ...R.ind.map((x, i) =>
            h(
              'div',
              { key: i, className: 'rot7r' },
              h('span', { className: 'rn', title: `${x.n}｜7 日涨停 ${x.zs} 家｜7 日资金 ${sgn(x.fs)} 亿` }, x.n),
              ...x.p.map((v, j) =>
                h(
                  'span',
                  {
                    key: j,
                    className: 'rd num',
                    style: { background: v == null ? 'transparent' : heatCol(v, mx), color: Math.abs(v || 0) > mx * 0.55 ? '#fff' : C.dim },
                    title: `${x.n} ${ds[j]}｜${v == null ? '—' : sgn(v)}`,
                  },
                  v == null ? '—' : v.toFixed(1),
                ),
              ),
              h('span', { className: `rc num ${(x.cum || 0) >= 0 ? 'red' : 'grn'}` }, x.cum == null ? '—' : sgn(x.cum)),
              h('span', { className: 'rz num' }, x.zs || ''),
            ),
          ),
        ),
      )
    }

    function Flow7Card(props) {
      const R = props.review7
      if (!R || !R.ind || !R.ind.length) return null
      const rows = [...R.ind].sort((a, b) => (b.fs || 0) - (a.fs || 0))
      const mx = Math.max(1, ...rows.map((x) => Math.abs(x.fs || 0)))
      return h(
        Card,
        { span: 'c-half', title: '复盘 · 板块资金流', sub: '东财主力净流入 7 日累计 · 亿元', tag: rows.length ? `${rows.length} 个行业` : '' },
        h(
          'div',
          { className: 'fl7' },
          ...rows.map((x, i) =>
            h(
              'div',
              { key: i, className: 'fl7r', title: `${x.n}｜7 日 ${sgn(x.fs)} 亿｜涨停 ${x.zs} 家` },
              h('span', { className: 'fn' }, x.n),
              h(
                'span',
                { className: 'fb' },
                h('i', {
                  style: {
                    width: `${(Math.abs(x.fs || 0) / mx) * 100}%`,
                    background: (x.fs || 0) >= 0 ? 'rgba(240,72,62,.78)' : 'rgba(31,174,122,.72)',
                    left: (x.fs || 0) >= 0 ? '50%' : `${50 - (Math.abs(x.fs || 0) / mx) * 50}%`,
                  },
                }),
              ),
              h('span', { className: `fv num ${(x.fs || 0) >= 0 ? 'red' : 'grn'}` }, sgn(x.fs)),
            ),
          ),
        ),
      )
    }

    function Zt7Card(props) {
      const R = props.review7
      if (!R || !R.ind) return null
      const top = [...R.ind].filter((x) => x.zs).sort((a, b) => b.zs - a.zs).slice(0, 12)
      if (!top.length) return null
      const mx = Math.max(...top.map((x) => x.zs))
      return h(
        Card,
        { span: 'c-half', title: '复盘 · 涨停个股分布', sub: '近 7 日累计按申万一级 · 非 ST 口径', tag: `共 ${top.reduce((s, x) => s + x.zs, 0)} 家上榜` },
        h(
          'div',
          { className: 'zt7' },
          ...top.map((x, i) =>
            h(
              'div',
              { key: i, className: 'zt7r' },
              h('span', { className: 'zn' }, x.n),
              h(
                'span',
                { className: 'zb' },
                h('i', { style: { width: `${(x.zs / mx) * 100}%` } }),
              ),
              h('span', { className: 'zd' }, ...x.z.map((v, j) => h('b', { key: j, className: v ? 'on' : '' }, v || ''))),
              h('span', { className: 'zv num' }, x.zs),
            ),
          ),
        ),
      )
    }

    function Daily7Card(props) {
      const R = props.review7
      if (!R || !R.days || !R.days.length) return null
      return h(
        Card,
        { span: 'c-half', title: '复盘 · 每日热点', sub: '涨停/跌停 · 最高连板 · 领涨行业与龙头', tag: `${R.days.length} 天` },
        h(
          'div',
          { className: 'day7' },
          h(
            'div',
            { className: 'day7h' },
            h('span', null, '日期'),
            h('span', null, '涨停'),
            h('span', null, '跌停'),
            h('span', null, '连板'),
            h('span', { className: 'wide' }, '领涨 / 龙头'),
          ),
          ...R.days.map((x, i) =>
            h(
              'div',
              { key: i, className: 'day7r' },
              h('span', { className: 'num' }, `${x.d.slice(4, 6)}/${x.d.slice(6)}`),
              h('span', { className: 'num red' }, x.zt),
              h('span', { className: 'num grn' }, x.dt == null ? '—' : x.dt),
              h('span', { className: 'num', style: { color: C.gold } }, x.ms ? `${x.ms}板` : '—'),
              h(
                'span',
                { className: 'wide' },
                h('em', { style: { color: C.dim } }, (x.top[0] ? x.top[0].n : '—') + ' ' + (x.top[0] ? sgn(x.top[0].p) : '')),
                x.lead && x.lead[0]
                  ? h('em', { style: { color: C.txt, marginLeft: 8 } }, `${x.lead[0].n} ${x.lead[0].t}板`)
                  : null,
              ),
            ),
          ),
        ),
        h('div', { className: 'note' }, '涨停家数取全市场统计（含 ST）；分布榜按 Tushare 涨停清单（不含 ST、北交所），两者略有差异。连板高度取全市场口径，龙头为当日涨停清单里连板最高者——最高连板股当天没涨停就不会出现在龙头上。'),
      )
    }

  // 情绪周期：逐日的打板赚钱效应与封板强度
  function Emotion7Card(props) {
    const v = props.review7 || {}
    const emo = v.emo || []
    if (!emo.length) return null
    const pctf = (x, d) => (x == null ? '—' : (x > 0 ? '+' : '') + x.toFixed(d == null ? 2 : d) + '%')
    const tone = (x, hi, lo) => (x == null ? C.dim : x >= hi ? C.up : x <= lo ? C.down : C.txt)
    return h(
      Card,
      { span: 'c-main', title: '复盘 · 情绪周期', sub: '打板赚钱效应 / 封板强度 / 晋级率 · 逐日', tag: '7 天' },
      h(
        'div',
        { className: 'emo7' },
        h('div', { className: 'emo7r emo7h' },
          h('span', null, '日期'), h('span', null, '涨停'), h('span', null, '跌停'),
          h('span', null, '封板率'), h('span', null, '1进2'), h('span', null, '连板晋级'),
          h('span', null, '昨停溢价'), h('span', null, '一字'), h('span', null, '早板'),
          h('span', null, '涨停额占比'),
        ),
        emo.map((x) =>
          h('div', { className: 'emo7r', key: x.d },
            h('span', null, md(x.d)),
            h('span', { style: { color: C.up } }, x.zt == null ? '—' : x.zt),
            h('span', { style: { color: x.dt ? C.down : C.dim } }, x.dt == null ? '—' : x.dt),
            h('span', { style: { color: tone(x.seal, 75, 60) } }, x.seal == null ? '—' : x.seal + '%'),
            h('span', { style: { color: tone(x.p1, 30, 15) } }, x.p1 == null ? '—' : x.p1 + '%'),
            h('span', { style: { color: tone(x.pl, 40, 20) } }, x.pl == null ? '—' : x.pl + '%'),
            h('span', { style: { color: x.yz == null ? C.dim : x.yz > 0 ? C.up : C.down } }, pctf(x.yz)),
            h('span', { style: { color: C.gold } }, x.yi == null ? '—' : x.yi),
            h('span', { style: { color: C.dim } }, x.early == null ? '—' : x.early + '%'),
            h('span', { style: { color: tone(x.zta, 10, 4) } }, x.zta == null ? '—' : x.zta + '%'),
          ),
        ),
      ),
      h('div', { className: 'note' }, '1进2＝昨日首板今日再涨停的比例；连板晋级＝昨日 2 板以上今日再涨停的比例；昨停溢价＝昨日涨停股今日平均涨跌幅，转负说明打板开始亏钱。一字体现在竞价即封板（9:30:30 前），早板＝10:00 前首封占比，涨停额占比＝涨停股成交额 / 全市场成交额，衡量投机资金活跃度。'),
    )
  }

  // 题材热榜：涨停原因归类的 7 日热度
  function Theme7Card(props) {
    const v = props.review7 || {}
    const th = v.theme || []
    if (!th.length) return null
    const max = Math.max.apply(null, th.map((x) => x.tot).concat([1]))
    return h(
      Card,
      { span: 'c-half', title: '复盘 · 题材热榜', sub: '按涨停原因归类 · 近 7 日累计', tag: '开盘啦题材' },
      h('div', { className: 'th7' },
        th.slice(0, 12).map((x) =>
          h('div', { className: 'th7r', key: x.n },
            h('span', { className: 'tn' }, x.n),
            h('div', { className: 'tb' },
              h('i', { style: { width: (100 * x.tot / max).toFixed(1) + '%' } }),
            ),
            h('span', { className: 'tv' }, `今日 ${x.td} · 共 ${x.tot}`),
          ),
        ),
      ),
      h('div', { className: 'note' }, '同一只票可能同时挂多个题材（如“算力、光通信”），题材数相加会大于涨停家数；看的是相对热度与轮动方向。'),
    )
  }

  // 个股资金榜：今日主力净流入 / 净流出
  function MfCard(props) {
    const v = props.review7 || {}
    const mf = v.mf || {}
    if (!mf.in || !mf.in.length) return null
    const row = (x, up) =>
      h('div', { className: 'mf7r', key: x.n },
        h('span', { className: 'mn' }, x.n),
        h('span', { style: { color: up ? C.up : C.down } }, (x.v > 0 ? '+' : '') + x.v.toFixed(2) + ' 亿'),
        h('span', { className: 'mr' }, (x.r == null ? '—' : (x.r > 0 ? '+' : '') + x.r + '%')),
      )
    return h(
      Card,
      { span: 'c-half', title: '复盘 · 个股资金', sub: '东财主力净流入 / 净流出 · 今日 · 亿元', tag: mf.d ? md(mf.d) : '' },
      h('div', { className: 'mf7' },
        h('div', { className: 'mf7c' },
          h('div', { className: 'mf7t', style: { color: C.up } }, '主力净流入'),
          (mf.in || []).map((x) => row(x, true)),
        ),
        h('div', { className: 'mf7c' },
          h('div', { className: 'mf7t', style: { color: C.down } }, '主力净流出'),
          (mf.out || []).map((x) => row(x, false)),
        ),
      ),
      h('div', { className: 'note' }, '净额＝超大单＋大单净买入；占比＝净额 / 当日成交额。榜单只反映资金方向，不等于次日涨跌。'),
    )
  }

    // ------------------------------------------------- 短线增强 · 同花顺 × 本地

    const stBcls = (v) => (isNum(v) ? (v > 0 ? 'red' : v < 0 ? 'grn' : 'gry') : 'gry')
    const stBoard = (b) => (b >= 5 ? 'stb5' : b >= 3 ? 'stb3' : b === 2 ? 'stb2' : 'stb1')
    const stHH = (t) => (isNum(t)
      ? `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
      : '—')
    const stYi = (v) => (isNum(v) ? `${v > 0 ? '+' : ''}${v.toFixed(2)}亿` : '—')
    const stKpi = (l, v, s) => h('div', { className: 'stkpi' },
      h('span', { className: 'l' }, l), h('span', { className: 'v num' }, v),
      s ? h('span', { className: 's' }, s) : null)
    const stTh = (arr) => h('thead', null, h('tr', null, ...arr.map((x, i) => {
      const o = typeof x === 'string' ? { t: x } : x
      return h('th', { key: i, className: o.l ? 'stleft' : '' }, o.t)
    })))

    function ShortSpecialCard(props) {
      const S = props.short && props.short.special
      if (!S || !S.rows || !S.rows.length) return null
      return h(Card, { span: 'c-main', title: 'THS 短线情绪指数', sub: '同花顺特色指数 · 当日涨跌 / 近 5 日', tag: md(S.d) },
        h('div', { className: 'stspec' }, ...S.rows.map((x) => {
          const hh = (x.hist || []).filter(isNum)
          const mx = Math.max(1, ...hh.map((v) => Math.abs(v)))
          return h('div', { className: 'stsp', key: x.c },
            h('div', { className: 'spn' }, x.n),
            h('div', { className: 'spv num ' + stBcls(x.p) }, sgn(x.p, 2)),
            h('div', { className: 'spr num' }, '5日 ' + sgn(x.r5, 1)),
            h('div', { className: 'spb' }, ...hh.map((v, i) => h('i', {
              key: i,
              style: {
                height: Math.max(8, (Math.abs(v) / mx) * 100) + '%',
                background: v >= 0 ? 'rgba(240,72,62,.75)' : 'rgba(31,174,122,.75)',
              },
            }))),
          )
        })),
      )
    }

    function ShortPoolCard(props) {
      const SH = props.short || {}
      const P = SH.pool
      if (!P || !P.items || !P.items.length) return null
      const L = SH.ladder || {}
      return h(Card, { span: 'c-main', title: '涨停全览 · 同花顺涨停池', sub: '连板 / 首封 / 封单 / 原因 · 含 ST', tag: `${md(P.d)} · ${P.n} 只` },
        h('div', { className: 'stkpis' },
          stKpi('涨停', String(P.n), `ST ${P.st}`),
          stKpi('封单合计', isNum(P.seal) ? P.seal.toFixed(1) + ' 亿' : '—', isNum(P.maxseal) ? '最大封单 ' + P.maxseal.toFixed(0) + ' 亿' : ''),
          stKpi('竞价封板', String(P.yizi), `10:00 前 ${P.early}`),
          stKpi('最高连板', (L.maxb == null ? '—' : L.maxb) + ' 板', ''),
        ),
        h('div', { className: 'stscroll' },
          h('table', { className: 'sttbl' },
            stTh(['板', { t: '股票', l: true }, '首封', '封单亿', '成交亿', '换手%', '主力亿', { t: '涨停原因', l: true }]),
            h('tbody', null, ...P.items.map((x) => h('tr', { key: x.c },
              h('td', null, h('span', { className: 'stb ' + stBoard(x.b) }, x.b + '板')),
              h('td', { className: 'stleft' }, x.n, x.st ? h('i', { className: 'stflag' }, 'ST') : null),
              h('td', { className: 'num' }, stHH(x.t)),
              h('td', { className: 'num' }, isNum(x.seal) ? x.seal.toFixed(2) : '—'),
              h('td', { className: 'num' }, isNum(x.a) ? x.a.toFixed(1) : '—'),
              h('td', { className: 'num' }, isNum(x.to) ? x.to.toFixed(1) : '—'),
              h('td', { className: 'num ' + stBcls(x.net) }, stYi(x.net)),
              h('td', { className: 'stleft rs', title: (x.sec || x.i || '') + ' · ' + (x.r || '') }, x.r || '—'),
            ))),
          ),
        ),
        h('div', { className: 'note' }, `同花顺涨停池含 ST（本日 ${P.st} 只）；连板 / 首封 / 封单 / 原因来自同花顺 special.limit-up-pool，成交 / 换手 / 主力净额由本地库按同一交易日补齐。${SH.lag ? `同花顺数据落后看板 ${SH.lag} 个交易日。` : ''}`),
      )
    }

    function ShortLadderCard(props) {
      const L = props.short && props.short.ladder
      if (!L) return null
      const p1t = L.p1 == null ? '—' : L.p1.toFixed(1) + '%'
      const plt = L.pl == null ? '—' : L.pl.toFixed(1) + '%'
      const yzt = L.yz == null ? '—' : sgn(L.yz, 2)
      return h(Card, { span: 'c-half', title: '连板 · 梯队与晋级', sub: '同花顺涨停池逐日比对 · 1进2 / 连板晋级 / 昨停溢价', tag: `${md(L.d)} · 最高 ${L.maxb} 板` },
        h('div', { className: 'stkpis' },
          stKpi('1进2', p1t, `${L.c1}/${L.b1}`),
          stKpi('连板晋级', plt, `${L.cl}/${L.b2}`),
          stKpi('昨停溢价', yzt, `红盘率 ${L.red == null ? '—' : L.red + '%'}`),
        ),
        h('div', { className: 'stlad' }, ...(L.levels || []).map((x) => h('div', { className: 'stlv', key: x.b },
          h('div', { className: 'stlvh' },
            h('span', { className: 'stb ' + stBoard(x.b) }, x.b + '板'),
            h('b', null, x.n + ' 只'),
            h('em', null, isNum(x.seal) ? '封单 ' + x.seal.toFixed(2) + ' 亿' : '')),
          h('div', { className: 'stnmline' }, (x.names || []).join(' · ')),
        ))),
        (L.lianban && L.lianban.length) ? h('div', null,
          h('div', { className: 'stsub' }, '连板核心（≥2 板，按 板数 → 封单）'),
          h('div', { className: 'stlblist' }, ...L.lianban.slice(0, 12).map((x) => h('div', { className: 'stlbr', key: x.c },
            h('span', { className: 'stb ' + stBoard(x.b) }, x.b + '板'),
            h('span', { className: 'nm' }, x.n),
            h('span', { className: 'rs', title: x.r }, x.r || '—'),
            h('span', { className: 'num' }, isNum(x.seal) ? x.seal.toFixed(2) + '亿' : '—'),
          ))),
        ) : null,
        (L.hist && L.hist.length) ? h('div', { className: 'sthist' },
          h('div', { className: 'stsub' }, '近 5 日晋级 / 溢价'),
          h('table', { className: 'sttbl' },
            stTh(['日期', '涨停', '连板', '1进2', '晋级', '昨停溢价', '红盘率']),
            h('tbody', null, ...L.hist.map((x) => h('tr', { key: x.d },
              h('td', { className: 'num' }, md(x.d)),
              h('td', { className: 'num' }, x.zt),
              h('td', { className: 'num' }, x.lb2),
              h('td', { className: 'num' }, x.p1 == null ? '—' : x.p1 + '%'),
              h('td', { className: 'num' }, x.pl == null ? '—' : x.pl + '%'),
              h('td', { className: 'num ' + stBcls(x.yz) }, x.yz == null ? '—' : sgn(x.yz, 2)),
              h('td', { className: 'num' }, x.red == null ? '—' : x.red + '%'),
            ))),
          ),
        ) : null,
        h('div', { className: 'note' }, '1进2＝昨日首板（continue_day_cnt=1）今日续板的比例；连板晋级＝昨日 2 板及以上今日续板的比例；昨停溢价＝昨日涨停股今日平均涨跌幅。口径为同花顺涨停池（含 ST），与本地 Tushare 非 ST 口径略有差异。'),
      )
    }

    function ShortSectorCard(props) {
      const S = props.short && props.short.sectors
      const kind = props.kind || 'concept'
      const rows = S && (kind === 'ind' ? S.inds : S.concepts)
      if (!rows || !rows.length) return null
      return h(Card, { span: 'c-half', title: kind === 'ind' ? '强势行业 · 同花顺行业指数' : '强势概念 · 同花顺概念指数', sub: `按 5 日涨幅 · 成交额 ≥ ${kind === 'ind' ? 20 : 50} 亿 · 涨停数剔 ST`, tag: `${md(S.d)} · ${rows.length} 个` },
        h('div', { className: 'stscroll' }, h('table', { className: 'sttbl' },
          stTh(['#', { t: '板块', l: true }, '今日', '5日', '20日', '涨停', { t: '龙头', l: true }]),
          h('tbody', null, ...rows.map((x, i) => h('tr', { key: x.c, title: `${x.n} · 3日 ${sgn(x.r3, 1)} · 10日 ${sgn(x.r10, 1)} · 成交 ${x.a} 亿（量比 ${x.ar == null ? '—' : x.ar}x）` },
            h('td', { className: 'num' }, i + 1),
            h('td', { className: 'stleft' }, x.n),
            h('td', { className: 'num ' + stBcls(x.p) }, sgn(x.p, 1)),
            h('td', { className: 'num ' + stBcls(x.r5) }, sgn(x.r5, 1)),
            h('td', { className: 'num ' + stBcls(x.r20) }, sgn(x.r20, 1)),
            h('td', { className: 'num' }, x.lu || '—'),
            h('td', { className: 'stleft' }, x.ld || '—', x.ldb >= 2 ? h('i', { className: 'stldb' }, x.ldb + '板') : null),
          ))),
        )),
        kind === 'concept' && S.lutop && S.lutop.length
          ? h('div', { className: 'stlu' }, h('span', { className: 'stlul' }, '涨停家数 Top'), ...S.lutop.map((x) => h('span', { className: 'stluc', key: x.c, title: `${x.n} · 今日 ${sgn(x.p, 2)} · 5日 ${sgn(x.r5, 1)} · 龙头 ${x.ld || '—'}` }, x.n, h('b', null, x.lu))))
          : null,
        h('div', { className: 'note' }, '概念 / 行业指数为同花顺指数（ths_index_daily，千元→亿元）。涨停数、龙头按 ref.db 的 ths_member 成分匹配当日同花顺涨停池（剔 ST，龙头按 连板 → 封单 取最大）。'),
      )
    }

    function ShortHotCard(props) {
      const H = props.short && props.short.hot
      if (!H || !H.rows || !H.rows.length) return null
      return h(Card, { span: 'c-half', title: '强势个股 · 同花顺人气榜', sub: 'Top 30 · 名次变化 / 今涨 / 5 日 / 换手 / 主力净额', tag: `${md(H.d)} · 涨停 ${H.lu} · 新进 ${H.new}` },
        h('div', { className: 'stscroll' }, h('table', { className: 'sttbl' },
          stTh(['#', { t: '股票', l: true }, '今涨', '5日', '换手%', '主力亿', '板']),
          h('tbody', null, ...H.rows.slice(0, 18).map((x) => h('tr', { key: x.c, title: x.rs || '' },
            h('td', { className: 'num' }, x.r, x.new ? h('i', { className: 'stnew' }, '新') : x.dl ? h('i', { className: x.dl > 0 ? 'stu' : 'std' }, (x.dl > 0 ? '▲' : '▼') + Math.abs(x.dl)) : null),
            h('td', { className: 'stleft' }, x.n, x.st ? h('i', { className: 'stflag' }, 'ST') : null),
            h('td', { className: 'num ' + stBcls(x.p) }, sgn(x.p, 1)),
            h('td', { className: 'num ' + stBcls(x.r5) }, sgn(x.r5, 1)),
            h('td', { className: 'num' }, isNum(x.to) ? x.to.toFixed(1) : '—'),
            h('td', { className: 'num ' + stBcls(x.net) }, stYi(x.net)),
            h('td', { className: 'num' }, x.b ? h('span', { className: 'stb ' + stBoard(x.b) }, x.b + '板') : '—'),
          ))),
        )),
        h('div', { className: 'note' }, '人气榜 = 同花顺热榜 Top30。▲/▼ = 较上一榜日名次变化，「新」= 上一榜日未进 Top30。今涨 / 5 日 / 换手 / 主力净额由本地库按同一交易日补齐，「板」= 当日同花顺涨停池连板数。热榜不代表未来收益。'),
      )
    }

    function ShortLhbCard(props) {
      const H = props.short && props.short.lhb
      if (!H) return null
      const lbRow = (x, v) => h('div', { className: 'stlbrow', key: x.c + '|' + x.rsFull }, h('span', null, x.n), h('span', { className: 'num ' + stBcls(v) }, stYi(v)))
      return h(Card, { span: 'c-main', title: '龙虎榜 · 当日', sub: '净买榜 / 机构专用席位 / 活跃营业部 · 同一股票取成交额最大的主榜理由', tag: `${md(H.d)} · ${H.n} 只` },
        h('div', { className: 'stkpis' },
          stKpi('上榜', String(H.n), `原始 ${H.rows} 条`),
          stKpi('主榜净买', stYi(H.net)),
          stKpi('机构净买', stYi(H.inst), `净买 ${H.instStocks} 只`),
          stKpi('净买家数', String(H.pos), `共 ${H.n} 只`),
        ),
        h('div', { className: 'stscroll' }, h('table', { className: 'sttbl' },
          stTh([{ t: '股票', l: true }, '涨跌', '净买亿', '净买占比%', '机构亿', { t: '上榜原因', l: true }]),
          h('tbody', null, ...H.buy.map((x) => h('tr', { key: x.c + '|' + x.rsFull, title: x.rsFull },
            h('td', { className: 'stleft' }, x.n, x.to == null ? null : h('span', { style: { color: C.dim2, marginLeft: 6, fontSize: 10 } }, x.to + '%')),
            h('td', { className: 'num ' + stBcls(x.p) }, sgn(x.p, 1)),
            h('td', { className: 'num ' + stBcls(x.net) }, isNum(x.net) ? (x.net > 0 ? '+' : '') + x.net.toFixed(2) : '—'),
            h('td', { className: 'num' }, isNum(x.rate) ? x.rate.toFixed(1) : '—'),
            h('td', { className: 'num ' + stBcls(x.inst) }, isNum(x.inst) ? (x.inst > 0 ? '+' : '') + x.inst.toFixed(2) : '—'),
            h('td', { className: 'stleft rs', title: x.rsFull }, x.rs),
          ))),
        )),
        h('div', { className: 'stlhbcols' },
          h('div', null, h('div', { className: 'stsub' }, '机构净买 Top'), ...(H.instBuy || []).slice(0, 5).map((x) => lbRow(x, x.inst))),
          h('div', null, h('div', { className: 'stsub' }, '机构净卖 Top'), ...(H.instSell || []).slice(0, 4).map((x) => lbRow(x, x.inst))),
          h('div', null, h('div', { className: 'stsub' }, '净卖榜 Top'), ...(H.sell || []).slice(0, 5).map((x) => lbRow(x, x.net))),
          h('div', null, h('div', { className: 'stsub' }, '活跃席位 Top'), ...(H.seats || []).slice(0, 5).map((x, i) => h('div', { className: 'stlbrow', key: i, title: x.n }, h('span', null, x.n), h('span', { className: 'num red' }, stYi(x.v))))),
        ),
        h('div', { className: 'note' }, '净买 / 净卖来自 Tushare top_list；机构净买 = 「机构专用」席位的 net_buy 合计，按同一 (股票, 上榜理由) 匹配。一只股票有多个上榜理由时取 l_amount 最大的一条为主榜，避免重复计数；活跃席位剔除了 自然人 / 中小投资者 / 机构投资者 等非营业部口径。'),
      )
    }

    function RiskCard(props) {
      const items = props.items || []
      if (!items.length) return null
      return h(
        Card,
        { span: 'c-main', title: '风险水位', sub: '估值 / 杠杆 / 波动' },
        ...items.map((r, i) =>
          h(
            'div',
            { className: 'rb', key: i },
            h(
              'div',
              { className: 't' },
              h('span', null, r.t),
              h('b', { className: 'num' }, r.v),
            ),
            h(
              'div',
              { className: 'bar' },
              h('i', {
                style: {
                  width: `${Math.min(100, Math.max(1, (isNum(r.p) ? r.p : 0) * 100)).toFixed(1)}%`,
                  background: r.color || C.info,
                },
              }),
            ),
            h(
              'div',
              { className: 't', style: { margin: '3px 0 0' } },
              h('span', { style: { fontSize: 10.5 } }, r.s || ''),
              h('span', { style: { fontSize: 10.5 } }, r.q || ''),
            ),
          ),
        ),
      )
    }

    function SizeCard(props) {
      const s = props.size
      if (!s || !Array.isArray(s.v) || !s.v.length) return null
      const dom = niceDomain([s.v], 5)
      const yOf = (x) => ((dom.hi - x) / (dom.hi - dom.lo || 1)) * 100
      const n = s.v.length
      return h(
        Card,
        {
          span: 'c-main',
          title: '大小盘相对强弱',
          sub: '上证50 ÷ 中证1000 · 近 160 日',
          tag: `20日 ${sgn(s.d20, 2)}pp`,
          tagColor: (s.d20 || 0) >= 0 ? C.up : C.down,
        },
        h(
          Plot,
          {
            height: 190,
            pad: [14, 16, 26, 44],
            y: { lo: dom.lo, hi: dom.hi, ticks: dom.ticks, fmt: (x) => x.toFixed(2) },
            xLabels: xLabelsFor(s.d || [], 6),
          },
          ...runsOf(s.v).map((r, i) =>
            h('path', {
              key: `sl${i}`,
              d: linePath(r, n, yOf),
              fill: 'none',
              stroke: (s.d20 || 0) >= 0 ? C.up : C.down,
              strokeWidth: 1.5,
              vectorEffect: 'non-scaling-stroke',
            }),
          ),
        ),
        h(
          'div',
          { className: 'note' },
          `近 20 日 上证50 ${sgn(s.big20, 1)} vs 中证1000 ${sgn(s.small20, 1)}，` +
            `近 60 日 ${sgn(s.big60, 1)} vs ${sgn(s.small60, 1)}。资金抱权重、弃小票时这条线会快速抬升。`,
        ),
      )
    }

    function ValuationCard(props) {
      const v = props.valuation || {}
      const rows = []
      if (v.erp) rows.push({ t: '股债性价比（ERP）', v: v.erp.tag || pctText(v.erp.cur, 2), p: v.erp.pct, q: '越高越便宜' })
      if (v.hspe) rows.push({ t: '沪深300 估值分位', v: v.hspe.tag || pctText(v.hspe.pct), p: v.hspe.pct, q: 'PE-TTM 历史分位' })
      if (!rows.length) return null
      return h(
        Card,
        { span: 'c-main', title: '估值与性价比', sub: '沪深300 vs 10 年期国债' },
        ...rows.map((r, i) =>
          h(
            'div',
            { className: 'rb', key: i },
            h('div', { className: 't' }, h('span', null, r.t), h('b', { className: 'num' }, r.v)),
            h(
              'div',
              { className: 'bar' },
              h('i', {
                style: {
                  width: `${Math.min(100, Math.max(1, (isNum(r.p) ? r.p : 0) * 100)).toFixed(1)}%`,
                  background: C.info,
                },
              }),
            ),
            h('div', { className: 't', style: { margin: '3px 0 0' } }, h('span', { style: { fontSize: 10.5 } }, r.q)),
          ),
        ),
      )
    }

    // -------------------------------------------- section: 国家队宽基 ETF 放量
    function etfTone(r) {
      if (!isNum(r)) return C.dim2
      if (r >= 1.8) return C.up
      if (r >= 1.5) return C.warn
      if (r >= 1.0) return C.info
      return C.dim2
    }

    // ------------------------------------ 国家队宽基 ETF 申购（份额变动 → 净申赎）
    function ntaumTone(v) {
      if (!isNum(v)) return C.dim2
      if (v >= 1.8) return C.up
      if (v >= 1.2) return C.warn
      return C.dim2
    }

    function NtaumCard(props) {
      const e = props.ntaum
      if (!e || !Array.isArray(e.flow) || !e.flow.length) return null
      const d = e.d || []
      let last = -1
      for (let i = e.flow.length - 1; i >= 0; i -= 1) {
        if (isNum(e.flow[i])) { last = i; break }
      }
      if (last < 0) return null
      // 份额 T+1：末尾可能没有当日值 → 只画到最新已披露的份额日
      const start = Math.max(0, last + 1 - 90)
      const D = d.slice(start, last + 1)
      const F = e.flow.slice(start, last + 1)
      const n = F.length
      const maxAbs = Math.max(100, ...F.filter(isNum).map((x) => Math.abs(x)))
      const hi = Math.ceil(maxAbs / 100) * 100
      const yOf = (v) => ((hi - v) / (hi * 2)) * 100
      const ticks = [-hi, 0, hi]
      const lf = isNum(e.lf) ? e.lf : F[n - 1]
      const vc = ntaumTone(e.vol5)
      const sig = e.sig || ''
      const sigColor = (sig.includes('明显') || sig.includes('历史高位')) ? C.up : sig.includes('偏强') ? C.warn
        : sig.includes('净赎回') ? C.down : C.dim2
      const stat = (label, value, color) =>
        h('div', { className: 'esitem' },
          h('span', { className: 'eslab' }, label),
          h('b', { className: 'num', style: color ? { color } : undefined }, value))
      const pctScale = isNum(e.f20) && isNum(e.cur) && e.cur ? (e.f20 / e.cur) * 100 : null
      const f5t = isNum(e.f5) ? `${e.f5 > 0 ? '+' : ''}${Math.round(e.f5).toLocaleString()} 亿` : '—'
      const f20t = isNum(e.f20) ? `${e.f20 > 0 ? '+' : ''}${Math.round(e.f20).toLocaleString()} 亿` : '—'
      const lft = isNum(lf) ? `${lf > 0 ? '+' : ''}${lf.toFixed(1)} 亿` : '—'
      return h(Card, {
          span: 'c-main',
          title: '国家队宽基 ETF 申购',
          sub: '15 只宽基 · 份额变动 × 收盘价算净申赎 · 份额 T+1',
          tag: e.ld ? `截至 ${md(e.ld)}` : '',
          tagColor: sigColor,
        },
        h('div', { className: 'esrow' },
          stat(e.ld ? `最新净申赎 ${md(e.ld)}` : '最新净申赎', lft, lf > 0 ? C.up : lf < 0 ? C.down : undefined),
          stat('5 日累计', f5t, e.f5 > 0 ? C.up : e.f5 < 0 ? C.down : undefined),
          stat('20 日累计', f20t, e.f20 > 0 ? C.up : e.f20 < 0 ? C.down : undefined),
          stat('规模', isNum(e.cur) ? `${Math.round(e.cur).toLocaleString()} 亿` : '—'),
          stat('5 日申购强度', isNum(e.vol5) ? `${e.vol5.toFixed(2)}×` : '—', vc),
          h('div', { className: 'esjudge', style: { color: sigColor, borderColor: `${sigColor}55` } }, sig || '—'),
        ),
        h(Plot, {
            height: 160,
            pad: [12, 18, 26, 52],
            y: { lo: -hi, hi, ticks, fmt: (x) => `${x > 0 ? '+' : ''}${Math.round(x)}亿` },
            xLabels: xLabelsFor(D, 7, md),
          },
          h('line', { key: 'zero', x1: 0, x2: 100, y1: yOf(0), y2: yOf(0),
            stroke: 'rgba(139,147,163,.45)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }),
          ...F.map((v, i) => {
            if (!isNum(v)) return null
            const x = n > 1 ? (i / (n - 1)) * 100 : 50
            const w = Math.max(0.5, (100 / Math.max(1, n)) * 0.62)
            const y0 = yOf(0), y1 = yOf(v)
            return h('rect', {
              key: `bar${i}`,
              x: x - w / 2,
              y: Math.min(y0, y1),
              width: w,
              height: Math.max(0.4, Math.abs(y1 - y0)),
              fill: v >= 0 ? 'rgba(240,72,62,.78)' : 'rgba(31,174,122,.72)',
            })
          }),
        ),
        h('div', { className: 'legend', style: { marginTop: 8 } },
          h('span', null, h('i', { style: { background: C.up2 } }), '净申购（红柱）'),
          h('span', null, h('i', { style: { background: C.down } }), '净赎回（绿柱）'),
          h('span', null, `基准：前 20 个有效交易日日均 |净申赎| × 5 = ${isNum(e.base20) ? Math.round(e.base20 * 5).toLocaleString() : '—'} 亿`),
        ),
        h('div', { className: 'note' },
          `20 日累计 ${f20t}，占规模 ${pctScale == null ? '—' : pctScale.toFixed(1) + '%'}，${e.judge || '—'}。`
          + `5 日申购强度 = 近 5 个有效交易日净申赎合计 ÷（前 20 个有效交易日日均 |净申赎| × 5），`
          + `当前 ${isNum(e.vol5) ? e.vol5.toFixed(2) + '×' : '—'}${isNum(e.pct5) ? '，5 日净申赎历史分位 ' + e.pct5 + '%' : ''}。`
          + `强度 ≥1.8× → 明显放量申购（疑似护盘），≥1.2× → 偏强；绝对额历史分位 ≥90% → 历史高位，≥75% → 偏强（自定义阈值）。`
          + `与下方「国家队宽基 ETF 放量」同向（成交额放量 + 净申购放量）时，护盘信号更强。`,
        ),
      )
    }

    function EtfCard(props) {
      const e = props.etf
      if (!e || !Array.isArray(e.ratio) || !e.ratio.length) return null
      const n = e.ratio.length
      const maxR = Math.max(2.4, ...e.ratio.filter(isNum))
      const hi = Math.ceil(maxR * 2) / 2
      const ticks = []
      for (let k = 0; k <= hi + 1e-9; k += 0.5) ticks.push(Number(k.toFixed(1)))
      const yOf = (x) => ((hi - x) / (hi || 1)) * 100
      const runs = runsOf(e.ratio)
      const flags = []
      e.ratio.forEach((r, i) => {
        if (isNum(r) && r >= 1.8) flags.push({ i, p: r })
      })
      const cur = e.curR
      const judge = e.judge || ''
      const jColor = judge.includes('明显') ? C.up : judge.includes('温和') ? C.warn : C.dim2

      const stat = (label, value, color) =>
        h(
          'div',
          { className: 'esitem' },
          h('span', { className: 'eslab' }, label),
          h('b', { className: 'num', style: color ? { color } : undefined }, value),
        )

      const cnt = (e.groups || []).reduce((s, g) => s + (g.n || 0), 0)
      return h(
        Card,
        {
          span: 'c-main',
          title: '国家队宽基 ETF 放量',
          sub: `${cnt || 15} 只合计成交额 ÷ 20 日均值 · 近 90 日`,
          tag: isNum(cur) ? `今日 ${cur.toFixed(2)}×` : '',
          tagColor: etfTone(cur),
        },
        h(
          'div',
          { className: 'esrow' },
          stat('今日合计', `${Math.round(e.cur)} 亿`),
          stat('20 日均', `${Math.round(e.ma20[n - 1] || 0)} 亿`),
          stat('放量倍数', isNum(cur) ? `${cur.toFixed(2)}×` : '—', etfTone(cur)),
          stat('近 5 日', isNum(e.r5) ? `${e.r5.toFixed(2)}×` : '—', etfTone(e.r5)),
          stat('近 60 日 >1.8×', `${e.hot ?? '—'} 天`),
          h(
            'div',
            { className: 'esjudge', style: { color: jColor, borderColor: `${jColor}55` } },
            judge || '—',
          ),
        ),
        h(
          Plot,
          {
            height: 168,
            pad: [12, 46, 26, 46],
            y: { lo: 0, hi, ticks, fmt: (x) => `${x.toFixed(1)}×` },
            xLabels: xLabelsFor(e.d || [], 7, md),
          },
          // 1.8x / 1.2x 参考线：超过 1.8 视为「明显放量」
          h('line', {
            key: 'ref18',
            x1: 0, x2: 100, y1: yOf(1.8), y2: yOf(1.8),
            stroke: 'rgba(240,72,62,.5)', strokeDasharray: '5 4',
            strokeWidth: 1, vectorEffect: 'non-scaling-stroke',
          }),
          h('line', {
            key: 'ref12',
            x1: 0, x2: 100, y1: yOf(1.2), y2: yOf(1.2),
            stroke: 'rgba(230,162,60,.35)', strokeDasharray: '3 4',
            strokeWidth: 1, vectorEffect: 'non-scaling-stroke',
          }),
          ...runs.map((r, i) =>
            h('path', {
              key: `ar${i}`,
              d: areaPath(r, n, yOf),
              fill: 'url(#owsoEtfFill)',
              stroke: 'none',
            }),
          ),
          ...runs.map((r, i) =>
            h('path', {
              key: `ln${i}`,
              d: linePath(r, n, yOf),
              fill: 'none',
              stroke: C.up2,
              strokeWidth: 1.4,
              vectorEffect: 'non-scaling-stroke',
            }),
          ),
          ...flags.map((f) =>
            h('circle', {
              key: `f${f.i}`,
              cx: ((n > 1 ? (f.i / (n - 1)) * 100 : 50)).toFixed(2),
              cy: yOf(f.p).toFixed(2),
              r: 1.6,
              fill: C.gold,
              stroke: 'none',
            }),
          ),
          h(
            'defs',
            null,
            h(
              'linearGradient',
              { id: 'owsoEtfFill', x1: 0, y1: 0, x2: 0, y2: 1 },
              h('stop', { offset: 0, stopColor: 'rgba(240,72,62,.26)' }),
              h('stop', { offset: 1, stopColor: 'rgba(240,72,62,.02)' }),
            ),
          ),
        ),
        h(
          'div',
          { className: 'esgroups' },
          ...(e.groups || []).map((g, i) => {
            const r = g.ratio
            const grpMax = Math.max(3, Math.ceil(Math.max(...(e.groups || []).map((x) => (isNum(x.ratio) ? x.ratio : 0)))))
            const w = isNum(r) ? Math.min(100, (r / grpMax) * 100) : 0
            const spark = (g.ratio_series || []).slice(-30)
            const sN = spark.length
            const sY = (x) => ((3 - Math.min(3, x)) / 3) * 100
            return h(
              'div',
              { className: 'esg', key: i },
              h('span', { className: 'gn' }, g.name, h('em', null, `${g.n} 只`)),
              h('span', { className: 'gv num' }, `${g.cur} 亿`),
              h(
                'span',
                { className: 'gbar' },
                h('i', { style: { width: `${w.toFixed(1)}%`, background: etfTone(r) } }),
                h('u', { style: { left: `${((1.8 / grpMax) * 100).toFixed(1)}%` } }),
              ),
              h(
                'span',
                { className: 'gspark' },
                sN > 1
                  ? h(
                      'svg',
                      { viewBox: '0 0 100 100', preserveAspectRatio: 'none', width: 74, height: 20 },
                      h('line', {
                        x1: 0, x2: 100, y1: sY(1.8), y2: sY(1.8),
                        stroke: 'rgba(240,72,62,.35)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke',
                      }),
                      ...runsOf(spark).map((run, k) =>
                        h('path', {
                          key: k,
                          d: linePath(run, sN, sY),
                          fill: 'none',
                          stroke: etfTone(r),
                          strokeWidth: 1,
                          vectorEffect: 'non-scaling-stroke',
                        }),
                      ),
                    )
                  : null,
              ),
              h('span', { className: 'gr num', style: { color: etfTone(r) } }, isNum(r) ? `${r.toFixed(2)}×` : '—'),
              h('span', { className: 'g5 num' }, isNum(g.r5) ? `5日 ${g.r5.toFixed(2)}×` : ''),
            )
          }),
        ),
        h(
          'div',
          { className: 'legend', style: { marginTop: 8 } },
          h('span', null, h('i', { style: { background: C.up2 } }), '放量倍数（当日成交额 ÷ 20 日均值）'),
          h('span', null, h('i', { style: { background: C.up } }), '1.8× 明显放量线'),
          h('span', null, h('i', { style: { background: C.warn } }), '1.2× 温和放量线'),
          h('span', null, h('i', { style: { background: C.gold, borderRadius: '50%' } }), '金点：当日 ≥1.8×'),
        ),
        h(
          'div',
          { className: 'note' },
          `判读：合计放量 ≥1.8× 且当日成交额 ≥ 800 亿多为托底动作；分组条里看钱先进哪一档——`
            + `300 系放量是守指数，1000 系放量多是小票失血后的被动接盘，创业板放量常见于成长股急跌。`,
        ),
      )
    }

    // ------------------------------------------------- 卡：两融余额走势（日K）

    function MarginChart(props) {
      const m = props.margin || null
      const d0 = (m && m.d) || []
      const v = (m && m.v) || []
      const ma = (m && m.ma20) || []
      const n = v.length
      if (!n) return null

      // 没有开高低收，只有每日余额：用「昨值→今值」画蜡烛，红＝余额增加、绿＝减少
      const open = v.map((x, i) => (i > 0 && isNum(v[i - 1]) ? v[i - 1] : x))
      const high = open.map((o, i) => Math.max(o, v[i]))
      const low = open.map((o, i) => Math.min(o, v[i]))

      const dom = niceDomain([v, ma], 6)
      const yOf = (x) => ((dom.hi - x) / (dom.hi - dom.lo || 1)) * 100
      const maRun = runsOf(ma)

      const cur = v[n - 1]
      const prev = n > 1 ? v[n - 2] : null
      const b20 = n > 20 ? v[n - 21] : null
      const chg = isNum(prev) ? cur - prev : null
      const chg20 = isNum(b20) ? cur - b20 : null
      const maNow = ma[n - 1]
      const rank = v.filter((x) => isNum(x) && x < cur).length
      const pct = Math.round((rank / Math.max(n - 1, 1)) * 100)
      const last = String(d0[n - 1] || '')
      const fd = (x) => `${String(x).slice(4, 6)}/${String(x).slice(6, 8)}`
      const tone = (x) => (x == null ? C.dim : x >= 0 ? C.up : C.down)

      // 下方面板：当日净变化（亿）。蜡烛实体太薄时，靠这根柱看加/去杠杆的力度
      const deltas = v.map((x, i) => (i > 0 && isNum(v[i - 1]) ? x - v[i - 1] : null))
      const rawMax = Math.max(50, ...deltas.filter(isNum).map((x) => Math.abs(x)))
      const dMax = Math.ceil(rawMax / 100) * 100
      const sy = (x) => ((dMax - x) / (dMax * 2 || 1)) * 100
      const dStep = n > 1 ? 100 / (n - 1) : 100
      const dW = Math.max(dStep * 0.62, 0.2)
      const deltaBars = []
      deltas.forEach((x, i) => {
        if (!isNum(x) || x === 0) return
        const y0 = sy(0)
        const y1 = sy(x)
        deltaBars.push(
          h('rect', {
            key: `db${i}`,
            x: xAt(i, n) - dW / 2,
            y: Math.min(y0, y1),
            width: dW,
            height: Math.max(Math.abs(y1 - y0), 0.4),
            fill: x > 0 ? 'rgba(240,72,62,.75)' : 'rgba(31,174,122,.7)',
          }),
        )
      })

      const stat = (label, value, color) =>
        h(
          'div',
          { className: 'esitem' },
          h('span', { className: 'eslab' }, label),
          h('b', { className: 'num', style: color ? { color } : undefined }, value),
        )

      return h(
        Card,
        {
          span: 'c-main',
          title: '两融余额走势',
          sub: `沪深两市融资融券 · 日K蜡烛 · 近 ${n} 个交易日`,
          tag: `${(cur / 10000).toFixed(2)} 万亿`,
          tagColor: isNum(chg) ? tone(chg) : C.info,
        },
        h(
          'div',
          { className: 'esrow' },
          stat('当前余额', `${(cur / 10000).toFixed(2)} 万亿`),
          stat('日变化', isNum(chg) ? `${chg >= 0 ? '+' : ''}${chg.toFixed(0)} 亿` : '—', tone(chg)),
          stat('20 日变化', isNum(chg20) ? `${chg20 >= 0 ? '+' : ''}${chg20.toFixed(0)} 亿` : '—', tone(chg20)),
          stat('20 日均', isNum(maNow) ? `${(maNow / 10000).toFixed(2)} 万亿` : '—', C.warn),
          stat('区间分位', `${pct}%`),
          h(
            'div',
            { className: 'esjudge', style: { color: tone(chg), borderColor: `${tone(chg)}55` } },
            isNum(maNow) ? (cur >= maNow ? '余额在 MA20 上方' : '余额在 MA20 下方') : '—',
          ),
        ),
        h(
          Plot,
          {
            height: 230,
            pad: [16, 52, 30, 58],
            y: { lo: dom.lo, hi: dom.hi, ticks: dom.ticks, fmt: (x) => `${(x / 10000).toFixed(2)}万亿` },
            xLabels: [],
          },
          ...candlesOf({ open, high, low, close: v, n, yOf, barRatio: 0.72 }),
          ...maRun.map((r, i) =>
            h('path', {
              key: `mm${i}`,
              d: linePath(r, n, yOf),
              fill: 'none',
              stroke: C.warn,
              strokeWidth: 1,
              strokeDasharray: '4 3',
              vectorEffect: 'non-scaling-stroke',
            }),
          ),
        ),
        // 下方面板：当日余额净变化（亿），比蜡烛实体更能看出加/去杠杆的力度
        h(
          Plot,
          {
            height: 66,
            pad: [2, 52, 26, 58],
            y: { lo: -dMax, hi: dMax, ticks: [-dMax, 0, dMax], fmt: (x) => x.toFixed(0) },
            xLabels: xLabelsFor(d0, 8, md),
          },
          ...deltaBars,
        ),
        h(
          'div',
          { className: 'legend', style: { marginTop: 8 } },
          h('span', null, h('i', { style: { background: C.up } }), '红烛：余额增加（加杠杆）'),
          h('span', null, h('i', { style: { background: C.down } }), '绿烛：余额减少（去杠杆）'),
          h('span', null, h('i', { style: { background: C.warn } }), 'MA20（20 日均余额）'),
          h('span', null, h('i', { style: { background: 'rgba(139,147,163,.55)' } }), '下方面板：当日净变化（亿元）'),
        ),
        h(
          'div',
          { className: 'note' },
          `两融是 T+1 披露：沪深两市当日数据要到次日才公布，图上最后一根为 ${fd(last)}。`
            + `余额抬升＝杠杆资金进场；余额跌破 MA20 且连续下降，多见被动平仓与风险偏好收缩。`,
        ),
      )
    }

    function Foot(props) {
      const html = props.html
      if (!html) return null
      return h('div', { className: 'foot', dangerouslySetInnerHTML: { __html: html } })
    }
    // -------------------------------------------------------------------- data

    function useSummary() {
      const [state, setState] = React.useState({ phase: 'loading', data: null, error: null })
      const alive = React.useRef(true)

      const load = React.useCallback(async () => {
        try {
          const res = await fetch(`${API}summary`, { headers: { accept: 'application/json' } })
          const body = await res.json().catch(() => null)
          if (!alive.current) return null
          if (!res.ok || !body || body.ok === false) {
            setState({
              phase: body?.code === 'NO_SNAPSHOT' ? 'empty' : 'error',
              data: body,
              error: body?.error || `HTTP ${res.status}`,
            })
            return null
          }
          setState({ phase: 'ready', data: body, error: null })
          return body
        } catch (error) {
          if (alive.current) setState({ phase: 'error', data: null, error: error?.message || String(error) })
          return null
        }
      }, [])

      React.useEffect(() => {
        alive.current = true
        load()
        const id = setInterval(load, POLL_MS)
        return () => {
          alive.current = false
          clearInterval(id)
        }
      }, [load])

      return [state, load]
    }

    // ------------------------------------------------------------------- panel

    // 每块独立兜底：某一块画不出来时只坏那一块，不留整页空白
    function safe(label, fn) {
      try {
        return fn()
      } catch (error) {
        return h(
          'div',
          { className: 'card c-half', style: { borderColor: 'rgba(240,72,62,.35)' } },
          h('h3', null, `⚠ ${label} 渲染失败`),
          h(
            'div',
            { style: { fontSize: 11.5, color: C.dim, lineHeight: '18px', wordBreak: 'break-all' } },
            String((error && error.message) || error),
          ),
        )
      }
    }

    // 整块兜底：任何区块之外的渲染期异常都在这里被接住，显示错误而不是空白
    const Boundary = React.Component
      ? class PanelBoundary extends React.Component {
          constructor(props) {
            super(props)
            this.state = { error: null }
            this.reset = this.reset.bind(this)
          }

          static getDerivedStateFromError(error) {
            return { error }
          }

          reset() {
            this.setState({ error: null })
          }

          render() {
            const error = this.state.error
            if (!error) return this.props.children
            return h(
              'div',
              { className: 'ow' },
              h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
              h(
                'div',
                { className: 'empty' },
                h('div', { style: { fontSize: 14, fontWeight: 600, color: C.up } }, t('failed')),
                h(
                  'div',
                  { style: { fontSize: 12, color: C.dim, maxWidth: 560, lineHeight: '19px', wordBreak: 'break-word' } },
                  String((error && error.message) || error),
                ),
                h(
                  'div',
                  { style: { display: 'flex', gap: 8 } },
                  h('button', { type: 'button', className: 'btn primary', onClick: this.reset }, t('retry')),
                  h(
                    'button',
                    { type: 'button', className: 'btn', onClick: () => window.open(`${API}dashboard`.replace('/api/', '/'), '_blank') },
                    t('open'),
                  ),
                ),
              ),
            )
          }
        }
      : function PassThrough(props) {
          return props.children
        }

    function Guarded() {
      return h(Boundary, null, h(Panel, null))
    }

    function SectionBand(props) {
      return h(
        'div',
        { className: 'secbar' },
        h('span', { className: 'sbn' }),
        h('span', { className: 'sbt' }, props.title),
        props.sub ? h('span', { className: 'sbx' }, props.sub) : null,
        props.note ? h('span', { className: 'sbm' }, props.note) : null,
      )
    }

    function Panel() {
      // 调试钩子：页面里设 globalThis.__OWSO_THROW__ = 1 可验证错误边界是否生效
      if (globalThis.__OWSO_THROW__) throw new Error('owso panel debug throw')

      const [state, reload] = useSummary()
      const [busy, setBusy] = React.useState(false)
      const [toast, setToast] = React.useState(null)

      const onRefresh = React.useCallback(async () => {
        if (busy) return
        setBusy(true)
        setToast(null)
        try {
          const res = await fetch(`${API}refresh`, { method: 'POST' })
          const body = await res.json().catch(() => null)
          setToast(body || { ok: false, error: `HTTP ${res.status}` })
          await reload()
        } catch (error) {
          setToast({ ok: false, error: error?.message || String(error) })
        } finally {
          setBusy(false)
        }
      }, [busy, reload])

      const onOpen = React.useCallback(() => {
        window.open('/owso/dashboard', '_blank', 'noopener')
      }, [])

      const styleTag = h('style', { key: 'owso-css', dangerouslySetInnerHTML: { __html: CSS } })
      const d = state.data

      if (state.phase === 'loading') {
        return h('div', { className: 'ow' }, styleTag, h('div', { className: 'empty', style: { color: C.dim } }, t('loading')))
      }

      if (state.phase === 'empty' || state.phase === 'error') {
        const isErr = state.phase === 'error'
        return h(
          'div',
          { className: 'ow' },
          styleTag,
          h(
            'div',
            { className: 'empty' },
            h('div', { style: { fontSize: 14, fontWeight: 600, color: isErr ? C.up : C.txt } }, isErr ? t('failed') : t('empty')),
            h('div', { style: { fontSize: 12, color: C.dim, maxWidth: 460, lineHeight: '19px' } }, isErr ? state.error || '' : t('emptyHint')),
            h(
              'div',
              { style: { display: 'flex', gap: 8 } },
              h('button', { type: 'button', className: 'btn primary', onClick: onRefresh, disabled: busy }, busy ? t('refreshing') : t('refresh')),
              h('button', { type: 'button', className: 'btn', onClick: reload }, t('retry')),
            ),
          ),
        )
      }

      return h(
        'div',
        { className: 'ow' },
        styleTag,
        h(
          'div',
          { className: 'wrap' },
          safe('状态头', () => Header({ d, busy, toast, onRefresh, onOpen })),

          safe('分节·宏观', () => SectionBand({ title: '宏观', sub: '估值 · 杠杆 · 政策资金 · 风格' })),
          h('div', { className: 'grid mt' }, safe('估值与性价比', () => ValuationCard({ valuation: d.valuation }))),
          h('div', { className: 'grid mt' }, safe('风险水位', () => RiskCard({ items: d.risk }))),
          h('div', { className: 'grid mt' }, safe('两融余额', () => MarginChart({ margin: d.margin }))),
          h('div', { className: 'grid mt' }, safe('国家队 ETF 申购', () => NtaumCard({ ntaum: d.ntaum }))),
          h('div', { className: 'grid mt' }, safe('国家队 ETF 放量', () => EtfCard({ etf: d.etf }))),

          safe('分节·大盘', () => SectionBand({ title: '大盘', sub: '指数 · 活筹 · 广度 · 情绪', note: '全市场口径' })),
          safe('读数条', () => ReadStrip({ items: d.readHtml || d.read })),
          safe('核心读数', () => KpiGrid({ items: d.kpi })),
          h('div', { className: 'grid mt' }, safe('上证指数', () => KlineChart({ kline: d.kline }))),
          h('div', { className: 'grid mt' }, safe('上证 60 日', () => KlineChart({ kline: d.kline, zoom: 60 }))),
          h('div', { className: 'grid mt' }, safe('0AMV 图', () => AmvChart({ amv: d.amv }))),
          h('div', { className: 'grid mt' }, safe('0AMV 60 日', () => AmvChart({ amv: d.amv, zoom: 60 }))),
          h(
            'div',
            { className: 'grid mt' },
            safe('市场广度', () => BreadthChart({ breadth: d.breadth })),
            safe('涨跌分布', () => DistChart({ dist: d.dist })),
          ),
          h(
            'div',
            { className: 'grid mt' },
            safe('情绪温度', () => MoodCard({ limit: d.limit })),
            safe('风格四象限', () => StyleCard({ style: d.style })),
          ),
          h('div', { className: 'grid mt' }, safe('大小盘', () => SizeCard({ size: d.size }))),

          safe('分节·板块', () => SectionBand({ title: '板块', sub: '申万强弱 · 轮动 · 资金 · 涨停梯队', note: '31 个申万一级' })),
          h('div', { className: 'grid mt' }, safe('申万强弱', () => IndustryCard({ industry: d.industry }))),
          h(
            'div',
            { className: 'grid mt' },
            safe('复盘轮动', () => Rot7Card({ review7: d.review7 })),
            safe('复盘资金', () => Flow7Card({ review7: d.review7 })),
          ),
          h(
            'div',
            { className: 'grid mt' },
            safe('复盘题材', () => Theme7Card({ review7: d.review7 })),
            safe('复盘每日', () => Daily7Card({ review7: d.review7 })),
          ),
          h('div', { className: 'grid mt' }, safe('复盘情绪', () => Emotion7Card({ review7: d.review7 }))),
          h('div', { className: 'grid mt' }, safe('涨停梯队', () => LadderCard({ lim: d.lim, limit: d.limit }))),

          safe('分节·短线', () => SectionBand({
            title: '短线增强 · 同花顺 × 本地',
            sub: '涨停池 · 连板晋级 · 强势板块 · 人气榜 · 龙虎榜',
            note: d.short
              ? `THS ${md(d.short.thsD || '')}${d.short.lag ? ` · 滞后 ${d.short.lag} 日` : ''}${d.short.lhbD ? ` · LHB ${md(d.short.lhbD)}` : ''}`
              : '',
          })),
          h('div', { className: 'grid mt' }, safe('THS 情绪指数', () => ShortSpecialCard({ short: d.short }))),
          h('div', { className: 'grid mt' }, safe('涨停全览', () => ShortPoolCard({ short: d.short }))),
          h(
            'div',
            { className: 'grid mt' },
            safe('连板梯队·THS', () => ShortLadderCard({ short: d.short })),
            safe('人气榜', () => ShortHotCard({ short: d.short })),
          ),
          h(
            'div',
            { className: 'grid mt' },
            safe('强势概念', () => ShortSectorCard({ short: d.short, kind: 'concept' })),
            safe('强势行业', () => ShortSectorCard({ short: d.short, kind: 'ind' })),
          ),
          h('div', { className: 'grid mt' }, safe('龙虎榜', () => ShortLhbCard({ short: d.short }))),

          safe('分节·个股', () => SectionBand({ title: '个股', sub: '涨停分布 · 主力资金', note: '当日' })),
          h(
            'div',
            { className: 'grid mt' },
            safe('复盘涨停', () => Zt7Card({ review7: d.review7 })),
            safe('复盘个股资金', () => MfCard({ review7: d.review7 })),
          ),

          safe('口径脚注', () => Foot({ html: d.foot })),
        ),
      )
    }

    // ------------------------------------------------------------------- apply

    function apply(ctx) {
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL, order: 8, label: () => LABEL[lang] || LABEL.zh },
          function Icon(props) {
            const size = (props && props.size) || 18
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
              h('path', { key: 'l', d: 'M3 17l4-5 3.5 3L15 9l3 2.5' }),
              h('path', { key: 'b', d: 'M4 21v-3M9 21v-4M14 21v-3.5M19 21v-5' }),
              h('path', { key: 'a', d: 'M3 4v17h18' }),
            )
          },
        ),
      )
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, Guarded))

      ctx.inject(['locale'], (c) => {
        try {
          lang = c.locale.getSnapshot()?.active || 'zh'
          c.on('locale/change', (snapshot) => {
            lang = snapshot?.active || 'zh'
          })
        } catch {
          /* locale 服务版本差异 */
        }
      })
    }

    module.exports.isPlugin = true
    module.exports.inject = ['slots']
    module.exports.apply = apply
    return module.exports
  },
})
