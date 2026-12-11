# quantlib.py -- shared helpers for the quant-db-refresh plugin probes.
#
# Kept dependency-free on purpose: only the stdlib (sqlite3 / json / urllib),
# so it runs with the workspace venv python or any python 3.9+.
#
# Two entry points use this module:
#   probe.py  -- fast, cached read of "what is in the three DBs right now"
#   audit.py  -- deep completeness audit (exact row counts + missing dates)
#
# ASCII-only: the .ps1 caller reads files as GBK on this box, and keeping the
# python sources plain ASCII removes one whole class of mojibake risk.

import json
import os
import sqlite3
import sys
import time
import urllib.error
import urllib.request

ROOT = os.environ.get('QUANT_ROOT') or r'E:\Quant'
SCRIPTS = os.path.join(ROOT, 'scripts')
CACHE_DIR = os.path.join(ROOT, '.cache')
TOKEN_FILE = os.path.join(ROOT, '.secrets', 'tushare_token.txt')
TUSHARE_URL = 'http://api.tushare.pro'

# ---------------------------------------------------------------- db inventory

DB_MAIN = os.environ.get('QUANT_DB') or r'E:\Quant\db\local_kline.db'
DB_BASIC = os.path.join(ROOT, 'data', 'daily_basic.db')
DB_LIMIT = os.path.join(ROOT, 'data', 'stk_limit.db')
DB_FIN = os.path.join(ROOT, 'data', 'finance.db')
DB_EVENT = os.path.join(ROOT, 'data', 'event.db')
DB_REF = os.path.join(ROOT, 'data', 'ref.db')

# The workspace keeps the canonical paths in scripts/db_config.py (it also
# honours QUANT_DB). Reuse it when importable so the two never disagree.
if SCRIPTS not in sys.path:
    sys.path.insert(0, SCRIPTS)
try:  # pragma: no cover - optional
    import db_config as _dc  # type: ignore

    DB_MAIN = os.environ.get('QUANT_DB') or getattr(_dc, 'DB_MAIN', DB_MAIN)
    DB_BASIC = getattr(_dc, 'DB_BASIC', DB_BASIC)
    DB_LIMIT = getattr(_dc, 'DB_LIMIT', DB_LIMIT)
    DB_FIN = getattr(_dc, 'DB_FIN', DB_FIN)
    DB_EVENT = getattr(_dc, 'DB_EVENT', DB_EVENT)
    DB_REF = getattr(_dc, 'DB_REF', DB_REF)
    if not os.path.exists(TOKEN_FILE):
        _tok = getattr(_dc, 'TOKEN', '')
        if _tok and os.path.exists(str(_tok)):
            TOKEN_FILE = str(_tok)
except Exception:
    pass

# db_config hands back pathlib.Path on this box; the rest of the plugin (and the
# JSON it emits) wants plain strings.
DB_MAIN, DB_BASIC, DB_LIMIT = str(DB_MAIN), str(DB_BASIC), str(DB_LIMIT)
DB_FIN, DB_EVENT, DB_REF = str(DB_FIN), str(DB_EVENT), str(DB_REF)

# key / label / role / table list / vendor publication window (the hard lower
# bound the schedule editor enforces, mirrored in lib/index.js WINDOWS).
DBS = [
    {
        'key': 'main',
        'label': 'local_kline.db',
        'role': '主库 · 日线 / 复权因子 / ETF / 基金复权',
        'desc': '行情主库：A 股与 ETF 的日线 OHLCV，加复权因子。回测的价量来源。',
        'path': DB_MAIN,
        'tables': ['daily', 'adj_factor', 'etf_daily', 'fund_adj'],
        'batch': 'evening',
        'published': 'daily 与 etf_daily 每交易日 16:00-17:00，adj_factor 次日 08:30-09:30',
    },
    {
        'key': 'basic',
        'label': 'daily_basic.db',
        'role': '每日指标 · 市值 / 换手 / PE / PB',
        'desc': '每日指标库：市值、换手率、量比、PE/PB/PS/股息率、股本结构。选股与估值因子来源。',
        'path': DB_BASIC,
        'tables': ['daily_basic'],
        'batch': 'evening',
        'published': '每交易日 17:00-19:00',
    },
    {
        'key': 'limit',
        'label': 'stk_limit.db',
        'role': '涨跌停价 · up_limit / down_limit',
        'desc': '涨跌停价库：每股每日的昨收、涨停价、跌停价。判断一字板/可成交性用。',
        'path': DB_LIMIT,
        'tables': ['stk_limit'],
        'batch': 'evening',
        'published': '每交易日 19:00 前后（保守按 19:30 计）',
    },
]

