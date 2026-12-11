# audit.py -- deep completeness audit of the three quant databases.
#
# Slow on purpose (exact COUNT(*) over 16 M-row tables is 3-6 s each), so the
# plugin runs this only on demand and caches the result. The panel's polling
# path uses probe.py instead.
#
#   python audit.py [--db main|basic|limit] [--json]
#
# Checks per table:
#   rows        exact COUNT(*)
#   span        MIN/MAX(trade_date)
#   expected    trading days the vendor calendar says should exist in that span
#   present     distinct trade_date values actually stored
#   missing     expected - present, with the first 60 dates + a per-year tally
#   dupes       unique (ts_code, trade_date) index? if not, sampled in the last
#               30 open days
#   thin        recent days whose row count is < 60% of the median (partial load)

import json
import os
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import quantlib as q  # noqa: E402

MAX_LISTED_DATES = 60
THIN_RATIO = 0.6
RECENT_WINDOW = 30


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


def norm(day):
    return None if day is None else str(day).replace('-', '')


def unique_key_index(con, table):
    """Describe a UNIQUE index on exactly (ts_code, trade_date), if any."""
    try:
        rows = con.execute('PRAGMA index_list(%s)' % table).fetchall()
    except Exception:
        return None
    for row in rows:
        # seq, name, unique, origin, partial
        if len(row) < 3 or not row[2]:
            continue
        idx = row[1]
        cols = [r[2] for r in con.execute('PRAGMA index_info(%s)' % idx).fetchall()]
        if [c.lower() for c in cols] == ['ts_code', 'trade_date']:
            return {'index': idx, 'columns': cols, 'partial': bool(row[4]) if len(row) > 4 else False}
    return None


def count_rows(con, table):
    try:
        return int(con.execute('SELECT COUNT(*) FROM %s' % table).fetchone()[0])
    except Exception:
        return None


def stored_date_dash(day):
    """Render a normalized YYYYMMDD day as YYYY-MM-DD.

    The audit compares normalized dates everywhere, but the SQL predicate runs
    against the stored text: passing '20050601' to a YYYY-MM-DD column matches
    nothing ('-' sorts before '0'), which would report a fully missing table.
    """
    text = str(day) if day is not None else None
    if text and len(text) == 8 and '-' not in text:
        return '%s-%s-%s' % (text[:4], text[4:6], text[6:])
    return text


def distinct_days(con, table, lo, style='plain'):
    """Distinct stored trade_date values, >= lo (lo is normalized YYYYMMDD)."""
    sql = 'SELECT DISTINCT trade_date FROM %s WHERE trade_date >= ?' % table
    bound = stored_date_dash(lo) if style == 'dash' else lo
    return {norm(r[0]) for r in con.execute(sql, (bound,)) if r[0] is not None}


def recent_counts(con, table, style, recent_days):
    if not recent_days:
        return {}
    start = recent_days[0]
    if style != 'dash':
        start = start.replace('-', '')
    sep = " LIKE '%-%'" if style == 'dash' else ''
    sql = 'SELECT trade_date, COUNT(*) FROM %s WHERE trade_date >= ?%s GROUP BY trade_date' % (
        table,
        sep,
    )
    out = {}
    for d, n in con.execute(sql, (start,)):
        out[norm(d)] = int(n)
    return out


