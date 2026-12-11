# probe.py -- fast, read-only snapshot of the three quant databases.
#
# Everything here is index-backed (MIN/MAX + one GROUP BY over a short date
# window), so a full probe costs well under a second even on the 3.4 GB main DB.
# Exact row counts and missing-date audits live in audit.py on purpose: they are
# 20-30 s of I/O and must not run on every panel poll.
#
#   python probe.py [--recent 30] [--json]
#
# Prints a single JSON document on stdout.

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import quantlib as q  # noqa: E402


def arg(name, default):
    argv = sys.argv[1:]
    if name in argv:
        i = argv.index(name)
        if i + 1 < len(argv):
            return argv[i + 1]
    for item in argv:
        if item.startswith(name + '='):
            return item.split('=', 1)[1]
    return default


def to_int(raw):
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


RECENT_RAW = arg('--recent', '30')
RECENT_INT = to_int(RECENT_RAW)
RECENT = max(5, min(120, RECENT_INT)) if RECENT_INT is not None else None


def fail(message, code=2):
    """Structured failure instead of a traceback: the Node side parses stdout."""
    payload = {
        'ok': False,
        'at': time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(time.time())),
        'error': message,
        'dbs': [],
        'recentDates': [],
        'elapsedMs': 0,
    }
    print(json.dumps(payload, ensure_ascii=False))
    sys.exit(code)


DATE_COLS = ('trade_date', 'nav_date', 'end_date', 'ann_date', 'float_date',
             'in_date', 'start_date', 'record_date', 'ex_date', 'imp_ann_date')


def pick_date_col(con, table):
    try:
        cols = [str(r[1]) for r in con.execute('PRAGMA table_info(%s)' % table)]
    except Exception:
        return None
    for name in DATE_COLS:
        if name in cols:
            return name
    return None


def date_fmt(con, table, column='trade_date'):
    """trade_date is stored as 'YYYYMMDD' today, but keep '-' layouts working."""
    try:
        row = con.execute('SELECT %s FROM %s LIMIT 1' % (column, table)).fetchone()
    except Exception:
        return '%Y%m%d', None
    if not row or row[0] is None:
        return '%Y%m%d', None
    return ('%Y-%m-%d' if '-' in str(row[0]) else '%Y%m%d'), str(row[0])


def fmt_day(day, style):
    if not day:
        return None
    day = str(day)
    if style == '%Y-%m-%d':
        return day if '-' in day else '%s-%s-%s' % (day[:4], day[4:6], day[6:8])
    return day.replace('-', '')


def table_info(con, table, recent_days, date_col=None):
    """min/max date + per-date row counts over the recent window."""
    out = {'name': table, 'exists': True, 'error': None}
    out['note'] = q.TABLE_NOTES.get(table)
    try:
        col = date_col or pick_date_col(con, table)
        style, _sample = date_fmt(con, table, col or 'trade_date')
        cols = [str(r[1]) for r in con.execute('PRAGMA table_info(%s)' % table)]
        out['columns'] = cols
        out['dateCol'] = col
        if not col:
            out['minDate'] = None
            out['maxDate'] = None
            out['recent'] = []
            out['lastCount'] = None
            return out
        mn, mx = con.execute('SELECT MIN(%s), MAX(%s) FROM %s' % (col, col, table)).fetchone()
        out['minDate'] = fmt_day(mn, style)
        out['maxDate'] = fmt_day(mx, style)
        counts = {}
        if recent_days:
            start = fmt_day(recent_days[0], style)
            sep = " LIKE '%-%'" if style == '%Y-%m-%d' else ''
            sql = 'SELECT %s, COUNT(*) FROM %s WHERE %s >= ?%s GROUP BY %s' % (
                col, table, col, sep, col)
            for d, n in con.execute(sql, (start,)):
                counts[fmt_day(d, style)] = int(n)
        out['recent'] = [[d, counts.get(d, 0)] for d in (recent_days or [])]
        out['lastCount'] = counts.get(recent_days[-1], 0) if recent_days else None
    except Exception as exc:  # missing table, locked file, corrupt page
        out['exists'] = False
        out['error'] = '%s: %s' % (exc.__class__.__name__, exc)
    return out