# Extra DBs built 2026-11-27: finance / event / ref. They carry a different
# cadence (quarterly report periods, intraday events, one-off snapshots), so
# they are NOT part of the trading-day freshness check in DBS above; probe.py
# reports them under `extra` with a cadence-appropriate verdict.
DBS_EXTRA = [
    {
        'key': 'fin',
        'label': 'finance.db',
        'role': '财务 · 三大报表 / 财务指标 / 股东',
        'desc': '财务库：利润表、资产负债表、现金流量表、财务指标、业绩预告快报、分红、十大股东与股东户数。基本面选股与排雷的来源。',
        'path': DB_FIN,
        'cadence': 'quarterly',
        'published': '按报告期披露：一季报/中报/三季报/年报，公告后当日可抓',
        'tables': [
            'income', 'balancesheet', 'cashflow', 'fina_indicator', 'fina_audit',
            'forecast', 'express', 'dividend', 'top10_holders', 'top10_floatholders',
            'stk_holdernumber', 'stk_holdertrade',
        ],
    },
    {
        'key': 'event',
        'label': 'event.db',
        'role': '事件 · 资金流 / 龙虎榜 / 涨跌停 / 两融 / 指数',
        'desc': '事件库：个股与板块资金流、北向资金、龙虎榜与机构席位、涨跌停与炸板、两融明细、大宗交易、限售解禁、回购质押、指数日线与月频权重、申万中信行业行情、筹码分布、基金净值。',
        'path': DB_EVENT,
        'cadence': 'daily',
        'published': '每交易日 18:00-20:00（龙虎榜 20:00 左右、资金流 19:00 前后）',
        'tables': [
            'moneyflow', 'moneyflow_dc', 'moneyflow_hsgt', 'hsgt_top10', 'top_list',
            'top_inst', 'limit_list_d', 'margin', 'margin_detail', 'share_float',
            'repurchase', 'pledge_stat', 'block_trade', 'index_daily',
            'index_dailybasic', 'index_weight', 'sw_daily', 'ci_daily', 'fund_nav',
            'cyq_perf',
        ],
    },
    {
        'key': 'ref',
        'label': 'ref.db',
        'role': '参考 · 股票 / 指数 / 板块 / 基金 / 可转债',
        'desc': '参考库：股票列表与公司资料、曾用名、沪深港通标的、指数基本信息与成分权重、申万/中信/同花顺板块与成分、ETF 与基金列表、可转债基础信息。低频全量快照。',
        'path': DB_REF,
        'cadence': 'snapshot',
        'published': '低频：新上市/新板块/新基金时不定期更新',
        'tables': [
            'stock_basic', 'stock_company', 'namechange', 'hs_const', 'index_basic',
            'index_classify', 'index_member_all', 'ths_index', 'ths_member',
            'etf_basic', 'etf_index', 'fund_basic', 'cb_basic',
        ],
    },
]

ALL_DBS = DBS + DBS_EXTRA

