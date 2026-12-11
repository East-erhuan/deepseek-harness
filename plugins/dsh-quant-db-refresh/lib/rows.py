# rows.py -- exact row counts for every table in the six quant databases.
#
# COUNT(*) on the big three is 5-6 s each (16M rows apiece), so this is a
# deliberate, on-demand job: the panel serves the last snapshot (see
# ROWS_FILE in lib/index.js) and only re-runs it when the user asks or when a
# full audit happens to produce fresher numbers.
#
#   python rows.py [--db main|basic|limit|fin|event|ref]
#
# Prints a single JSON document on stdout.

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import quantlib as q  # noqa: E402


def arg(name, default=None):
    argv = sys.argv[1:]
    if name in argv:
        i = argv.index(name)
        if i + 1 < len(argv):
            return argv[i + 1]
    for item in argv:
        if item.startswith(name + '='):
            return item.split('=', 1)[1]
    return default


WANT = arg('--db')


def fail(message, code=2):
    payload = {
        'ok': False,
        'at': time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(time.time())),
        'error': message,
        'dbs': [],
        'totalRows': None,
        'elapsedMs': 0,
    }
    print(json.dumps(payload, ensure_ascii=False))
    sys.exit(code)


def count_table(con, table):
    row = {'name': table, 'note': q.TABLE_NOTES.get(table), 'rows': None, 'countMs': None, 'error': None}
    t0 = time.time()
    try:
        row['rows'] = int(con.execute('SELECT COUNT(*) FROM %s' % table).fetchone()[0])
    except Exception as exc:  # missing table, locked file, corrupt page
        row['error'] = '%s: %s' % (exc.__class__.__name__, exc)
    row['countMs'] = int((time.time() - t0) * 1000)
    return row


def main():
    t0 = time.time()
    specs = [s for s in q.ALL_DBS if not WANT or s['key'] == WANT]
    if not specs:
        fail("未知的库 %r，可选 main/basic/limit/fin/event/ref" % (WANT,))

    payload = {
        'ok': True,
        'at': time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(time.time())),
        'dbs': [],
        'totalRows': 0,
        'elapsedMs': 0,
    }
    total = 0
    for spec in specs:
        entry = {
            'key': spec['key'],
            'label': spec['label'],
            'role': spec.get('role'),
            'desc': spec.get('desc') or spec.get('role'),
            'cadence': spec.get('cadence', 'daily'),
            'path': spec['path'],
            'exists': os.path.exists(spec['path']),
            'tables': [],
            'side': {},
            'totalRows': 0,
            'sizeGb': None,
        }
        if entry['exists']:
            entry['sizeGb'] = round(os.path.getsize(spec['path']) / 1024.0 ** 3, 2)
            try:
                con = q.connect_ro(spec['path'])
                try:
                    for table in spec['tables']:
                        if not q.has_table(con, table):
                            entry['tables'].append(
                                {
                                    'name': table,
                                    'note': q.TABLE_NOTES.get(table),
                                    'rows': None,
                                    'countMs': 0,
                                    'error': 'table missing',
                                }
                            )
                            continue
                        entry['tables'].append(count_table(con, table))
                    for table in q.SIDE_TABLES:
                        if q.has_table(con, table):
                            entry['side'][table] = count_table(con, table)['rows']
                finally:
                    con.close()
            except Exception as exc:
                entry['error'] = '%s: %s' % (exc.__class__.__name__, exc)
        else:
            entry['error'] = 'file missing'

        subtotal = sum(t['rows'] or 0 for t in entry['tables'])
        entry['totalRows'] = subtotal
        total += subtotal
        payload['dbs'].append(entry)

    payload['totalRows'] = total
    payload['elapsedMs'] = int((time.time() - t0) * 1000)
    print(json.dumps(payload, ensure_ascii=False))


if __name__ == '__main__':
    main()