def main():
    t0 = time.time()
    now = time.time()
    if RECENT is None:
        fail('--recent 只接受 5-120 的整数，收到 %r' % (RECENT_RAW,))
    days, cal_source = q.calendar_days()
    if not days:
        fail('交易日历为空：tushare 与本地库都没取到交易日，无法判断目标交易日')
    target, target_note = q.latest_closed(days, now)
    if not target:
        fail('无法确定目标交易日（日历覆盖 %s..%s）' % (days[0], days[-1]))
    recent = q.recent_open_days(days, target, RECENT)

    payload = {
        'ok': True,
        'at': time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(now)),
        'today': time.strftime('%Y%m%d', time.localtime(now)),
        'target': target,
        'targetNote': target_note,
        'calendar': {
            'first': days[0] if days else None,
            'last': days[-1] if days else None,
            'days': len(days),
            'source': cal_source,
        },
        'recentDates': recent,
        'dbs': [],
        'elapsedMs': 0,
    }

    for spec in q.DBS:
        entry = {
            'key': spec['key'],
            'label': spec['label'],
            'role': spec['role'],
            'desc': spec.get('desc') or spec['role'],
            'path': spec['path'],
            'batch': spec['batch'],
            'published': spec['published'],
            'tables': [],
        }
        path = spec['path']
        entry['exists'] = os.path.exists(path)
        if entry['exists']:
            st = os.stat(path)
            entry['sizeGb'] = round(st.st_size / 1024.0 ** 3, 2)
            entry['mtime'] = time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(st.st_mtime))
        else:
            entry['sizeGb'] = None
            entry['mtime'] = None

        busy = q.busy_markers(path)
        entry['busy'] = busy

        if entry['exists']:
            try:
                con = q.connect_ro(path)
                try:
                    for table in spec['tables']:
                        if q.has_table(con, table):
                            entry['tables'].append(table_info(con, table, recent))
                        else:
                            entry['tables'].append(
                                {'name': table, 'exists': False, 'error': 'table missing'}
                            )
                    entry['side'] = {}
                    for table in q.SIDE_TABLES:
                        if q.has_table(con, table):
                            try:
                                n = con.execute('SELECT COUNT(*) FROM %s' % table).fetchone()[0]
                                entry['side'][table] = int(n)
                            except Exception:
                                pass
                finally:
                    con.close()
            except Exception as exc:
                entry['tables'] = [
                    {'name': t, 'exists': False, 'error': '%s: %s' % (exc.__class__.__name__, exc)}
                    for t in spec['tables']
                ]
                entry['error'] = '%s: %s' % (exc.__class__.__name__, exc)

        maxes = [t.get('maxDate') for t in entry['tables'] if t.get('maxDate')]
        entry['maxDate'] = max(maxes) if maxes else None
        entry['lagDays'] = q.lag_days(days, entry['maxDate'], target) if entry['maxDate'] else None
        entry['state'] = (
            'missing'
            if not entry['exists']
            else 'busy'
            if busy
            else 'stale'
            if (entry['lagDays'] or 0) > 0
            else 'fresh'
        )
        payload['dbs'].append(entry)

    payload['extra'] = extra_block(now, target, days)
    payload['elapsedMs'] = int((time.time() - t0) * 1000)
    print(json.dumps(payload, ensure_ascii=False))


def latest_quarter(now):
    """最近一个已结束的报告期（YYYYMMDD），用于财务库的新鲜度判断。"""
    lt = time.localtime(now)
    today = '%04d%02d%02d' % (lt.tm_year, lt.tm_mon, lt.tm_mday)
    for mmdd in ('1231', '0930', '0630', '0331'):
        p = '%04d%s' % (lt.tm_year, mmdd)
        if p <= today:
            return p
    return '%04d0331' % (lt.tm_year - 1)


def quarters_between(lo, hi):
    """(lo, hi] 之间的报告期个数；hi <= lo 时为 0。"""
    if not lo or not hi or hi <= lo:
        return 0
    n = 0
    y, q = int(lo[:4]), (int(lo[4:6]) - 1) // 3
    while True:
        q += 1
        if q > 4:
            y, q = y + 1, 1
        p = '%04d%s' % (y, ('0331', '0630', '0930', '1231')[q - 1])
        if p > hi:
            return n
        n += 1


def api_coverage(con):
    """按接口统计 _fetched：抓到的 target 数、其中真有数据的、单位、最早/最晚 target。"""
    out = []
    rows = con.execute(
        'SELECT api, COUNT(*), SUM(CASE WHEN rows > 0 THEN 1 ELSE 0 END),'
        ' MIN(target), MAX(target) FROM _fetched GROUP BY api ORDER BY api').fetchall()
    for api, total, done, first, last in rows:
        first = first or ''
        if first.startswith('range:'):
            unit = 'range'
        elif len(first) == 8 and first.isdigit():
            unit = 'date'
        else:
            unit = 'code'
        out.append({
            'api': api,
            'total': int(total or 0),
            'done': int(done or 0),
            'unit': unit,
            'first': first,
            'last': last or '',
        })
    return out