# One-line meaning per table, shown under the row counts in the panel.
TABLE_NOTES = {
    'daily': 'A 股日线：开高低收、成交量额（未复权）',
    'adj_factor': '复权因子：后复权累计因子，用它换算前/后复权价',
    'etf_daily': 'ETF 日线行情，字段同 daily',
    'fund_adj': '基金复权因子（含 ETF）',
    'daily_basic': '每日指标：市值 / 换手 / 量比 / PE / PB / PS / 股息率 / 股本',
    'stk_limit': '每日涨跌停价：昨收、涨停价、跌停价',
    '_fetched': '辅助表：已抓取完成的交易日 / 报告期清单（断点续抓用）',
    # finance.db
    'income': '利润表：营业收入、成本费用、营业利润、净利润、EBITDA',
    'balancesheet': '资产负债表：总资产、负债、股东权益、货币资金、有息负债',
    'cashflow': '现金流量表：经营 / 投资 / 筹资净现金流、自由现金流',
    'fina_indicator': '财务指标：ROE / ROA / 毛利率 / 负债率 / 周转率 / 同比增速',
    'fina_audit': '审计意见：审计机构与意见类型（排雷用）',
    'forecast': '业绩预告：预告类型与净利润变动区间',
    'express': '业绩快报：营收、利润、总资产与净资产快报数',
    'dividend': '分红送股：每股分红、送转比例、除权除息与派息日',
    'top10_holders': '十大股东：持股数量、比例、变动',
    'top10_floatholders': '十大流通股东：持股数量、比例、变动',
    'stk_holdernumber': '股东户数：报告期末股东总数（筹码集中度）',
    'stk_holdertrade': '股东增减持：董监高与重要股东增减持明细',
    # event.db
    'moneyflow': '个股资金流（THS）：特大 / 大 / 中 / 小单买卖金额',
    'moneyflow_dc': '个股资金流（DC）：主力 / 超大 / 大 / 中 / 小单净额',
    'moneyflow_hsgt': '北向资金：沪股通 / 深股通 / 北向合计净流入',
    'hsgt_top10': '沪深股通十大成交股',
    'top_list': '龙虎榜每日统计：上榜原因、买卖金额、净买卖',
    'top_inst': '龙虎榜机构席位明细',
    'limit_list_d': '涨跌停与炸板：封板时间、开板次数、连板数',
    'margin': '两融交易汇总：融资融券余额与买入额（分市场）',
    'margin_detail': '两融明细：个股融资余额、买入额、偿还额',
    'share_float': '限售股解禁：解禁日期、数量、股东',
    'repurchase': '股票回购：回购进度、数量、金额区间',
    'pledge_stat': '股权质押统计：质押比例与质押次数',
    'block_trade': '大宗交易：成交价、折溢价、买卖营业部',
    'index_daily': '指数日线：开高低收与成交额',
    'index_dailybasic': '大盘指数每日指标：PE / PB / 换手 / 总市值',
    'index_weight': '指数成分权重（月频）',
    'sw_daily': '申万行业指数日线',
    'ci_daily': '中信行业指数日线',
    'fund_nav': '基金净值：单位净值、累计净值、复权净值',
    'cyq_perf': '每日筹码：获利比例、平均成本、90% 成本区间',
    # ref.db
    'stock_basic': '股票列表：代码、名称、行业、地区、上市日期',
    'stock_company': '公司资料：全称、主营、员工数、注册地与办公地',
    'namechange': '股票曾用名：改名日期与前后名称',
    'hs_const': '沪深港通标的名单',
    'index_basic': '指数基本信息：代码、名称、编制方、基期基点',
    'index_classify': '申万行业分类（L1/L2/L3）',
    'index_member_all': '申万行业成分（含一/二/三级）',
    'ths_index': '同花顺概念与行业板块列表',
    'ths_member': '同花顺板块成分股',
    'etf_basic': 'ETF 列表：跟踪指数、管理人、上市日',
    'etf_index': 'ETF 跟踪指数对照',
    'fund_basic': '公募基金列表：类型、管理人、托管人、费率',
    'cb_basic': '可转债基础信息：发行规模、票面利率、转股价、到期日',
}

# Calendar label for the aux table that records fetched days.
SIDE_TABLES = ['_fetched']


def db_by_key(key):
    for spec in DBS:
        if spec['key'] == key:
            return spec
    raise KeyError(key)


# ------------------------------------------------------------------- sqlite io

def connect_ro(path):
    """Read-only, mmap-backed handle. Raises FileNotFoundError / sqlite3.Error."""
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    con = sqlite3.connect('file:%s?immutable=1' % path, uri=True)
    con.execute('PRAGMA mmap_size=2147483648')
    con.execute('PRAGMA cache_size=-262144')
    con.execute('PRAGMA temp_store=MEMORY')
    return con


BUSY_MARKERS = ['.maintlock', '.new', '-wal', '-shm', '-journal']


def busy_markers(path):
    path = str(path)
    hits = []
    for suffix in BUSY_MARKERS:
        probe = path + suffix
        if os.path.exists(probe):
            hits.append(os.path.basename(probe))
    return hits


def has_table(con, name):
    row = con.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
    ).fetchone()
    return bool(row)


# ------------------------------------------------------------------- calendar

CAL_CACHE = os.path.join(CACHE_DIR, 'quant_calendar.json')
CAL_TTL_SEC = 6 * 3600


def _read_token():
    try:
        with open(TOKEN_FILE, 'r', encoding='utf-8') as fh:
            return fh.read().strip()
    except OSError:
        return ''


