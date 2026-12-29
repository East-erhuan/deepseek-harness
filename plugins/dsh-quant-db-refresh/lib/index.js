// quant-db-refresh -- host side.
//
// Wraps the update tooling that already lives in E:\Quant\scripts behind a small
// HTTP API plus four agent tools, so the web panel (lib/client.js) and the
// assistant both see one source of truth:
//
//   GET  /quant-db/api/state      probe + pipeline status + schedule + task + runs
//   POST /quant-db/api/refresh    run daily_pipeline.ps1 once (manual refresh)
//   GET  /quant-db/api/audit      cached completeness audit
//   POST /quant-db/api/audit      run the audit again (30-60 s)
//   GET  /quant-db/api/schedule   current slots + allowed windows
//   POST /quant-db/api/schedule   validate, persist, re-register the Windows task
//   GET  /quant-db/api/log        tail of daily_pipeline.log
//   GET  /quant-db/api/history    recorded runs
//
// No scheduler service exists on the host, so "on time" means the Windows
// scheduled task (Quant-DailyUpdate) plus an in-process timer fallback that
// skips if the pipeline already wrote its status file within the last 10 min.

import { promises as fs } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'quant-db-refresh';
// DSH 0.4.0-alpha.2 起 Timer 服务键迁到 `std:timer`（旧的 `timer` 注入会让插件一直 pending）。
export const inject = ['webServer', 'tools', 'std:timer'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.QUANT_ROOT || 'E:\\Quant';
const PY = process.env.QUANT_PY || path.join(ROOT, '.venv', 'Scripts', 'python.exe');
const POWERSHELL =
  process.env.QUANT_POWERSHELL ||
  path.join(process.env.SystemRoot || 'C:\\WINDOWS', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const TASKKILL = path.join(process.env.SystemRoot || 'C:\\WINDOWS', 'System32', 'taskkill.exe');

const SCRIPTS = path.join(ROOT, 'scripts');
const CACHE_DIR = path.join(ROOT, '.cache');
const LOG_DIR = path.join(ROOT, 'logs');
const TMP_DIR = path.join(ROOT, '.tmp');

const SCHEDULE_FILE = path.join(CACHE_DIR, 'quant_db_refresh_schedule.json');
const AUDIT_FILE = path.join(CACHE_DIR, 'quant_db_audit.json');
const ROWS_FILE = path.join(CACHE_DIR, 'quant_db_rows.json');
const EXTRA_STATE = path.join(CACHE_DIR, 'quant_db_extra_last.json');
const RUN_LOG = path.join(LOG_DIR, 'quant_db_refresh_runs.jsonl');
const PIPELINE_LOG = path.join(LOG_DIR, 'daily_pipeline.log');
const STATUS_FILE = path.join(LOG_DIR, 'daily_pipeline_status.json');
const LOCK_FILE = path.join(LOG_DIR, 'daily_pipeline.lock');

const BASE = '/quant-db';
const PROBE_TTL = 60_000;
// One task.ps1 status spawn costs ~1.2 s. The panel polls every 20 s, so a
// short TTL would pay that on almost every poll while the state changes only
// when the schedule is saved (which clears the cache explicitly).
const TASK_TTL = 120_000;
const AUDIT_TTL = 10 * 60_000;
// Row counts are a full COUNT(*) over six 16M-row tables: fast when the pages
// are in the OS cache (under a second), tens of seconds when they are not. So
// they are cached for hours and refreshed in the background, never on the
// panel's polling path.
const ROWS_TTL = 6 * 3600_000;
const TIMER_SKIP_MS = 10 * 60_000;
// daily_pipeline.ps1 treats a lock older than 4 h as stale, so anything younger
// means a run (scheduled task or manual) is in flight right now.
const LOCK_FRESH_MS = 4 * 3600_000;

// finance / event / ref are fetched by scripts\fetch_new_dbs.py, which resumes
// from its own _fetched marks: a normal run only pulls the days/periods that are
// still missing. Cadence decides how often each one is attempted.
const FETCHER = path.join(SCRIPTS, 'fetch_new_dbs.py');
const EXTRA_CADENCE = {
  event: { everyRun: true, timeoutMs: 30 * 60_000 },
  fin: { everyRun: false, timeoutMs: 40 * 60_000 },
  ref: { everyRun: false, timeoutMs: 20 * 60_000 },
};

// Vendor publication windows are the floor for any custom slot: fetching before
// Tushare publishes just burns API quota and records a "still behind" run.
const WINDOWS = {
  morning: {
    min: '09:35',
    max: '11:30',
    label: '早间',
    vendor: 'adj_factor 每交易日 08:30-09:30 发布',
  },
  evening: {
    min: '19:35',
    max: '23:30',
    label: '夜间',
    vendor: 'daily 16:00-17:00 · daily_basic 17:00-19:00 · stk_limit 19:00 前后',
  },
};

const DEFAULT_SCHEDULE = {
  slots: [
    { id: 'morning-1', kind: 'morning', time: '09:40', enabled: true },
    { id: 'evening-1', kind: 'evening', time: '19:40', enabled: true },
  ],
};

// ------------------------------------------------------------------- job list
//
// Everything on this machine that writes market data lives here, so the panel is
// the single place to see "what updates what, when it last ran, is it running".
// `kind` decides how a job is started:
//   task    -- a Windows scheduled task (also listed by the task adapter)
//   extras  -- fetch_new_dbs.py, chained after a panel refresh
//   script  -- heavy manual rebuild, fire-and-forget from the panel
const JOB_FILE = path.join(CACHE_DIR, 'quant_db_job_tasks.json');
const JOB_LOG = {
  early: path.join(LOG_DIR, 'wait_and_update.log'),
  maintain: path.join(LOG_DIR, 'db_maintenance.log'),
  qlib: path.join(LOG_DIR, 'build_qlib_bin.log'),
  panels: path.join(LOG_DIR, 'rebuild_gtja191_panel.log'),
};
const JOB_TASK_DEFAULTS = {
  early: { task: 'Quant-DailyUpdate-Early', time: '15:35', enabled: true },
  maintain: { task: 'Quant-DBMaintain', time: '16:30', enabled: false },
};
// Registered-task jobs get the same publication floor as the panel task, except
// the early one: it only polls and fires the pipeline at the moment Tushare
// publishes, so it is allowed to start before the vendor window opens.
const JOB_WINDOWS = {
  early: { min: '15:00', max: '20:00', note: '只轮询发布状态，数据没出来不写库' },
  maintain: { min: '16:10', max: '23:30', note: '等 daily 发布后再清理/收缩' },
};
const JOBS = [
  {
    key: 'pipeline',
    name: '行情三库（面板日更）',
    channel: 'panel',
    kind: 'pipeline',
    task: 'Quant-DailyUpdate',
    what: 'daily · adj_factor · etf_daily · fund_adj · daily_basic · stk_limit',
    how: 'daily_pipeline.ps1：缺哪天补哪天，已经是最新就 10 秒空过，周末顺带 -Optimize',
  },
  {
    key: 'early',
    name: '盘后发布即更新',
    channel: 'task',
    kind: 'task',
    task: 'Quant-DailyUpdate-Early',
    script: 'wait_and_update.ps1',
    what: '同行情三库，但由 Tushare 发布时间触发',
    how: 'wait_and_update.ps1：每 3 分钟探一次，发布就立刻跑流水线，最多等 100 分钟',
  },
  {
    key: 'maintain',
    name: '库维护 / 收缩',
    channel: 'task',
    kind: 'task',
    task: 'Quant-DBMaintain',
    script: 'maintain_db.ps1',
    scriptArgs: '-Optimize',
    dryRunArg: '-DryRun',
    what: 'local_kline.db 的 ANALYZE、去重、冗余索引清理',
    how: 'maintain_db.ps1 -Optimize：拷出 → Python 改副本 → 指纹校验后原子换回',
  },
  {
    key: 'fin',
    name: '扩展库 finance.db',
    channel: 'extras',
    kind: 'extras',
    db: 'fin',
    what: '利润表/资产负债表/现金流量表/财务指标/分红/十大股东/股东户数/审计意见',
    how: 'fetch_new_dbs.py --db fin：按报告期增量，随面板刷新串行执行',
  },
  {
    key: 'event',
    name: '扩展库 event.db',
    channel: 'extras',
    kind: 'extras',
    db: 'event',
    what: '资金流/龙虎榜/涨跌停/两融/解禁/回购/质押/大宗/指数行情与权重/筹码',
    how: 'fetch_new_dbs.py --db event：按交易日增量，_fetched 断点续抓',
  },
  {
    key: 'ref',
    name: '扩展库 ref.db',
    channel: 'extras',
    kind: 'extras',
    db: 'ref',
    what: '股票/公司/曾用名/指数/申万行业/同花顺概念/ETF/基金/可转债基础表',
    how: 'fetch_new_dbs.py --db ref：全量快照，7 天或周日重抓一次',
  },
  {
    key: 'qlib',
    name: 'qlib 二进制数据',
    channel: 'manual',
    kind: 'script',
    script: 'build_qlib_bin.py',
    what: 'qlib_data\\local_cn 的日线 bin 与交易日历',
    how: 'build_qlib_bin.py：从三库重导，耗时几分钟，手动触发',
  },
  {
    key: 'panels',
    name: '因子面板（gtja191）',
    channel: 'manual',
    kind: 'script',
    script: 'rebuild_gtja191_panel.py',
    what: 'panels\\gtja191_* 与 gtja191_panel_idx.parquet',
    how: 'rebuild_gtja191_panel.py：重算全历史因子，耗时较长，手动触发',
  },
];

const running = { refresh: null, audit: null, rows: null, jobs: {} };
let probeCache = { at: 0, data: null };
let probeFlight = null;
let taskCache = { at: 0, data: null };
let scheduleCache = { at: 0, data: null };
let auditError = null;
let rowsError = null;
// Snapshot of the in-process fallback timer, published to the panel so
// "when will the plugin itself fire next" is answerable (and testable).
let timerState = { nextAt: null, slotId: null, kind: null, armedAt: null };
let timerRearm = null;

// ---------------------------------------------------------------- small utils

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (!(h >= 0 && h < 24 && mi >= 0 && mi < 60)) return null;
  return h * 60 + mi;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isoOf(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(
    d.getMinutes(),
  )}:${pad2(d.getSeconds())}`;
}

function isoNow() {
  return isoOf(new Date());
}

function dateStamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

async function ensureDir(dir) {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch {
    /* ignore */
  }
}

async function readJson(file) {
  try {
    // PowerShell 5.1 writes these status files as UTF-8 with a BOM, which makes
    // JSON.parse throw on the very first character. Strip it before parsing.
    const text = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function writeJsonAtomic(file, value) {
  await ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

function parseJsonFrom(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON in output');
  return JSON.parse(s.slice(start, end + 1));
}

async function tailText(file, maxLines = 200, maxBytes = 256 * 1024) {
  let handle;
  try {
    handle = await fs.open(file, 'r');
  } catch {
    return '';
  }
  try {
    const { size } = await handle.stat();
    const start = Math.max(0, size - maxBytes);
    const buf = Buffer.alloc(size - start);
    await handle.read(buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split(/\r?\n/);
    if (start > 0) lines.shift();
    return lines.slice(Math.max(0, lines.length - maxLines)).join('\n');
  } finally {
    await handle.close();
  }
}

// ------------------------------------------------------------ process runner
//
// Pipes are unavailable inside the DSH Windows sandbox (spawn with piped stdio
// fails EPERM), so children write into a file descriptor we own, exactly like
// the owso plugin does.

function killTree(pid) {
  if (!pid) return;
  try {
    const p = spawn(TASKKILL, ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    p.on('error', () => {});
  } catch {
    /* best effort */
  }
}

async function runFile(exe, args, options = {}) {
  const { timeoutMs = 300_000, cwd = ROOT, env = {}, logFile: keepLog = null } = options;
  await ensureDir(TMP_DIR);
  // stdio goes to a file descriptor rather than a pipe: under the sandbox a
  // piped child fails with EPERM. `keepLog` names a stable file for jobs whose
  // log the panel wants to show afterwards; otherwise the temp file is deleted.
  const logFile = keepLog
    ? keepLog
    : path.join(TMP_DIR, `qdb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.log`);
  if (keepLog) await ensureDir(path.dirname(keepLog));
  const handle = await fs.open(logFile, keepLog ? 'a' : 'w');
  const startedAt = Date.now();
  let child;
  try {
    child = spawn(exe, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', handle.fd, handle.fd],
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', ...env },
    });
  } catch (err) {
    await handle.close().catch(() => {});
    fs.unlink(logFile).catch(() => {});
    throw new Error(`spawn failed: ${err && err.message ? err.message : err}`);
  }

  const exit = await new Promise((resolve) => {
    let settled = false;
    const finish = (code, error) => {
      if (settled) return;
      settled = true;
      resolve({ code, error });
    };
    const timer = setTimeout(() => {
      // The direct child is powershell/python; the real work often sits one or
      // two levels below it, so kill the whole tree or it keeps writing into
      // the databases after we reported a timeout.
      killTree(child.pid);
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      finish(-1, new Error(`timeout after ${timeoutMs} ms`));
    }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      finish(code, null);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      finish(-1, err);
    });
  });

  await handle.close().catch(() => {});
  let out = '';
  try {
    out = await fs.readFile(logFile, 'utf8');
  } catch {
    /* ignore */
  }
  if (!keepLog) fs.unlink(logFile).catch(() => {});
  return { code: exit.code, error: exit.error, out, durationMs: Date.now() - startedAt, logFile };
}

function runPython(script, args = [], options = {}) {
  return runFile(PY, ['-B', path.join(HERE, script), ...args], options);
}

function runTaskPs(action, times = null, options = {}) {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'task.ps1'), '-Action', action];
  if (times) args.push('-Times', times);
  return runFile(POWERSHELL, args, { timeoutMs: 120_000, ...options });
}

// Generic form: -TaskName / -Times / -Script / -ScriptArgs / -Description.
function runTaskPsEx(action, opts = {}) {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'task.ps1'), '-Action', action];
  if (opts.taskName) args.push('-TaskName', String(opts.taskName));
  if (opts.times) args.push('-Times', String(opts.times));
  if (opts.script) args.push('-Script', String(opts.script));
  if (opts.scriptArgs) args.push('-ScriptArgs', String(opts.scriptArgs));
  if (opts.description) args.push('-Description', String(opts.description));
  return runFile(POWERSHELL, args, { timeoutMs: 120_000, ...(opts.options || {}) });
}

async function taskReport(force = false) {
  const now = Date.now();
  if (!force && taskCache.data && now - taskCache.at < TASK_TTL) return taskCache.data;
  const r = await runTaskPs('status');
  let data;
  try {
    data = parseJsonFrom(r.out);
  } catch {
    data = { ok: false, task: { exists: false }, message: (r.out || '').slice(-400) };
  }
  taskCache = { at: Date.now(), data };
  return data;
}

// ------------------------------------------------------------------ schedule

function normalizeSlot(raw, index) {
  const kind = raw && raw.kind === 'morning' ? 'morning' : raw && raw.kind === 'evening' ? 'evening' : null;
  const time = raw && typeof raw.time === 'string' ? raw.time.trim() : '';
  // The id ends up in history (`timer:<id>`) and in the panel, so accept only a
  // conservative shape and regenerate anything else.
  const given = raw && typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = /^[A-Za-z0-9_-]{1,24}$/.test(given) ? given : `${kind || 'slot'}-${index + 1}`;
  const flag = raw ? raw.enabled : undefined;
  return {
    id,
    kind,
    time,
    enabled: flag === undefined ? true : flag === true,
    flagType: flag === undefined || typeof flag === 'boolean' ? null : typeof flag,
  };
}

function validateSchedule(input) {
  const errors = [];
  const rawSlots = Array.isArray(input) ? input : input && Array.isArray(input.slots) ? input.slots : null;
  if (!rawSlots) return { ok: false, errors: ['slots must be an array'], slots: null };
  if (rawSlots.length < 1) errors.push('至少保留一个更新时段');
  if (rawSlots.length > 4) errors.push('最多四个更新时段');

  const slots = rawSlots.map(normalizeSlot);
  const seen = new Set();
  const enabledTimes = new Map();
  slots.forEach((slot, i) => {
    if (!slot.kind) errors.push(`第 ${i + 1} 个时段缺少类型（早间/夜间）`);
    if (!slot.time) errors.push(`第 ${i + 1} 个时段缺少时间`);
    // `"enabled": "false"` is a string, not a boolean: silently reading it as
    // "on" would arm a trigger the caller meant to switch off.
    if (slot.flagType) errors.push(`第 ${i + 1} 个时段的 enabled 应为 true/false（收到 ${slot.flagType}）`);
    if (slot.id && seen.has(slot.id)) errors.push(`第 ${i + 1} 个时段 id 重复：${slot.id}`);
    seen.add(slot.id);
    const minutes = toMin(slot.time);
    if (minutes == null) {
      if (slot.time) errors.push(`第 ${i + 1} 个时段时间格式应为 HH:mm：${slot.time}`);
      return;
    }
    // Two triggers at the same clock time would register twice on the Windows
    // task: the second copy is pure noise (IgnoreNew makes it a no-op).
    if (slot.enabled) {
      const key = pad2(Math.floor(minutes / 60)) + ':' + pad2(minutes % 60);
      if (enabledTimes.has(key)) {
        errors.push(`${key} 重复：第 ${enabledTimes.get(key)} 个与第 ${i + 1} 个时段同一时刻，删掉一个`);
      } else {
        enabledTimes.set(key, i + 1);
      }
    }
    // A disabled slot only needs a parseable time; the publication floor applies
    // once it is switched on.
    if (!slot.enabled) return;
    const win = WINDOWS[slot.kind];
    if (!win) return;
    const lo = toMin(win.min);
    const hi = toMin(win.max);
    if (minutes < lo) {
      errors.push(
        `${slot.time} 早于数据发布时间：${win.label}允许 ${win.min}-${win.max}（${win.vendor}）`,
      );
    } else if (minutes > hi) {
      errors.push(`${slot.time} 超出允许范围：${win.label}最晚 ${win.max}（${win.vendor}）`);
    }
  });

  if (!slots.some((s) => s.enabled)) errors.push('至少启用一个更新时段');
  return { ok: errors.length === 0, errors, slots };
}

async function readSchedule(force = false) {
  const now = Date.now();
  if (!force && scheduleCache.data && now - scheduleCache.at < 5_000) return scheduleCache.data;
  const file = await readJson(SCHEDULE_FILE);
  let onDisk = false;
  try {
    await fs.access(SCHEDULE_FILE);
    onDisk = true;
  } catch {
    /* no file: first run, defaults are the right answer */
  }
  let data;
  if (file && Array.isArray(file.slots) && file.slots.length) {
    data = {
      slots: file.slots.map(normalizeSlot).map((s) => ({ id: s.id, kind: s.kind, time: s.time, enabled: s.enabled })),
      updatedAt: file.updatedAt || null,
      source: 'file',
      corrupt: false,
      note: null,
    };
  } else {
    // The file exists but cannot be used (hand edit, UTF-16 save, truncated
    // write). Say so instead of silently pretending the defaults were chosen.
    data = {
      slots: DEFAULT_SCHEDULE.slots.map(normalizeSlot).map((s) => ({ id: s.id, kind: s.kind, time: s.time, enabled: s.enabled })),
      updatedAt: null,
      source: 'default',
      corrupt: onDisk,
      note: onDisk ? '配置文件无法解析，已临时回退到默认时段；保存一次即可覆盖修复' : null,
    };
  }
  scheduleCache = { at: Date.now(), data };
  return data;
}

async function saveSchedule(slots) {
  // Persist the public shape only (flagType is a validation scratch field).
  const clean = slots.map((s) => ({ id: s.id, kind: s.kind, time: s.time, enabled: s.enabled }));
  const payload = { slots: clean, updatedAt: isoNow() };
  await writeJsonAtomic(SCHEDULE_FILE, payload);
  scheduleCache = { at: 0, data: null };
  // The fallback timer holds a timeout computed from the old slots; re-arm it
  // so a time changed in the panel takes effect without a plugin restart.
  if (typeof timerRearm === 'function') {
    try {
      timerRearm();
    } catch {
      /* ignore */
    }
  }
  return payload;
}

function enabledTimes(slots) {
  return slots
    .filter((s) => s.enabled && toMin(s.time) != null)
    .map((s) => s.time)
    .sort((a, b) => toMin(a) - toMin(b));
}

// ------------------------------------------------------------------- history

async function appendHistory(entry) {
  await ensureDir(LOG_DIR);
  try {
    await fs.appendFile(RUN_LOG, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    /* ignore */
  }
}

async function readHistory(limit = 20) {
  try {
    const text = (await fs.readFile(RUN_LOG, 'utf8')).replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).filter(Boolean);
    const out = [];
    for (const line of lines.slice(-limit)) {
      try {
        out.push(JSON.parse(line));
      } catch {
        /* skip corrupt line */
      }
    }
    return out.reverse();
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------- probe

async function refreshProbe() {
  if (probeFlight) return probeFlight;
  probeFlight = (async () => {
    try {
      const r = await runPython('probe.py', ['--recent', '30'], { timeoutMs: 120_000 });
      const data = parseJsonFrom(r.out);
      probeCache = { at: Date.now(), data };
      return data;
    } catch (err) {
      const data = {
        ok: false,
        at: isoNow(),
        error: `${err && err.message ? err.message : err}`,
        dbs: [],
        recentDates: [],
      };
      // Retry in 15 s instead of hammering a broken probe for a minute.
      probeCache = { at: Date.now() - PROBE_TTL + 15_000, data };
      return data;
    } finally {
      probeFlight = null;
    }
  })();
  return probeFlight;
}

async function getProbe(force = false) {
  const now = Date.now();
  const fresh = probeCache.data && now - probeCache.at < PROBE_TTL;
  if (!force && fresh) return probeCache.data;
  if (!force && probeCache.data) {
    // A full probe reads three multi-GB files and takes ~5 s. Handing the panel
    // the previous snapshot and revalidating in the background keeps every poll
    // instant; `probeAgeS` in the payload tells the UI how old it is.
    refreshProbe().catch(() => {});
    return probeCache.data;
  }
  return refreshProbe();
}

// -------------------------------------------------------------- refresh run

function pipelineArgs({ dryRun = false } = {}) {
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    path.join(SCRIPTS, 'daily_pipeline.ps1'),
    '-MaxAttempts',
    '1',
    '-NoRetry',
  ];
  if (dryRun) args.push('-DryRun');
  return args;
}

// ------------------------------------------------------- extra db fetchers

async function lastExtraRuns() {
  const doc = await readJson(EXTRA_STATE);
  return doc && typeof doc === 'object' ? doc : {};
}

async function markExtraRun(key, code) {
  try {
    const doc = await lastExtraRuns();
    doc[key] = { at: isoNow(), code };
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(EXTRA_STATE, JSON.stringify(doc, null, 2), 'utf8');
  } catch (_err) {
    /* best effort: the fetch itself already succeeded */
  }
}

async function runFetcher(key, { dryRun = false } = {}) {
  const plan = EXTRA_CADENCE[key] || { timeoutMs: 20 * 60_000 };
  const args = ['-B', FETCHER, '--db', key];
  if (dryRun) args.push('--dry-run');
  const t0 = Date.now();
  try {
    const r = await runFile(PY, args, { timeoutMs: plan.timeoutMs });
    // Exit 3 means the fetcher itself found another process already writing this
    // database (a manual backfill). Not an error — just nothing to do this round.
    return {
      db: key,
      code: r.code,
      skipped: r.code === 3,
      durationS: Math.round((Date.now() - t0) / 1000),
      out: (r.out || '').slice(-2000),
      error: r.error ? String(r.error.message || r.error) : null,
    };
  } catch (err) {
    return {
      db: key,
      code: -1,
      durationS: Math.round((Date.now() - t0) / 1000),
      out: '',
      error: String((err && err.message) || err),
    };
  }
}

// event.db is daily, so it rides along on every refresh; finance.db (quarterly)
// and ref.db (snapshot) only need a run when the last attempt is a week old —
// or on Sunday night, when nobody is waiting for the result.
async function extrasDue() {
  const last = await lastExtraRuns();
  const keys = ['event'];
  const week = 7 * 24 * 3600_000;
  const sunday = new Date().getDay() === 0;
  for (const key of ['fin', 'ref']) {
    const prev = last[key] && Date.parse(last[key].at);
    const stale = !prev || !Number.isFinite(prev) || Date.now() - prev > week;
    if (stale || sunday) keys.push(key);
  }
  return keys;
}

async function runExtras(rec, { dryRun = false } = {}) {
  const keys = await extrasDue();
  rec.ext = [];
  for (const key of keys) {
    rec.phase = `extras:${key}`;
    const res = await runFetcher(key, { dryRun });
    rec.ext.push(res);
    if (!dryRun && res.code === 0) await markExtraRun(key, res.code);
  }
  rec.phase = dryRun ? 'dry-run' : 'done';
  return rec.ext;
}

// ---------------------------------------------------------------- job runners
//
// Task-level jobs (early / maintain) and manual rebuilds share one shape: start
// a process, remember it under `running.jobs`, record the exit code in the same
// run history the panel already shows.

async function readJobTasks() {
  const file = await readJson(JOB_FILE);
  const out = {};
  for (const [key, def] of Object.entries(JOB_TASK_DEFAULTS)) {
    const saved = file && file[key] && typeof file[key] === 'object' ? file[key] : {};
    const time = /^\d{1,2}:\d{2}$/.test(String(saved.time || '')) ? String(saved.time) : def.time;
    out[key] = { ...def, time, enabled: saved.enabled === undefined ? def.enabled : saved.enabled === true };
  }
  return out;
}

async function saveJobTasks(next) {
  const clean = {};
  for (const key of Object.keys(JOB_TASK_DEFAULTS)) {
    const j = next[key] || {};
    clean[key] = { time: j.time, enabled: j.enabled === true, updatedAt: isoNow() };
  }
  await writeJsonAtomic(JOB_FILE, clean);
  taskCache = { at: 0, data: null };
  return clean;
}

// One PowerShell call returns every Quant-* task, so jobs share one report.
async function quantTasks(force = false) {
  const report = await taskReport(force);
  const all = [];
  if (report && report.task && report.task.task) all.push(report.task);
  for (const s of (report && report.siblings) || []) all.push(s);
  const byName = {};
  for (const t of all) byName[t.task] = t;
  return byName;
}

// `[ts] pipeline finished rc=0` / `[ts] gave up after N probes` mark the end of
// an early run; the last one wins.
function parseEarlyLog(text) {
  const lines = String(text || '').split(/\r?\n/).filter(Boolean);
  let start = null;
  let end = null;
  for (const line of lines) {
    const m = /^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\]\s*(.*)$/.exec(line);
    if (!m) continue;
    if (/^wait_and_update start/.test(m[2])) start = { at: m[1], text: m[2] };
    const fin = /pipeline finished rc=(-?\d+)/.exec(m[2]);
    if (fin) end = { at: m[1], code: Number(fin[1]), text: `流水线退出码 ${fin[1]}` };
    const give = /gave up after (\d+) probes/.exec(m[2]);
    if (give) end = { at: m[1], code: 10, text: `${give[1]} 次探测后放弃（数据未发布）` };
  }
  if (!end && !start) return null;
  return {
    at: end ? end.at : start.at,
    code: end ? end.code : null,
    summary: end ? end.text : '等待中 / 无结果',
    running: !!(start && (!end || start.at > end.at)),
  };
}

function parseMaintainLog(text) {
  const lines = String(text || '').split(/\r?\n/).filter(Boolean);
  let last = null;
  let doneAt = null;
  let doneText = null;
  let failed = null;
  for (const line of lines) {
    const m = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s+\[(\w+)\]\s*(.*)$/.exec(line);
    if (!m) continue;
    last = { at: m[1], level: m[2], text: m[3] };
    if (/^done in /.test(m[3])) {
      doneAt = m[1];
      doneText = m[3];
    }
    if (m[2] === 'ERROR') failed = { at: m[1], text: m[3] };
  }
  if (!last) return null;
  const at = doneAt || last.at;
  return {
    at,
    code: failed && failed.at === at ? 1 : null,
    summary: doneAt ? doneText : last.text,
  };
}

async function jobLastRun(job) {
  if (job.key === 'pipeline') {
    const st = await readJson(STATUS_FILE);
    if (!st) return null;
    return {
      at: st.at || null,
      code: st.exit_code == null ? null : st.exit_code,
      summary: `${st.dry_run === true ? '干跑（未写入）：' : ''}目标 ${st.target || '?'}，${st.duration_s || '?'}s，动作 ${(st.actions || []).length} 个${
        st.behind && st.behind.length ? `，仍落后 ${st.behind.join('/')}` : ''
      }`,
    };
  }
  if (job.key === 'early') {
    return parseEarlyLog(await tailText(JOB_LOG.early, 400));
  }
  if (job.key === 'maintain') {
    return parseMaintainLog(await tailText(JOB_LOG.maintain, 400));
  }
  if (job.kind === 'extras') {
    const last = await lastExtraRuns();
    const rec = last[job.db];
    if (!rec) return null;
    return {
      at: rec.at,
      code: rec.code == null ? null : rec.code,
      // Exit 3 from the fetcher means it found another process writing the same
      // database and stepped aside — nothing was attempted, nothing failed.
      summary: rec.code === 0 ? '抓取成功' : rec.code === 3 ? '已在跑（跳过）' : `抓取退出码 ${rec.code}`,
    };
  }
  // Manual rebuilds: the log file's mtime is the only evidence they ever ran.
  const file = JOB_LOG[job.key];
  if (file) {
    try {
      const st = await fs.stat(file);
      return { at: isoOf(st.mtimeMs), code: null, summary: '上次日志时间（未核对退出码）' };
    } catch {
      /* never ran */
    }
  }
  return null;
}

async function jobStates(force = false) {
  const [tasks, jobTasks] = await Promise.all([
    quantTasks(force).catch(() => ({})),
    readJobTasks().catch(() => ({})),
  ]);
  const out = [];
  for (const job of JOBS) {
    const t = job.task ? tasks[job.task] || null : null;
    const extra = jobTasks[job.key] || null;
    const lastRun = await jobLastRun(job).catch(() => null);
    // The pipeline job is driven by runRefresh, which keeps its own in-flight
    // record; without this the jobs list would claim it is idle while it runs.
    const live = running.jobs[job.key] || (job.kind === 'pipeline' ? running.refresh : null);
    out.push({
      key: job.key,
      name: job.name,
      channel: job.channel,
      kind: job.kind,
      what: job.what,
      how: job.how,
      task: job.task || null,
      taskState: t
        ? {
            exists: t.exists,
            state: t.state,
            enabled: t.enabled,
            slots: t.slots || [],
            nextRun: t.nextRun || null,
            lastRun: t.lastRun || null,
            lastResult: t.lastResult || null,
          }
        : null,
      schedule: extra ? { time: extra.time, enabled: extra.enabled } : null,
      window: JOB_WINDOWS[job.key] || null,
      lastRun,
      running: live ? { startedAt: live.startedAt, dryRun: !!live.dryRun } : null,
      confirm: job.kind === 'script',
      supportsDryRun: job.kind === 'pipeline' || !!job.dryRunArg,
    });
  }
  return out;
}

async function runJob(key, { dryRun = false } = {}) {
  const job = JOBS.find((j) => j.key === key);
  if (!job) {
    const err = new Error(`未知任务 ${key}，可选 ${JOBS.map((j) => j.key).join('/')}`);
    err.code = 'bad-job';
    throw err;
  }
  if (running.jobs[key]) throw new Error(`${job.name} 正在运行，请等它结束`);
  if (key === 'pipeline') {
    // The pipeline path already records history and clears caches itself.
    return runRefresh({ dryRun, source: 'manual' });
  }
  if (job.kind === 'extras') {
    // Same shape as the task/script path: mark it running, return immediately,
    // and let the caller decide whether to wait on rec.promise.
    const startedAt = Date.now();
    const rec = { key, startedAt: isoOf(startedAt), dryRun };
    running.jobs[key] = rec;
    rec.promise = (async () => {
      let result;
      try {
        result = await runFetcher(job.db, { dryRun });
        rec.code = result.code;
        rec.skipped = result.skipped === true;
        // Keep "last attempted" in step with a manual extras run, otherwise the
        // job list would still advertise the last refresh-chain attempt. A skip
        // (another process owns the DB) is not an attempt, so leave it alone.
        if (!dryRun && !result.skipped) await markExtraRun(job.db, result.code).catch(() => {});
        await appendHistory({
          at: isoNow(),
          source: 'job',
          job: key,
          dryRun,
          code: result.code,
          durationS: Math.round((Date.now() - startedAt) / 1000),
          ok: result.code === 0,
          tail: String(result.out || '').slice(-1200),
        }).catch(() => {});
      } catch (err) {
        rec.code = null;
        result = { code: null, out: `${err && err.message ? err.message : err}` };
        await appendHistory({
          at: isoNow(),
          source: 'job',
          job: key,
          dryRun,
          code: null,
          durationS: Math.round((Date.now() - startedAt) / 1000),
          ok: false,
          error: result.out,
        }).catch(() => {});
      } finally {
        rec.finishedAt = isoNow();
        running.jobs[key] = null;
      }
      return result;
    })();
    rec.promise.catch(() => {});
    return rec;
  }

  const startedAt = Date.now();
  const rec = { key, startedAt: isoOf(startedAt), dryRun };
  running.jobs[key] = rec;
  const logName = path.join(LOG_DIR, `job_${key}.log`);
  const promise = (async () => {
    let result;
    try {
      await ensureDir(LOG_DIR);
      if (job.kind === 'task') {
        const scriptPath = path.join(SCRIPTS, job.script);
        const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath];
        for (const extra of String(job.scriptArgs || '').split(/\s+/).filter(Boolean)) args.push(extra);
        // Only scripts that declare a dry-run switch get one: wait_and_update.ps1
        // has no -DryRun and would just fail on an unknown parameter.
        if (dryRun && job.dryRunArg) args.push(job.dryRunArg);
        result = await runFile(POWERSHELL, args, { timeoutMs: 2 * 3600_000, logFile: logName });
      } else {
        result = await runFile(PY, ['-B', path.join(SCRIPTS, job.script)], {
          timeoutMs: 4 * 3600_000,
          logFile: logName,
        });
      }
      await appendHistory({
        at: isoNow(),
        source: 'job',
        job: key,
        dryRun,
        code: result.code,
        durationS: Math.round((Date.now() - startedAt) / 1000),
        ok: result.code === 0,
        tail: (result.out || '').slice(-1200),
      });
    } catch (err) {
      result = { code: null, out: `${err && err.message ? err.message : err}` };
      await appendHistory({
        at: isoNow(),
        source: 'job',
        job: key,
        dryRun,
        code: null,
        durationS: Math.round((Date.now() - startedAt) / 1000),
        ok: false,
        error: result.out,
      }).catch(() => {});
    } finally {
      rec.code = result ? result.code : null;
      rec.finishedAt = isoNow();
      running.jobs[key] = null;
      taskCache = { at: 0, data: null };
    }
  })();
  rec.promise = promise;
  promise.catch(() => {});
  return rec;
}

async function toggleJob(key, enabled) {
  const job = JOBS.find((j) => j.key === key);
  if (!job) throw new Error(`未知任务 ${key}`);
  if (!job.task) throw new Error(`${job.name} 没有对应的计划任务，无法启用/禁用`);
  const action = enabled ? 'enable' : 'disable';
  const r = await runTaskPsEx(action, { taskName: job.task });
  const parsed = parseJsonFrom(r.out);
  if (!parsed.ok) throw new Error(parsed.message || `${action} 失败`);
  taskCache = { at: 0, data: null };
  const saved = await readJobTasks();
  if (saved[key]) {
    saved[key].enabled = enabled;
    await saveJobTasks(saved);
  }
  return parsed;
}

async function setJobTime(key, time) {
  const job = JOBS.find((j) => j.key === key);
  if (!job || job.kind !== 'task') throw new Error(`未知的定时任务 ${key}`);
  const win = JOB_WINDOWS[key];
  const minutes = toMin(time);
  if (minutes == null) throw new Error('时间格式应为 HH:mm');
  if (win && (minutes < toMin(win.min) || minutes > toMin(win.max))) {
    throw new Error(`${time} 不在允许范围 ${win.min}-${win.max}（${win.note}）`);
  }
  const script = path.join(SCRIPTS, job.script);
  const r = await runTaskPsEx('register', {
    taskName: job.task,
    times: time,
    script,
    scriptArgs: job.scriptArgs || '',
    description: `quant-db-refresh panel: ${job.name}`,
  });
  const parsed = parseJsonFrom(r.out);
  if (!parsed.ok) throw new Error(parsed.message || '注册失败');
  const saved = await readJobTasks();
  saved[key] = { ...(saved[key] || {}), time, enabled: true };
  await saveJobTasks(saved);
  return parsed;
}

async function runRefresh({ dryRun = false, source = 'manual' } = {}) {
  if (running.refresh) {
    const busy = new Error('已有更新在跑，请稍后再试');
    busy.code = 'busy';
    throw busy;
  }
  const startedAt = Date.now();
  const rec = { startedAt: isoOf(startedAt), dryRun, source };
  running.refresh = rec;
  const promise = (async () => {
    let code = null;
    let out = '';
    try {
      rec.phase = 'pipeline';
      const r = await runFile(POWERSHELL, pipelineArgs({ dryRun }), { timeoutMs: 15 * 60_000 });
      code = r.code;
      out = r.out || '';
      if (r.error && code !== 0) out += `\n${r.error.message}`;
      // finance / event / ref live outside daily_pipeline.ps1: run their fetcher
      // afterwards, but never let a fetcher failure mask a good pipeline run.
      if (!dryRun && code === 0) {
        try {
          await runExtras(rec, { dryRun });
        } catch (err) {
          rec.extError = String((err && err.message) || err);
        }
      }
    } catch (err) {
      code = -1;
      out = `${err && err.message ? err.message : err}`;
    } finally {
      // Everything in here must be best-effort: if the history append throws and
      // we skip `running.refresh = null`, the panel would stay "busy" forever.
      try {
        const durationS = Math.round((Date.now() - startedAt) / 1000);
        const entry = { at: isoNow(), source, dryRun, code, durationS, ok: code === 0 };
        if (Array.isArray(rec.ext)) {
          entry.ext = rec.ext.map((x) => ({
            db: x.db,
            code: x.code,
            skipped: x.skipped === true,
            durationS: x.durationS,
            error: x.error,
          }));
        }
        if (rec.extError) entry.extError = rec.extError;
        const st = await readJson(STATUS_FILE);
        if (st) {
          entry.target = st.target || null;
          entry.actions = Array.isArray(st.actions) ? st.actions : [];
          entry.behind = Array.isArray(st.behind) ? st.behind : [];
          entry.pipelineOk = st.ok === true;
          entry.pipelineError = st.error || null;
        }
        await appendHistory(entry);
        rec.durationS = durationS;
      } catch (err) {
        rec.error = `${err && err.message ? err.message : err}`;
      } finally {
        if (code === 0 && !dryRun) {
          // The rows just changed, so a cached report now describes pre-update
          // data. Drop it and let the next audit run re-read the databases.
          fs.rm(AUDIT_FILE, { force: true }).catch(() => {});
          // Same for row counts: they are only re-computed on demand.
          fs.rm(ROWS_FILE, { force: true }).catch(() => {});
        }
        rec.code = code;
        probeCache = { at: 0, data: null };
        taskCache = { at: 0, data: null };
        running.refresh = null;
      }
    }
    return { code, out };
  })();
  rec.promise = promise;
  // Callers that only watch the panel never await this; without a handler a
  // rejected run would surface as an unhandled rejection and take the host down.
  promise.catch(() => {});
  return rec;
}

// ---------------------------------------------------------------- audit run

async function readAuditCache() {
  const doc = await readJson(AUDIT_FILE);
  if (!doc || !doc.data) return null;
  return doc;
}

async function runAudit() {
  if (running.audit) {
    const busy = new Error('核查正在进行');
    busy.code = 'busy';
    throw busy;
  }
  const startedAt = Date.now();
  const rec = { startedAt: isoOf(startedAt) };
  running.audit = rec;
  const promise = (async () => {
    try {
      const r = await runPython('audit.py', [], { timeoutMs: 10 * 60_000 });
      if (r.error) throw r.error;
      const data = parseJsonFrom(r.out);
      const doc = { at: isoNow(), fetchedAt: Date.now(), data };
      await writeJsonAtomic(AUDIT_FILE, doc);
      auditError = null;
      return doc;
    } catch (err) {
      // Keep the previous good report on disk, but remember why this run failed
      // so the panel can show the reason instead of just stopping its spinner.
      auditError = { at: isoNow(), message: `${err && err.message ? err.message : err}` };
      throw err;
    } finally {
      running.audit = null;
    }
  })();
  rec.promise = promise;
  // Same as runRefresh: a failed audit is reported through `auditError`, so the
  // rejection must not reach the process as an unhandled one.
  promise.catch(() => {});
  return rec;
}

// ------------------------------------------------------------- row counts

async function readRowsCache() {
  const doc = await readJson(ROWS_FILE);
  if (!doc || !doc.data) return null;
  return doc;
}

// Six databases are counted now. A snapshot written by an older version (3 DBs)
// would otherwise look fresh for up to 6 h and silently hide finance/event/ref.
const ROWS_KEYS = ['main', 'basic', 'limit', 'fin', 'event', 'ref'];

function rowsFresh(doc) {
  if (!doc) return false;
  const dbs = doc.data && doc.data.dbs;
  if (!Array.isArray(dbs) || dbs.length !== ROWS_KEYS.length) return false;
  const keys = dbs.map((d) => d.key).join(',');
  if (keys !== ROWS_KEYS.join(',')) return false;
  return Date.now() - (doc.fetchedAt || 0) < ROWS_TTL;
}

async function runRows() {
  if (running.rows) {
    const busy = new Error('行数统计正在进行');
    busy.code = 'busy';
    throw busy;
  }
  const startedAt = Date.now();
  const rec = { startedAt: isoOf(startedAt) };
  running.rows = rec;
  const promise = (async () => {
    try {
      const r = await runPython('rows.py', [], { timeoutMs: 10 * 60_000 });
      if (r.error) throw r.error;
      const data = parseJsonFrom(r.out);
      if (!data) throw new Error('行数统计没有返回可解析的结果');
      if (data.ok === false) throw new Error(data.error || '行数统计失败');
      const doc = { at: isoNow(), fetchedAt: Date.now(), data };
      await writeJsonAtomic(ROWS_FILE, doc);
      rowsError = null;
      return doc;
    } catch (err) {
      rowsError = { at: isoNow(), message: `${err && err.message ? err.message : err}` };
      throw err;
    } finally {
      running.rows = null;
    }
  })();
  rec.promise = promise;
  promise.catch(() => {});
  return rec;
}

async function rowsPayload() {
  const doc = await readRowsCache();
  return {
    ok: true,
    running: !!running.rows,
    stale: !rowsFresh(doc),
    at: doc ? doc.at : null,
    hasData: !!(doc && doc.data),
    totalRows: doc && doc.data ? doc.data.totalRows : null,
    dbs: doc && doc.data ? doc.data.dbs : [],
    elapsedMs: doc && doc.data ? doc.data.elapsedMs : null,
    ttlS: Math.round(ROWS_TTL / 1000),
    error: rowsError,
  };
}

// Kick a re-count in the background when the snapshot is old, so the panel
// never blocks on it: callers get the previous snapshot plus `running: true`.
function ensureRowsFresh() {
  if (running.rows) return;
  readRowsCache()
    .then((doc) => {
      if (rowsFresh(doc)) return;
      runRows().catch(() => {});
    })
    .catch(() => {});
}

// ---------------------------------------------------------- in-process timer

function nextSlot(slots, now = new Date()) {
  for (let dayOff = 0; dayOff < 10; dayOff += 1) {
    const candidates = [];
    for (const slot of slots) {
      if (!slot.enabled) continue;
      const minutes = toMin(slot.time);
      if (minutes == null) continue;
      const at = new Date(now);
      at.setDate(at.getDate() + dayOff);
      at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
      if (at.getTime() > now.getTime() + 2_000) candidates.push({ at, slot });
    }
    if (candidates.length) {
      candidates.sort((a, b) => a.at - b.at);
      return candidates[0];
    }
  }
  return null;
}

async function pipelineLockAge() {
  try {
    const st = await fs.stat(LOCK_FILE);
    return Date.now() - st.mtimeMs;
  } catch {
    return null;
  }
}

async function fireTimer(slot) {
  const st = await readJson(STATUS_FILE);
  const last = st && st.at ? new Date(st.at).getTime() : 0;
  // A dry run writes the status file too, but it fetched nothing: it must not
  // make the slot look "already done".
  if (last && !(st && st.dry_run === true) && Date.now() - last < TIMER_SKIP_MS) return;
  if (running.refresh) return;
  // The Windows task and this timer point at the same slots. The task is the
  // durable scheduler, so when it is registered, enabled and healthy the timer
  // stays out of the way -- two runs at the same minute only fight over the
  // pipeline lock (one of them logs "another run is in progress").
  if (await slotOwnedByTask(slot)) return;
  // The Windows task fires at the same wall clock time, and it does not share
  // our `running` flag: a fresh lock file means that run owns the DBs already.
  const age = await pipelineLockAge();
  if (age != null && age < LOCK_FRESH_MS) return;
  await runRefresh({ source: `timer:${slot.id}` });
}

// True when a scheduled task will handle this slot on its own. A task that has
// not started for over 30 hours counts as broken, and the timer takes over.
async function slotOwnedByTask(slot) {
  if (!slot || !slot.time) return false;
  const data = await taskReport().catch(() => null);
  const task = data && data.task;
  if (!task || !task.exists || !task.enabled) return false;
  if (!(task.slots || []).includes(slot.time)) return false;
  const lastRun = task.lastRun ? new Date(String(task.lastRun).replace(' ', 'T')).getTime() : 0;
  return !lastRun || Date.now() - lastRun < 30 * 3600_000;
}

function armTimer(ctx) {
  let disposed = false;
  let handle = null;
  let generation = 0;

  const scheduleNext = async () => {
    if (disposed) return;
    const my = (generation += 1);
    let schedule;
    try {
      schedule = await readSchedule(true);
    } catch {
      schedule = DEFAULT_SCHEDULE;
    }
    if (disposed || my !== generation) return;
    const next = nextSlot(schedule.slots);
    // No armed slot (all disabled / malformed): keep watching instead of dying,
    // otherwise switching a slot back on would never be picked up.
    const delay = next
      ? Math.min(Math.max(2_000, next.at.getTime() - Date.now()), 6 * 3600_000)
      : 10 * 60_000;
    timerState = {
      nextAt: next ? next.at.getTime() : null,
      slotId: next ? next.slot.id : null,
      kind: next ? next.slot.kind : null,
      armedAt: Date.now(),
    };
    handle = ctx.timeout(() => {
      if (disposed || my !== generation) return;
      const work = next ? fireTimer(next.slot) : Promise.resolve();
      work
        .catch(() => {})
        .finally(() => {
          // Only the current chain re-arms; a superseded one must not spawn a
          // second timer alongside the one saveSchedule() just armed.
          if (!disposed && my === generation) scheduleNext().catch(() => {});
        });
    }, delay);
  };

  timerRearm = () => {
    if (disposed) return;
    generation += 1; // invalidate any in-flight chain
    try {
      if (handle) handle();
    } catch {
      /* ignore */
    }
    handle = null;
    timerState = { nextAt: null, slotId: null, kind: null, armedAt: null };
    scheduleNext().catch(() => {});
  };

  scheduleNext().catch(() => {});
  return () => {
    disposed = true;
    timerRearm = null;
    timerState = { nextAt: null, slotId: null, kind: null, armedAt: null };
    try {
      if (handle) handle();
    } catch {
      /* ignore */
    }
  };
}

// ---------------------------------------------------------------------- HTTP

function sendJson(res, value, status = 200) {
  const body = JSON.stringify(value);
  try {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(body);
  } catch {
    /* client gone */
  }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    // Silently falling back to {} would turn a broken /api/refresh body into a
    // real (non-dry) run, so make the bad payload explicit.
    const err = new Error('请求体不是合法 JSON');
    err.code = 'bad-json';
    throw err;
  }
}

async function statePayload(force = false) {
  const [probe, status, schedule, task, history, rows, jobs] = await Promise.all([
    getProbe(force),
    readJson(STATUS_FILE),
    readSchedule(),
    taskReport(force).catch(() => ({ ok: false, task: { exists: false } })),
    readHistory(12),
    rowsPayload(),
    jobStates(force).catch(() => []),
  ]);
  if (rows.stale) ensureRowsFresh();
  // The Windows task can drift from the panel's schedule (registered by hand,
  // or with slots that sit before the vendor publishes). Surface it instead of
  // silently re-registering behind the user's back.
  const expectedTimes = enabledTimes(schedule.slots).sort((a, b) => toMin(a) - toMin(b));
  const registeredTimes = (((task && task.task && task.task.slots) || []).slice()).sort((a, b) => toMin(a) - toMin(b));
  const taskExists = !!(task && task.task && task.task.exists);

  return {
    ok: true,
    now: isoNow(),
    today: dateStamp(),
    probe,
    status,
    schedule,
    windows: WINDOWS,
    task,
    taskDrift: {
      mismatch: taskExists ? expectedTimes.join(',') !== registeredTimes.join(',') : expectedTimes.length > 0,
      expected: expectedTimes,
      registered: registeredTimes,
      exists: taskExists,
    },
    history,
    rows,
    jobs,
    jobWindows: JOB_WINDOWS,
    // How old the probe snapshot is (0 = fresh): the panel can keep polling at
    // 20 s without ever waiting on a 5 s re-read.
    probeAgeS: probeCache.at ? Math.max(0, Math.round((Date.now() - probeCache.at) / 1000)) : null,
    probeRefreshing: !!probeFlight,
    timer: {
      nextAt: timerState.nextAt ? isoOf(timerState.nextAt) : null,
      slotId: timerState.slotId,
      kind: timerState.kind,
    },
    running: {
      refresh: running.refresh
        ? {
            startedAt: running.refresh.startedAt,
            dryRun: running.refresh.dryRun,
            source: running.refresh.source,
            phase: running.refresh.phase || null,
            ext: Array.isArray(running.refresh.ext)
              ? running.refresh.ext.map((x) => ({
                  db: x.db,
                  code: x.code,
                  skipped: x.skipped === true,
                  durationS: x.durationS,
                }))
              : [],
            elapsedS: Math.round((Date.now() - new Date(running.refresh.startedAt).getTime()) / 1000),
          }
        : null,
      audit: running.audit ? { startedAt: running.audit.startedAt } : null,
    },
  };
}

async function handler(req, res) {
  let route = '/';
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    route = decodeURIComponent(url.pathname.slice(BASE.length)) || '/';
    const method = (req.method || 'GET').toUpperCase();

    if (route === '/api/state' && method === 'GET') {
      return sendJson(res, await statePayload(url.searchParams.get('force') === '1'));
    }

    if (route === '/api/refresh' && method === 'POST') {
      const body = await readBody(req);
      const source = /^(manual|tool|timer:[a-z0-9-]{1,40})$/.test(String(body.source || ''))
        ? String(body.source)
        : 'manual';
      try {
        const rec = await runRefresh({ dryRun: body.dryRun === true, source });
        return sendJson(res, { ok: true, started: true, startedAt: rec.startedAt, dryRun: rec.dryRun });
      } catch (err) {
        return sendJson(res, { ok: false, error: `${err && err.message ? err.message : err}` }, 409);
      }
    }

    if (route === '/api/rows' && method === 'GET') {
      return sendJson(res, await rowsPayload());
    }

    if (route === '/api/rows' && method === 'POST') {
      try {
        const rec = await runRows();
        return sendJson(res, { ok: true, started: true, startedAt: rec.startedAt });
      } catch (err) {
        return sendJson(res, { ok: false, error: `${err && err.message ? err.message : err}` }, 409);
      }
    }

    if (route === '/api/audit' && method === 'GET') {
      const cache = await readAuditCache();
      const stale = !cache || Date.now() - (cache.fetchedAt || 0) > AUDIT_TTL;
      return sendJson(res, {
        ok: true,
        running: !!running.audit,
        stale,
        at: cache ? cache.at : null,
        hasData: !!(cache && cache.data),
        data: cache ? cache.data : null,
        error: auditError,
      });
    }

    if (route === '/api/audit' && method === 'POST') {
      try {
        const rec = await runAudit();
        return sendJson(res, { ok: true, started: true, startedAt: rec.startedAt });
      } catch (err) {
        return sendJson(res, { ok: false, error: `${err && err.message ? err.message : err}` }, 409);
      }
    }

    if (route === '/api/schedule' && method === 'GET') {
      return sendJson(res, { ok: true, schedule: await readSchedule(true), windows: WINDOWS });
    }

    if (route === '/api/schedule' && method === 'POST') {
      const body = await readBody(req);
      const check = validateSchedule(body.slots || body);
      if (!check.ok) return sendJson(res, { ok: false, errors: check.errors }, 400);
      const slots = check.slots;
      const saved = await saveSchedule(slots);
      const times = enabledTimes(slots);
      let applied = null;
      try {
        const r = times.length ? await runTaskPs('apply', times.join(',')) : await runTaskPs('disable');
        applied = parseJsonFrom(r.out);
        taskCache = { at: 0, data: null };
      } catch (err) {
        applied = { ok: false, message: `${err && err.message ? err.message : err}` };
      }
      return sendJson(res, {
        ok: true,
        schedule: { ...saved, source: 'file' },
        windows: WINDOWS,
        applied,
        task: await taskReport(true).catch(() => null),
      });
    }

    if (route === '/api/task' && method === 'GET') {
      return sendJson(res, { ok: true, task: await taskReport(url.searchParams.get('force') === '1') });
    }

    // --- every data-update job on this machine -----------------------------
    if (route === '/api/jobs' && method === 'GET') {
      const tasks = await readJobTasks().catch(() => ({}));
      return sendJson(res, {
        ok: true,
        jobs: await jobStates(url.searchParams.get('force') === '1'),
        jobTasks: tasks,
        windows: JOB_WINDOWS,
      });
    }

    if (route === '/api/jobs/run' && method === 'POST') {
      const body = await readBody(req);
      try {
        const rec = await runJob(String(body.key || ''), { dryRun: body.dryRun === true });
        return sendJson(res, {
          ok: true,
          started: true,
          key: body.key,
          startedAt: rec.startedAt || isoNow(),
          dryRun: rec.dryRun === true,
        });
      } catch (err) {
        const message = `${err && err.message ? err.message : err}`;
        // Unknown key is a caller mistake (400); "already running" is a conflict (409).
        const status = err && err.code === 'bad-job' ? 400 : 409;
        return sendJson(res, { ok: false, error: message }, status);
      }
    }

    if (route === '/api/jobs/toggle' && method === 'POST') {
      const body = await readBody(req);
      try {
        const parsed = await toggleJob(String(body.key || ''), body.enabled === true);
        return sendJson(res, { ok: true, applied: parsed, jobs: await jobStates(true) });
      } catch (err) {
        return sendJson(res, { ok: false, error: `${err && err.message ? err.message : err}` }, 400);
      }
    }

    if (route === '/api/jobs/time' && method === 'POST') {
      const body = await readBody(req);
      try {
        const parsed = await setJobTime(String(body.key || ''), String(body.time || ''));
        return sendJson(res, { ok: true, applied: parsed, jobs: await jobStates(true) });
      } catch (err) {
        return sendJson(res, { ok: false, error: `${err && err.message ? err.message : err}` }, 400);
      }
    }

    if (route === '/api/log' && method === 'GET') {
      const lines = Math.max(20, Math.min(2000, Number(url.searchParams.get('lines')) || 200));
      const text = await tailText(PIPELINE_LOG, lines);
      return sendJson(res, { ok: true, file: PIPELINE_LOG, text });
    }

    if (route === '/api/history' && method === 'GET') {
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 30));
      return sendJson(res, { ok: true, runs: await readHistory(limit) });
    }

    return sendJson(res, { ok: false, error: `unknown route ${route}` }, 404);
  } catch (err) {
    const message = `${err && err.message ? err.message : err}`;
    const status = err && err.code === 'bad-json' ? 400 : /body too large/.test(message) ? 413 : 500;
    return sendJson(res, { ok: false, error: message, route }, status);
  }
}

// -------------------------------------------------------------------- render

function fmtProbeText(payload) {
  const lines = [];
  const probe = payload.probe || {};
  if (!probe.ok) {
    lines.push(`探针失败：${probe.error || 'unknown'}`);
  } else {
    lines.push(
      `目标交易日 ${probe.target}（${probe.targetNote}，日历来源 ${probe.calendar ? probe.calendar.source : '?'}）`,
    );
    (probe.dbs || []).forEach((db) => {
      const lag = db.lagDays == null ? '?' : db.lagDays;
      lines.push(
        `- ${db.label}: 最新 ${db.maxDate || '无数据'}，落后 ${lag} 个交易日，状态 ${db.state}${
          db.busy && db.busy.length ? `（维护中 ${db.busy.join(' ')}）` : ''
        }`,
      );
      (db.tables || []).forEach((t) => {
        if (!t.exists) {
          lines.push(`    ${t.name}: 缺失或不可读${t.error ? `（${t.error}）` : ''}`);
          return;
        }
        lines.push(`    ${t.name}: ${t.minDate}..${t.maxDate}，最近一日 ${t.lastCount} 行`);
      });
    });
    const extra = probe.extra || [];
    if (extra.length) {
      lines.push('扩展库（finance / event / ref）：');
      extra.forEach((db) => {
        const lag =
          db.cadence === 'quarterly'
            ? `落后 ${db.lagPeriods == null ? '?' : db.lagPeriods} 个报告期（期望 ${db.expected || '?'}）`
            : db.cadence === 'snapshot'
              ? `快照，${db.snapshotAgeHours == null ? '未知' : db.snapshotAgeHours + ' 小时前抓取'}`
              : `落后 ${db.lagDays == null ? '?' : db.lagDays} 个交易日`;
        lines.push(
          `- ${db.label}（${db.role}）：表 ${db.tablesWithData}/${db.tablesTotal} 有数据，${lag}，状态 ${db.state}${
            db.busy && db.busy.length ? `（写入中 ${db.busy.join(' ')}）` : ''
          }`,
        );
      });
    }
  }
  const st = payload.status;
  if (st) {
    lines.push(
      `最近一次流水线：${st.at || '?'} → 目标 ${st.target || '?'}，耗时 ${st.duration_s || '?'}s，${
        st.ok ? '通过' : '未完成'
      }${st.exit_code != null ? `，exit ${st.exit_code}` : ''}`,
    );
  }
  const task = payload.task && payload.task.task;
  if (task && task.exists) {
    lines.push(
      `Windows 任务 ${task.task}：${task.state}，下次 ${task.nextRun || '-'}，上次 ${task.lastRun || '-'}（${
        task.lastResult || '-'
      }）`,
    );
  } else {
    lines.push('Windows 任务未注册（面板里保存时间即可创建）');
  }
  const slots = (payload.schedule && payload.schedule.slots) || [];
  if (slots.length) {
    lines.push(
      `定时时段：${slots
        .map((s) => `${s.time}${s.enabled ? '' : '(停用)'}·${s.kind === 'morning' ? '早间' : '夜间'}`)
        .join('，')}`,
    );
  }
  const rows = payload.rows;
  if (rows && rows.hasData) {
    const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : '?');
    lines.push(`行数统计 ${rows.at}${rows.stale ? '（已过期，后台重新统计中）' : ''}，合计 ${fmt(rows.totalRows)} 行`);
    (rows.dbs || []).forEach((db) => {
      const cols = (db.tables || [])
        .map((t) => `${t.name} ${fmt(t.rows)}${t.error ? `（${t.error}）` : ''}`)
        .join(' · ');
      lines.push(`- ${db.label}: ${cols}`);
    });
  } else {
    lines.push('行数统计：尚未统计（面板或 POST /quant-db/api/rows 可触发）');
  }
  return lines.join('\n');
}

function fmtAuditText(payload) {
  if (!payload) return '尚无核查结果，先运行一次核查。';
  const head =
    payload.ok === false
      ? `核查失败：${payload.error || '未知原因'}${payload.at ? `（下面是 ${payload.at} 的上一次结果，可能已过期）` : ''}`
      : null;
  if (!payload.data) return head || '尚无核查结果，先运行一次核查。';
  const doc = payload.data;
  const lines = [`核查时间 ${payload.at}，目标交易日 ${doc.target}，耗时 ${Math.round((doc.elapsedMs || 0) / 1000)}s`];
  if (head) lines.unshift(head);
  (doc.dbs || []).forEach((db) => {
    lines.push(`- ${db.label}（${db.verdict}，缺失合计 ${db.gapTotal}）`);
    (db.tables || []).forEach((t) => {
      if (!t.exists) {
        lines.push(`    ${t.name}: 缺失/不可读 ${t.error || ''}`);
        return;
      }
      lines.push(
        `    ${t.name}: ${t.rows} 行，${t.minDate}..${t.maxDate}，覆盖 ${t.coveragePct}%（应有 ${t.expected} 天 / 实有 ${t.present} 天），缺失 ${t.missingCount} 天，重复 ${t.dupes}`,
      );
      if (t.thin && t.thin.length) {
        lines.push(`      行数偏少：${t.thin.map(([d, n]) => `${d}=${n}`).join(' ')}`);
      }
      if (t.missingDates && t.missingDates.length) {
        lines.push(`      缺失样例：${t.missingDates.slice(0, 12).join(' ')}`);
      }
    });
  });
  return lines.join('\n');
}

// --------------------------------------------------------------------- apply

function fmtJobsText(payload) {
  if (!payload || payload.ok === false) {
    const err = (payload && payload.error) || '未知错误';
    return `任务接口失败：${err}`;
  }
  const jobs = payload.jobs || [];
  if (!jobs.length) {
    if (payload.started) return `已启动 ${payload.key || ''}（${payload.startedAt || ''}）`;
    if (payload.applied) return `已应用：${JSON.stringify(payload.applied).slice(0, 300)}`;
    return '没有登记任何更新任务';
  }
  const channel = { panel: '面板', task: '计划任务', extras: '面板附带', manual: '手动' };
  const lines = [];
  if (payload.started) {
    lines.push(`已启动 ${payload.key || ''}（${payload.startedAt || ''}）${payload.running ? '，还在跑，稍后用 action=list 看结果' : ''}`);
  }
  lines.push('更新任务：');
  for (const j of jobs) {
    const t = j.taskState;
    const block = [`- [${channel[j.channel] || j.channel}] ${j.name}`, `  更新 ${j.what}`, `  方式 ${j.how}`];
    if (t) {
      const slotText = (t.slots || []).length ? ` @${t.slots.join('/')}` : '';
      block.push(`  计划任务 ${t.exists ? `${t.state}${slotText}` : '未注册'}${t.nextRun ? `，下次 ${t.nextRun}` : ''}`);
    }
    if (j.schedule) block.push(`  面板时间 ${j.schedule.time}（${j.schedule.enabled ? '启用' : '停用'}）`);
    if (j.lastRun) {
      const code = j.lastRun.code == null ? '' : ` 退出码 ${j.lastRun.code}`;
      const at = String(j.lastRun.at || '未知').replace('T', ' ').slice(0, 19);
      block.push(`  上次 ${at}${code} — ${j.lastRun.summary || ''}`);
    }
    if (j.running) block.push(`  正在运行（自 ${j.running.startedAt}）`);
    lines.push(block.join('\n'));
  }
  return lines.join('\n');
}

export function apply(ctx) {
  const registerRoute = () =>
    ctx.webServer.register({
      kind: 'prefix',
      path: BASE,
      handler: (req, res) => {
        handler(req, res).catch((err) => sendJson(res, { ok: false, error: `${err}` }, 500));
      },
    });
  if (typeof ctx.effect === 'function') ctx.effect(registerRoute);
  else registerRoute();

  const tools = [
    {
      name: 'quant_db_status',
      description:
        'Read all six local quant databases (local_kline.db / daily_basic.db / stk_limit.db plus finance.db / event.db / ref.db): latest stored date, backlog versus the Tushare calendar or the database cadence, recent daily row counts per table, row totals, the last pipeline run, the refresh schedule and the Windows scheduled task state. Use before touching the databases or when the user asks how fresh the data is.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          force: { type: 'boolean', description: 'Skip the 60 s probe cache and re-read the DBs.' },
        },
      },
      timeoutMs: 120_000,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => [{ type: 'text', text: fmtProbeText(value) }],
      },
      async execute(args) {
        const payload = await statePayload(args && args.force === true);
        return payload;
      },
    },
    {
      name: 'quant_db_refresh',
      description:
        'Run the daily update now and wait for it: E:\\Quant\\scripts\\daily_pipeline.ps1 fetches the missing trade dates for the three market databases, then scripts\\fetch_new_dbs.py tops up finance.db (report periods), event.db (daily events) and ref.db (snapshots) from their own resume marks. No retry loop. Accepts dryRun to only report what it would do. Refuses to start if another run is already in flight.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          dryRun: { type: 'boolean', description: 'Preflight only, do not fetch or swap files.' },
        },
      },
      timeoutMs: 900_000,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => {
          if (value && value.ok === false && value.error) {
            return [{ type: 'text', text: `更新没有启动：${value.error}` }];
          }
          return [
            {
              type: 'text',
              text: [
                `启动时间 ${value.startedAt || '?'}，退出码 ${value.code}，耗时 ${value.durationS || '?'}s`,
                value.status
                  ? `流水线状态：目标 ${value.status.target || '?'}，动作 ${(value.status.actions || []).length} 个，落后 ${
                      (value.status.behind || []).join(',') || '无'
                    }`
                  : '未读到流水线状态文件',
                value.tail ? `\n${value.tail}` : '',
              ].join('\n'),
            },
          ];
        },
      },
      async execute(args) {
        let rec;
        try {
          rec = await runRefresh({ dryRun: !!(args && args.dryRun), source: 'tool' });
        } catch (err) {
          // busy: a manual refresh or the Windows task already owns the pipeline
          return { ok: false, error: `${err && err.message ? err.message : err}` };
        }
        const result = await rec.promise;
        const status = await readJson(STATUS_FILE);
        return {
          ok: result.code === 0,
          startedAt: rec.startedAt,
          code: result.code,
          durationS: rec.durationS,
          dryRun: rec.dryRun,
          status,
          tail: String(result.out || '').slice(-3000),
        };
      },
    },
    {
      name: 'quant_db_audit',
      description:
        'Completeness audit of the three market databases (local_kline.db / daily_basic.db / stk_limit.db): exact row counts, first/last trade date, expected trading days from the Tushare calendar, missing dates with a per-year tally, coverage percent, duplicate-key enforcement and recently thin days. The newer finance/event/ref databases are checked by their fetch marks instead (see quant_db_status). Cached for 10 minutes; pass force to re-run (takes 10-60 s).',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          force: { type: 'boolean', description: 'Ignore the 10 minute cache and audit again.' },
        },
      },
      timeoutMs: 600_000,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => [{ type: 'text', text: fmtAuditText(value) }],
      },
      async execute(args) {
        let cache = await readAuditCache();
        const fresh = cache && Date.now() - (cache.fetchedAt || 0) < AUDIT_TTL;
        if (!fresh || (args && args.force === true)) {
          try {
            const rec = await runAudit();
            cache = await rec.promise;
          } catch (err) {
            return {
              ok: false,
              error: `${err && err.message ? err.message : err}`,
              at: cache ? cache.at : null,
              data: cache ? cache.data : null,
            };
          }
        }
        return { ok: true, running: !!running.audit, stale: false, at: cache ? cache.at : null, data: cache ? cache.data : null };
      },
    },
    {
      name: 'quant_db_schedule',
      description:
        'Inspect or change when the databases are updated. Slots must not fire before Tushare publishes: morning slots fall in 09:35-11:30 (adj_factor lands 08:30-09:30 next day), evening slots in 19:35-23:30 (daily 16:00-17:00, daily_basic 17:00-19:00, stk_limit ~19:00). Saving re-registers the Windows task Quant-DailyUpdate.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string', enum: ['get', 'set'], description: 'get (default) or set.' },
          slots: {
            type: 'array',
            description: 'Required for set. One to four {"kind":"morning|evening","time":"HH:mm","enabled":true}.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                kind: { type: 'string', enum: ['morning', 'evening'] },
                time: { type: 'string', description: 'HH:mm local time.' },
                enabled: { type: 'boolean' },
              },
              required: ['kind', 'time'],
            },
          },
        },
      },
      timeoutMs: 180_000,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => {
          const slots = (value.schedule && value.schedule.slots) || [];
          const task = value.task && value.task.task;
          const lines = [
            `时段：${slots.map((s) => `${s.time}${s.enabled ? '' : '(停用)'}·${s.kind}`).join('，') || '无'}`,
            `允许范围：早间 ${WINDOWS.morning.min}-${WINDOWS.morning.max}（${WINDOWS.morning.vendor}）；夜间 ${WINDOWS.evening.min}-${WINDOWS.evening.max}（${WINDOWS.evening.vendor}）`,
            task && task.exists
              ? `Windows 任务：${task.state}，下次 ${task.nextRun || '-'}`
              : 'Windows 任务：未注册',
          ];
          if (value.errors && value.errors.length) lines.push(`失败：${value.errors.join('；')}`);
          return [{ type: 'text', text: lines.join('\n') }];
        },
      },
      async execute(args) {
        const action = args && args.action === 'set' ? 'set' : 'get';
        if (action === 'get') {
          return { ok: true, schedule: await readSchedule(true), windows: WINDOWS, task: await taskReport(true) };
        }
        const check = validateSchedule(args && args.slots);
        if (!check.ok) return { ok: false, errors: check.errors, schedule: await readSchedule(true) };
        const saved = await saveSchedule(check.slots);
        const times = enabledTimes(check.slots);
        let applied = null;
        try {
          const r = times.length ? await runTaskPs('apply', times.join(',')) : await runTaskPs('disable');
          applied = parseJsonFrom(r.out);
        } catch (err) {
          applied = { ok: false, message: `${err && err.message ? err.message : err}` };
        }
        taskCache = { at: 0, data: null };
        return {
          ok: !!(applied && applied.ok),
          schedule: { ...saved, source: 'file' },
          windows: WINDOWS,
          applied,
          task: await taskReport(true),
        };
      },
    },
    {
      name: 'quant_db_jobs',
      description:
        'List every data-update job on this machine with its last run, next run and whether it is running: the panel pipeline (DailyUpdate), the publish-triggered early task (DailyUpdate-Early), the maintenance task (DBMaintain), the finance/event/ref fetchers, and the manual rebuilds (qlib binaries, gtja191 factor panels). action=list (default) reads state; action=run starts one job (key required; long rebuilds need confirm=true); action=toggle enables or disables a scheduled-task job; action=time moves a scheduled-task job inside its allowed window.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string', enum: ['list', 'run', 'toggle', 'time'], description: 'What to do. Default list.' },
          key: {
            type: 'string',
            description: 'Job key: pipeline | early | maintain | fin | event | ref | qlib | panels.',
          },
          dryRun: { type: 'boolean', description: 'For pipeline jobs: preflight only.' },
          enabled: { type: 'boolean', description: 'For toggle: true to enable the task, false to disable it.' },
          time: { type: 'string', description: 'For time: HH:mm, must fall inside the job window.' },
          confirm: { type: 'boolean', description: 'Required true to start the heavy manual rebuilds.' },
        },
      },
      timeoutMs: 60_000,
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => [{ type: 'text', text: fmtJobsText(value) }],
      },
      async execute(args) {
        const action = (args && args.action) || 'list';
        if (action === 'list') {
          return { ok: true, jobs: await jobStates(true), windows: JOB_WINDOWS };
        }
        const key = String((args && args.key) || '');
        const job = JOBS.find((j) => j.key === key);
        if (!job) return { ok: false, error: `未知任务 ${key}，可选 ${JOBS.map((j) => j.key).join('/')}` };
        if (action === 'toggle') {
          const parsed = await toggleJob(key, args && args.enabled === true);
          return { ok: true, applied: parsed, jobs: await jobStates(true) };
        }
        if (action === 'time') {
          const parsed = await setJobTime(key, String((args && args.time) || ''));
          return { ok: true, applied: parsed, jobs: await jobStates(true) };
        }
        if (job.kind === 'script' && !(args && args.confirm === true)) {
          return { ok: false, error: `${job.name} 耗时较长，确认请带 confirm=true` };
        }
        try {
          const rec = await runJob(key, { dryRun: args && args.dryRun === true });
          if (job.kind === 'extras') {
            const jobs = await jobStates(true).catch(() => []);
            return { ok: true, started: true, key, startedAt: rec.startedAt, dryRun: !!rec.dryRun, jobs };
          }
          const settle = (rec.promise || Promise.resolve(rec)).then((r) => r || {});
          // The maintenance task runs for minutes and the manual rebuilds for
          // hours; blocking a tool call that long would just time out. Wait a
          // short grace period and, if it is still going, report it as started.
          let graceTimer = null;
          const grace = new Promise((resolve) => {
            graceTimer = setTimeout(() => resolve(null), 20_000);
          });
          const result = await Promise.race([settle, grace]);
          if (graceTimer) clearTimeout(graceTimer);
          if (result === null) {
            const jobs = await jobStates(true).catch(() => []);
            return { ok: true, started: true, key, startedAt: rec.startedAt, dryRun: !!rec.dryRun, running: true, jobs };
          }
          const code = rec.code != null ? rec.code : result && result.code;
          return { ok: code === 0, key, code: code == null ? null : code, tail: String((result && result.out) || '').slice(-1500) };
        } catch (err) {
          return { ok: false, error: `${err && err.message ? err.message : err}` };
        }
      },
    },
  ];

  for (const tool of tools) ctx.tools.register(tool);

  if (typeof ctx.effect === 'function') ctx.effect(() => armTimer(ctx));

  ensureDir(CACHE_DIR).catch(() => {});
  ensureDir(LOG_DIR).catch(() => {});
}