def extra_block(now, target, days):
    """finance / event / ref：结构与 DBS 类似，但新鲜度按各自 cadence 判断。"""
    out = []
    period = latest_quarter(now)
    for spec in q.DBS_EXTRA:
        entry = {
            'key': spec['key'],
            'label': spec['label'],
            'role': spec['role'],
            'desc': spec.get('desc') or spec['role'],
            'path': spec['path'],
            'cadence': spec['cadence'],
            'published': spec['published'],
            'tables': [],
        }
        path = spec['path']
        entry['exists'] = os.path.exists(path)
        if entry['exists']:
            st = os.stat(path)
            entry['sizeGb'] = round(st.st_size / 1024.0 ** 3, 3)
            entry['mtime'] = time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(st.st_mtime))
        else:
            entry['sizeGb'] = None
            entry['mtime'] = None
        busy = q.busy_markers(path)
        entry['busy'] = busy

        if entry['exists']:
            try:
                con = q.connect_ro(path)
                try:
                    for table in spec['tables']:
                        if q.has_table(con, table):
                            entry['tables'].append(table_info(con, table, None))
                        else:
                            entry['tables'].append(
                                {'name': table, 'exists': False, 'error': 'table missing'})
                    if q.has_table(con, '_fetched'):
                        row = con.execute('SELECT MAX(at) FROM _fetched').fetchone()
                        entry['lastFetched'] = row[0] if row else None
                        entry['fetchedMarks'] = con.execute(
                            'SELECT COUNT(*) FROM _fetched WHERE rows > 0').fetchone()[0]
                        # 每个接口抓了多少个 target：日期型 target 的数字就是"抓了几天"，
                        # 行数为 0 的标记不算（那只是问过、当时没数据）。面板据此能看出
                        # 某个接口是不是只有最近几天，而不是被"表有数据"蒙混过去。
                        entry['apis'] = api_coverage(con)
                finally:
                    con.close()
            except Exception as exc:
                entry['error'] = '%s: %s' % (exc.__class__.__name__, exc)
                # 抓取进程正在写库时，immutable=1 的读会看到半截页，报
                # "database disk image is malformed"。那不是损坏，只是读得不完整，
                # 用 partialRead 标出来，别让面板把正在写库的表说成坏表。
                if busy:
                    entry['partialRead'] = True

        # 行情类表用 trade_date/nav_date 的最新值；事件公告类表（ann_date/end_date）
        # 可能带未来日期（回购计划到期日），不能拿来做"落后几天"的基准。
        market_maxes = [t.get('maxDate') for t in entry['tables']
                        if t.get('maxDate') and t.get('dateCol') in ('trade_date', 'nav_date')]
        all_maxes = [t.get('maxDate') for t in entry['tables'] if t.get('maxDate')]
        entry['maxDate'] = max(market_maxes) if market_maxes else (max(all_maxes) if all_maxes else None)
        entry.setdefault('lastFetched', None)
        entry['tablesWithData'] = sum(1 for t in entry['tables'] if t.get('exists'))
        entry['tablesTotal'] = len(spec['tables'])
        # 覆盖深度：日期型接口里抓得最少的那几个。正常接口之间有差别（ETF 净值、
        # 筹码 2018 年才有），所以只在"少一个数量级"时点名，不当成判决。
        apis = [a for a in entry.get('apis') or [] if a['unit'] == 'date']
        entry['apis'] = entry.get('apis') or []
        # 只对"日频"库比较覆盖深度。财务库的 87 个报告期和分红公告的 3,751 个交易日
        # 不是同一量纲，拿它们互相比会把正常库说成"抓得薄"。
        if apis and spec['cadence'] == 'daily':
            deepest = max(a['done'] for a in apis)
            entry['coverageDeepest'] = deepest
            entry['thinApis'] = [
                {'api': a['api'], 'done': a['done']}
                for a in sorted(apis, key=lambda x: x['done'])
                if deepest >= 50 and a['done'] * 10 < deepest
            ][:6]
        else:
            entry['coverageDeepest'] = max([a['done'] for a in apis], default=None)
            entry['thinApis'] = []

        if not entry['exists']:
            entry['state'] = 'missing'
            entry['lagDays'] = None
        elif busy:
            entry['state'] = 'busy'
        elif spec['cadence'] == 'snapshot':
            # 快照库没有"交易日"概念：给最后一次抓取距今的小时数，超过两天才算旧。
            age = None
            if entry.get('lastFetched'):
                try:
                    ts = time.mktime(time.strptime(entry['lastFetched'][:19], '%Y-%m-%d %H:%M:%S'))
                    age = int((now - ts) / 3600)
                except Exception:
                    age = None
            entry['snapshotAgeHours'] = age
            entry['lagDays'] = None
            entry['state'] = 'snapshot' if (age is None or age <= 48) else 'stale'
        elif spec['cadence'] == 'quarterly':
            lag = quarters_between(entry['maxDate'], period) if entry['maxDate'] else None
            entry['lagDays'] = None
            entry['lagPeriods'] = lag
            entry['expected'] = period
            entry['state'] = 'stale' if (lag is None or lag > 0) else 'fresh'
        else:  # daily
            entry['lagDays'] = q.lag_days(days, entry['maxDate'], target) if entry['maxDate'] else None
            entry['state'] = 'stale' if (entry['lagDays'] is None or entry['lagDays'] > 0) else 'fresh'
        out.append(entry)
    return out


if __name__ == '__main__':
    main()