def audit_table(con, table, days, target, recent_days):
    info = {'name': table, 'exists': True, 'error': None}
    try:
        sample = con.execute('SELECT trade_date FROM %s WHERE trade_date IS NOT NULL LIMIT 1' % table).fetchone()
        style = 'dash' if sample and '-' in str(sample[0]) else 'plain'
        t0 = time.time()
        info['rows'] = count_rows(con, table)
        info['countMs'] = int((time.time() - t0) * 1000)

        mn, mx = con.execute('SELECT MIN(trade_date), MAX(trade_date) FROM %s' % table).fetchone()
        lo, hi = norm(mn), norm(mx)
        info['minDate'], info['maxDate'] = lo, hi

        if lo and hi:
            expected = [d for d in days if lo <= d <= hi]
            present = distinct_days(con, table, lo, style)
            present_in_span = {d for d in present if lo <= d <= hi}
            missing = [d for d in expected if d not in present_in_span]
            info['expected'] = len(expected)
            info['present'] = len(present_in_span)
            info['missingCount'] = len(missing)
            info['missingPct'] = round(100.0 * len(missing) / len(expected), 2) if expected else 0.0
            info['coveragePct'] = (
                round(100.0 * len(present_in_span) / len(expected), 2) if expected else None
            )
            info['missingDates'] = [d for d in missing[:MAX_LISTED_DATES]]
            by_year = {}
            for d in missing:
                key = d[:4]
                by_year[key] = by_year.get(key, 0) + 1
            info['missingByYear'] = by_year
            # expected days beyond the stored max (i.e. still unpublished)
            beyond = [d for d in days if d > hi and d <= target]
            info['expectedAfterMax'] = len(beyond)
        else:
            info.update(
                expected=None, present=None, missingCount=None, missingPct=None,
                coveragePct=None, missingDates=[], missingByYear={}, expectedAfterMax=None,
            )

        uniq = unique_key_index(con, table)
        if uniq:
            info['dupes'] = 0
            info['dupeNote'] = 'unique index %s(ts_code, trade_date) enforces uniqueness' % uniq['index']
        else:
            info['dupeNote'] = 'no unique (ts_code, trade_date) index; sampled recent %d days' % RECENT_WINDOW
            try:
                start = recent_days[0]
                if style != 'dash':
                    start = start.replace('-', '')
                row = con.execute(
                    'SELECT ts_code, trade_date, COUNT(*) c FROM %s WHERE trade_date >= ? '
                    'GROUP BY ts_code, trade_date HAVING c > 1 LIMIT 1' % table,
                    (start,),
                ).fetchone()
                info['dupes'] = 0 if row is None else 'found'
            except Exception as exc:
                info['dupes'] = None
                info['dupeNote'] += ' (sample failed: %s)' % exc.__class__.__name__

        counts = recent_counts(con, table, style, recent_days)
        values = [counts.get(d, 0) for d in recent_days]
        positive = [v for v in values if v > 0]
        median = statistics.median(positive) if positive else 0
        info['medianRecent'] = int(median) if median else 0
        thin = []
        for d in recent_days:
            n = counts.get(d, 0)
            if n == 0 or (median and n < median * THIN_RATIO):
                thin.append([d, n])
        info['thin'] = thin
    except Exception as exc:
        info['exists'] = False
        info['error'] = '%s: %s' % (exc.__class__.__name__, exc)
    return info


def audit_db(spec, days, target, recent_days):
    entry = {
        'key': spec['key'],
        'label': spec['label'],
        'path': spec['path'],
        'exists': os.path.exists(spec['path']),
        'busy': q.busy_markers(spec['path']),
        'tables': [],
    }
    if not entry['exists']:
        entry['tables'] = [{'name': t, 'exists': False, 'error': 'db file missing'} for t in spec['tables']]
        return entry
    try:
        con = q.connect_ro(spec['path'])
    except Exception as exc:
        entry['error'] = '%s: %s' % (exc.__class__.__name__, exc)
        entry['tables'] = [{'name': t, 'exists': False, 'error': entry['error']} for t in spec['tables']]
        return entry
    try:
        for table in spec['tables']:
            if q.has_table(con, table):
                entry['tables'].append(audit_table(con, table, days, target, recent_days))
            else:
                entry['tables'].append({'name': table, 'exists': False, 'error': 'table missing'})
    finally:
        con.close()

    broken = [t for t in entry['tables'] if not t.get('exists')]
    stale = [t for t in entry['tables'] if (t.get('missingCount') or 0) > 0]
    entry['verdict'] = 'broken' if broken else 'gaps' if stale else 'ok'
    entry['gapTotal'] = sum((t.get('missingCount') or 0) for t in entry['tables'])
    return entry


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


def main():
    t0 = time.time()
    now = time.time()
    only = arg('--db', '').strip()
    known = [s['key'] for s in q.DBS]
    if only and only not in known:
        fail('未知的库 %r，可选 %s' % (only, '/'.join(known)))
    days, cal_source = q.calendar_days()
    if not days:
        fail('交易日历为空：tushare 与本地库都没取到交易日，无法判断完整性')
    target, target_note = q.latest_closed(days, now)
    if not target:
        fail('无法确定目标交易日（日历覆盖 %s..%s）' % (days[0], days[-1]))
    recent = q.recent_open_days(days, target, RECENT_WINDOW)

    specs = [s for s in q.DBS if not only or s['key'] == only]
    payload = {
        'ok': True,
        'at': time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(now)),
        'target': target,
        'targetNote': target_note,
        'calendar': {
            'first': days[0] if days else None,
            'last': days[-1] if days else None,
            'days': len(days),
            'source': cal_source,
        },
        'recentDates': recent,
        'dbs': [audit_db(spec, days, target, recent) for spec in specs],
        'elapsedMs': 0,
    }
    payload['elapsedMs'] = int((time.time() - t0) * 1000)
    print(json.dumps(payload, ensure_ascii=False))


if __name__ == '__main__':
    main()