def tushare(api_name, params, fields=''):
    token = _read_token()
    if not token:
        raise RuntimeError('missing tushare token: %s' % TOKEN_FILE)
    body = json.dumps(
        {'api_name': api_name, 'token': token, 'params': params, 'fields': fields}
    ).encode('utf-8')
    req = urllib.request.Request(
        TUSHARE_URL, data=body, headers={'Content-Type': 'application/json'}
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        doc = json.loads(resp.read().decode('utf-8'))
    if doc.get('code') not in (0, None):
        raise RuntimeError('tushare %s failed: %s' % (api_name, doc.get('msg')))
    data = doc.get('data') or {}
    return data.get('fields') or [], data.get('items') or []


def _calendar_from_db():
    """Fallback: every date the main DB knows about, plus weekdays after it."""
    days = set()
    try:
        con = connect_ro(DB_MAIN)
        try:
            for (d,) in con.execute('SELECT DISTINCT trade_date FROM daily'):
                days.add(str(d))
        finally:
            con.close()
    except Exception:
        pass
    return days


def calendar_days(force=False, now=None):
    """Open trading days ('YYYYMMDD'), newest last, with the source tag.

    tushare trade_cal is the authority (the local qlib calendar file stopped at
    2026-11-06). Cached for 6 h; a DB-derived fallback keeps the panel working
    when the vendor API is unreachable.
    """
    now = now or time.time()
    cached = None
    if not force:
        try:
            with open(CAL_CACHE, 'r', encoding='utf-8') as fh:
                cached = json.load(fh)
        except (OSError, ValueError):
            cached = None
    if cached and now - float(cached.get('fetchedAt') or 0) < CAL_TTL_SEC:
        days = sorted(cached.get('days') or [])
        if days:
            return days, cached.get('source') or 'cache'

    days = []
    source = 'tushare'
    try:
        start = (time.strftime('%Y%m%d', time.localtime(now - 86400 * 365 * 22)))
        end = time.strftime('%Y%m%d', time.localtime(now + 86400 * 30))
        fields, items = tushare(
            'trade_cal',
            {'exchange': 'SSE', 'start_date': start, 'end_date': end},
            'cal_date,is_open',
        )
        idx = {name: i for i, name in enumerate(fields)}
        for it in items:
            if str(it[idx.get('is_open', 1)]) == '1':
                days.append(str(it[idx['cal_date']]))
        days = sorted(set(days))
    except Exception as exc:
        source = 'fallback-db (%s)' % exc.__class__.__name__
        days = sorted(_calendar_from_db())

    if days:
        try:
            os.makedirs(CACHE_DIR, exist_ok=True)
            with open(CAL_CACHE, 'w', encoding='utf-8') as fh:
                json.dump({'fetchedAt': now, 'source': source, 'days': days}, fh)
        except OSError:
            pass
    return days, source


def latest_closed(days, now=None):
    """Latest trading day whose end-of-day data the vendor should have published.

    Tushare publishes `daily` between 16:00 and 17:00, so before 16:00 local the
    latest closed day is still the previous one; after 16:00 today counts once it
    is an open day.
    """
    now = now or time.time()
    lt = time.localtime(now)
    today = time.strftime('%Y%m%d', lt)
    minutes = lt.tm_hour * 60 + lt.tm_min
    before_publish = minutes < 16 * 60
    past = [d for d in days if d < today] if before_publish else [d for d in days if d <= today]
    if not past:
        return today, 'empty-calendar'
    return past[-1], ('before-16:00' if before_publish else 'after-16:00')


def recent_open_days(days, end, count):
    """Last `count` open days that are <= end (inclusive), oldest first."""
    picked = [d for d in days if d <= end]
    return picked[-count:]


def lag_days(days, max_date, target=None):
    """How many open days the table is behind, counted up to `target`.

    Future calendar days (the vendor publishes the whole year ahead) must not
    count as backlog, otherwise every healthy DB looks 20+ days stale.
    """
    if not max_date:
        return None
    # Normalize: a YYYY-MM-DD cell would compare smaller than every YYYYMMDD
    # calendar day and produce a huge fake lag.
    anchor = str(max_date).replace('-', '')
    horizon = str(target).replace('-', '') if target else anchor
    return sum(1 for d in days if anchor < d <= horizon)


def main():
    days, source = calendar_days(force='--force' in sys.argv)
    target, note = latest_closed(days)
    print(
        json.dumps(
            {
                'calendar': {'days': len(days), 'first': days[0] if days else None,
                             'last': days[-1] if days else None, 'source': source},
                'target': target,
                'note': note,
                'dbs': [{'key': d['key'], 'path': d['path'], 'exists': os.path.exists(d['path'])}
                        for d in DBS],
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == '__main__':
    main()
