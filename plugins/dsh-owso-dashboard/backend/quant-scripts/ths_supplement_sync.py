#!/usr/bin/env python3
"""同花顺金融数据 API 增补库同步脚本（只写新库，不改现有六个库）。

输出：E:\\Quant\\data\\ths_extra.db

本地口径（与原 SQLite 库对齐）：
  - 代码列名 ts_code，日期列 trade_date = YYYYMMDD（Asia/Shanghai）
  - 指数日线列顺序/含义对齐 event.index_daily：
      ts_code, trade_date, close, open, high, low, pre_close, change, pct_chg, vol, amount
    同花顺 volume(股) / 100 -> vol(手)，turnover(元) / 1000 -> amount(千元)
    pre_close 用序列前一日 close 推导；change / pct_chg 同步推导。
  - 期货 / 期权日线：ts_code, trade_date, open, high, low, close, vol, amount, oi
    volume 原值 -> vol（期货为手、期权为张）；turnover(元) / 1000 -> amount(千元)
    open_interest -> oi
  - 只保留 trade_date <= 本地 local_kline.db daily 的最新 trade_date（避免把未收盘当日写入）

用法：
  python scripts/ths_supplement_sync.py init
  python scripts/ths_supplement_sync.py sync-index
  python scripts/ths_supplement_sync.py sync-futures-meta
  python scripts/ths_supplement_sync.py sync-futures-daily
  python scripts/ths_supplement_sync.py sync-options-meta
  python scripts/ths_supplement_sync.py sync-sentiment
  python scripts/ths_supplement_sync.py verify
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "ths_extra.db"
CACHE = ROOT / ".cache" / "ths_supplement"
LOCAL_KLINE = ROOT / "db" / "local_kline.db"
LOCAL_EVENT = ROOT / "data" / "event.db"
LOCAL_REF = ROOT / "data" / "ref.db"
TZ = timezone(timedelta(hours=8))

TAGS = {
    "cn_concept": "概念",
    "industry": "行业",
    "region": "地域",
    "tszs": "特色",
}


def now_iso() -> str:
    return datetime.now(TZ).isoformat(timespec="seconds")


def read_json(path: Path):
    raw = Path(path).read_bytes()
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        text = raw.decode("utf-16")
    else:
        text = raw.decode("utf-8-sig")
    return json.loads(text)


def write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")


def find_cli() -> str:
    env = os.environ.get("HITHINK_FINANCE_CLI")
    if env and Path(env).exists():
        return env
    appdata = os.environ.get("APPDATA")
    if appdata:
        p = Path(appdata) / "npm" / "hithink-finance.cmd"
        if p.exists():
            return str(p)
    w = shutil.which("hithink-finance")
    if w:
        return w
    raise SystemExit("找不到 hithink-finance CLI；设置 HITHINK_FINANCE_CLI")


CLI = find_cli()


class CliError(RuntimeError):
    def __init__(self, payload: dict | None, text: str = ""):
        self.payload = payload or {}
        self.code = str((payload or {}).get("error", {}).get("code", ""))
        self.retryable = bool((payload or {}).get("error", {}).get("retryable", False))
        super().__init__(text or json.dumps(payload or {}, ensure_ascii=False)[:800])


def _payload_from_output(text: str):
    if not text:
        return None
    s = text.strip()
    i = s.find("{")
    if i < 0:
        return None
    try:
        return json.loads(s[i:])
    except Exception:
        return None


def call_cli(args: list[str], output_path: Path | None = None, timeout: int = 300) -> dict:
    """调用 CLI，返回完整响应信封。output_path 存在且 ok 时直接复用。"""
    if output_path is not None and output_path.exists():
        try:
            cached = read_json(output_path)
            if cached.get("ok") is True:
                return cached
        except Exception:
            pass
    cmd = [CLI] + args
    if "--format" not in args:
        cmd += ["--format", "json"]
    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        cmd += ["--output", str(output_path)]
    cp = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    payload = None
    if output_path is not None and output_path.exists():
        try:
            payload = read_json(output_path)
        except Exception:
            payload = None
    if payload is None:
        payload = _payload_from_output(cp.stdout) or _payload_from_output(cp.stderr)
    if payload is None:
        raise CliError(None, f"CLI 无 JSON 输出 rc={cp.returncode}: {cp.stderr[:500]}")
    if payload.get("ok") is not True:
        raise CliError(payload, f"CLI error {payload.get('error', {}).get('code')}: {payload.get('error', {}).get('message')}")
    return payload


def call_with_retry(args: list[str], output_path: Path | None = None, attempts: int = 4, timeout: int = 300) -> dict:
    for i in range(attempts):
        try:
            return call_cli(args, output_path, timeout=timeout)
        except CliError as e:
            code = e.code or ""
            if code.endswith("4001") or code.endswith("5001") or code.endswith("5002") or code.endswith("5003") or e.retryable:
                if i == attempts - 1:
                    raise
                wait = 2 ** (i + 1)
                print(f"    retry {code} in {wait}s: {e}", flush=True)
                time.sleep(wait)
                continue
            raise
        except subprocess.TimeoutExpired:
            if i == attempts - 1:
                raise
            time.sleep(2)
    raise RuntimeError("unreachable")


# ----------------------------------------------------------------------------
# SQLite schema
# ----------------------------------------------------------------------------

SCHEMA = r"""
CREATE TABLE IF NOT EXISTS _meta (
    key TEXT PRIMARY KEY,
    value TEXT
);
CREATE TABLE IF NOT EXISTS _sync_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    status TEXT,
    detail TEXT
);
CREATE TABLE IF NOT EXISTS _fetch_errors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task TEXT,
    item_key TEXT,
    error TEXT,
    at TEXT
);

CREATE TABLE IF NOT EXISTS ths_index_catalog (
    ts_code TEXT PRIMARY KEY,
    name TEXT,
    tag TEXT NOT NULL,
    tag_name TEXT,
    in_local_ths_index INTEGER,
    fetched_at TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ths_index_daily (
    ts_code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    close REAL,
    open REAL,
    high REAL,
    low REAL,
    pre_close REAL,
    change REAL,
    pct_chg REAL,
    vol REAL,
    amount REAL,
    PRIMARY KEY (ts_code, trade_date)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_index_daily_date ON ths_index_daily(trade_date);

CREATE TABLE IF NOT EXISTS ths_futures_varieties (
    variety_code TEXT PRIMARY KEY,
    quote_code TEXT,
    name TEXT,
    exchange_code TEXT,
    exchange_name TEXT,
    has_night_session INTEGER,
    margin_rate REAL,
    main_contract_thscode TEXT,
    trade_amount REAL,
    price_coefficient REAL,
    price_unit TEXT,
    trade_unit TEXT,
    tick_size REAL,
    contract_multiplier REAL,
    capital_flow REAL,
    long_short_ratio REAL,
    transaction_fee REAL,
    transaction_fee_rate REAL,
    trade_sessions_json TEXT,
    raw_json TEXT,
    fetched_at TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ths_options_varieties (
    variety_code TEXT NOT NULL,
    name TEXT,
    exchange_code TEXT NOT NULL,
    exchange_name TEXT,
    has_night_session INTEGER,
    margin_rate REAL,
    trade_amount REAL,
    price_coefficient REAL,
    price_unit TEXT,
    trade_unit TEXT,
    tick_size REAL,
    contract_multiplier REAL,
    transaction_fee REAL,
    exercise_fee REAL,
    settlement_type TEXT,
    trade_sessions_json TEXT,
    raw_json TEXT,
    fetched_at TEXT,
    PRIMARY KEY (variety_code, exchange_code, name)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ths_futures_contracts (
    ts_code TEXT PRIMARY KEY,
    ticker TEXT,
    name TEXT,
    exchange_code TEXT,
    variety_code TEXT,
    list_date TEXT,
    end_date TEXT,
    last_trade_date TEXT,
    last_delivery_date TEXT,
    fetched_at TEXT
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_futures_contracts_variety ON ths_futures_contracts(variety_code);

CREATE TABLE IF NOT EXISTS ths_futures_continuous (
    ts_code TEXT PRIMARY KEY,
    ticker TEXT,
    name TEXT,
    exchange_code TEXT,
    statistics_date TEXT,
    minute_visit_count INTEGER,
    kline_visit_count INTEGER,
    raw_json TEXT,
    fetched_at TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ths_futures_main_snapshot (
    ts_code TEXT PRIMARY KEY,
    ticker TEXT,
    name TEXT,
    exchange_code TEXT,
    variety_code TEXT,
    variety_name TEXT,
    list_date TEXT,
    end_date TEXT,
    last_trade_date TEXT,
    last_delivery_date TEXT,
    raw_json TEXT,
    fetched_at TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ths_options_contracts (
    ts_code TEXT PRIMARY KEY,
    ticker TEXT,
    name TEXT,
    exchange_code TEXT,
    variety_code TEXT,
    list_date TEXT,
    end_date TEXT,
    last_trade_date TEXT,
    last_delivery_date TEXT,
    fetched_at TEXT
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_options_contracts_variety ON ths_options_contracts(variety_code);

CREATE TABLE IF NOT EXISTS ths_futures_daily (
    ts_code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    open REAL,
    high REAL,
    low REAL,
    close REAL,
    vol REAL,
    amount REAL,
    oi REAL,
    PRIMARY KEY (ts_code, trade_date)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_futures_daily_date ON ths_futures_daily(trade_date);

CREATE TABLE IF NOT EXISTS ths_futures_main_daily (
    ts_code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    open REAL,
    high REAL,
    low REAL,
    close REAL,
    vol REAL,
    amount REAL,
    oi REAL,
    PRIMARY KEY (ts_code, trade_date)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_futures_main_daily_date ON ths_futures_main_daily(trade_date);

CREATE TABLE IF NOT EXISTS ths_options_daily (
    ts_code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    open REAL,
    high REAL,
    low REAL,
    close REAL,
    vol REAL,
    amount REAL,
    oi REAL,
    PRIMARY KEY (ts_code, trade_date)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_options_daily_date ON ths_options_daily(trade_date);

CREATE TABLE IF NOT EXISTS ths_hot_rank_history (
    trade_date TEXT NOT NULL,
    ts_code TEXT NOT NULL,
    ticker TEXT,
    name TEXT,
    rank INTEGER,
    PRIMARY KEY (trade_date, ts_code)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_hot_rank_history_code ON ths_hot_rank_history(ts_code);

CREATE TABLE IF NOT EXISTS ths_limit_up_pool (
    trade_date TEXT NOT NULL,
    ts_code TEXT NOT NULL,
    ticker TEXT,
    name TEXT,
    is_st INTEGER,
    is_new INTEGER,
    last_price REAL,
    pct_chg REAL,
    limit_up_time TEXT,
    limit_up_reason TEXT,
    continue_day_text TEXT,
    continue_day_cnt INTEGER,
    seal_money REAL,
    max_seal_money REAL,
    open_times INTEGER,
    PRIMARY KEY (trade_date, ts_code)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ix_ths_limit_up_pool_code ON ths_limit_up_pool(ts_code);

CREATE VIEW IF NOT EXISTS v_ths_index_daily AS
SELECT d.ts_code, d.trade_date, d.close, d.open, d.high, d.low, d.pre_close,
       d.change, d.pct_chg, d.vol, d.amount, c.name, c.tag, c.tag_name
FROM ths_index_daily d LEFT JOIN ths_index_catalog c ON c.ts_code = d.ts_code;
"""


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("TMP", str(ROOT / ".tmp"))
    os.environ.setdefault("TEMP", str(ROOT / ".tmp"))
    con = sqlite3.connect(str(DB_PATH), timeout=180)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA synchronous=NORMAL")
    return con


def ensure_schema(con: sqlite3.Connection) -> None:
    con.executescript(SCHEMA)
    con.commit()


def set_meta(con, key: str, value: str) -> None:
    con.execute("INSERT INTO _meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))


def start_run(con, task: str) -> int:
    cur = con.execute("INSERT INTO _sync_runs(task,started_at,status) VALUES(?,?,?)", (task, now_iso(), "running"))
    con.commit()
    return int(cur.lastrowid)


def finish_run(con, run_id: int, status: str, detail: str) -> None:
    con.execute("UPDATE _sync_runs SET finished_at=?,status=?,detail=? WHERE id=?", (now_iso(), status, detail[:4000], run_id))
    con.commit()


def log_error(con, task: str, key: str, err: str) -> None:
    con.execute("INSERT INTO _fetch_errors(task,item_key,error,at) VALUES(?,?,?,?)", (task, key, err[:1000], now_iso()))
    con.commit()


def local_cutoff() -> str:
    con = sqlite3.connect(str(LOCAL_KLINE))
    try:
        return con.execute("SELECT max(trade_date) FROM daily").fetchone()[0]
    finally:
        con.close()


def to_ms(d: date) -> int:
    return int(datetime(d.year, d.month, d.day, tzinfo=TZ).timestamp() * 1000)


def ms_to_date(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, TZ).strftime("%Y%m%d")


def local_trade_dates(start: str, end: str) -> list[str]:
    con = sqlite3.connect(str(LOCAL_KLINE))
    try:
        return [r[0] for r in con.execute(
            "SELECT DISTINCT trade_date FROM daily WHERE trade_date BETWEEN ? AND ? ORDER BY trade_date",
            (start, end),
        )]
    finally:
        con.close()


def normalise_tag_date(d: str) -> str:
    return d.replace("-", "")


def iso_from_yyyymmdd(d: str) -> str:
    return f"{d[:4]}-{d[4:6]}-{d[6:]}"


# ----------------------------------------------------------------------------
# Index
# ----------------------------------------------------------------------------


def load_index_catalog(con: sqlite3.Connection, refresh: bool = False) -> list[dict]:
    fetched = now_iso()
    in_local = set()
    if LOCAL_REF.exists():
        lc = sqlite3.connect(str(LOCAL_REF))
        try:
            in_local = {r[0] for r in lc.execute("SELECT ts_code FROM ths_index")}
        finally:
            lc.close()
    all_rows: list[dict] = []
    for tag, tag_name in TAGS.items():
        path = CACHE / "index_catalog" / f"{tag}.json"
        if refresh or not path.exists():
            call_with_retry(["index", "catalog", "--tag", tag], path)
        d = read_json(path)
        for it in d["data"]["item"]:
            all_rows.append({
                "ts_code": it["thscode"],
                "name": it["name"],
                "tag": tag,
                "tag_name": tag_name,
                "in_local_ths_index": 1 if it["thscode"] in in_local else 0,
                "fetched_at": fetched,
            })
    con.executemany(
        "INSERT INTO ths_index_catalog(ts_code,name,tag,tag_name,in_local_ths_index,fetched_at) "
        "VALUES(:ts_code,:name,:tag,:tag_name,:in_local_ths_index,:fetched_at) "
        "ON CONFLICT(ts_code) DO UPDATE SET name=excluded.name, tag=excluded.tag, tag_name=excluded.tag_name, "
        "in_local_ths_index=excluded.in_local_ths_index, fetched_at=excluded.fetched_at",
        all_rows,
    )
    con.commit()
    print(f"index catalog: {len(all_rows)} rows across {len(TAGS)} tags", flush=True)
    return all_rows


def index_window_ms(cutoff: str) -> tuple[int, int]:
    """同花顺指数历史只允许近 5 个自然年：start = 今天往前 5 年的零点。"""
    today = datetime.now(TZ).date()
    try:
        start_day = today.replace(year=today.year - 5)
    except ValueError:
        start_day = today.replace(year=today.year - 5, day=28)
    # cutoff + 1 天的零点（只取到 cutoff 收盘）
    c = date(int(cutoff[:4]), int(cutoff[4:6]), int(cutoff[6:]))
    end_day = c + timedelta(days=1)
    # 以今天零点为上限，避免未来/未收盘数据
    if end_day > today:
        end_day = today
    return to_ms(start_day), to_ms(end_day)


def parse_index_group(group: dict, cutoff: str) -> list[tuple]:
    code = group.get("thscode") or group.get("ts_code")
    rows = sorted(group.get("item") or [], key=lambda x: x["date_ms"])
    out = []
    prev_close = None
    for r in rows:
        td = ms_to_date(int(r["date_ms"]))
        if td > cutoff:
            continue
        close = r.get("close_price")
        op = r.get("open_price")
        hi = r.get("high_price")
        lo = r.get("low_price")
        volume = r.get("volume")
        turnover = r.get("turnover")
        if prev_close is not None and prev_close != 0 and close is not None:
            change = close - prev_close
            pct = change / prev_close * 100.0
        else:
            change = None
            pct = None
        vol = None if volume is None else volume / 100.0   # 股 -> 手
        amt = None if turnover is None else turnover / 1000.0  # 元 -> 千元
        out.append((code, td, close, op, hi, lo, prev_close, change, pct, vol, amt))
        if close is not None:
            prev_close = close
    return out


def sync_index(con: sqlite3.Connection, workers: int = 1, refresh_catalog: bool = False) -> None:
    run = start_run(con, "index")
    try:
        load_index_catalog(con, refresh=refresh_catalog)
        cutoff = local_cutoff()
        start_ms, end_ms = index_window_ms(cutoff)
        codes = [r[0] for r in con.execute("SELECT ts_code FROM ths_index_catalog ORDER BY tag, ts_code")]
        chunks = [codes[i:i + 10] for i in range(0, len(codes), 10)]
        hist_dir = CACHE / "index_history"
        hist_dir.mkdir(parents=True, exist_ok=True)
        start_s = datetime.fromtimestamp(start_ms / 1000, TZ).strftime("%Y%m%d")
        end_s = datetime.fromtimestamp(end_ms / 1000, TZ).strftime("%Y%m%d")
        seen_codes: set[str] = set()
        total_rows = 0
        errors = 0
        t0 = time.time()

        def fetch_chunk(i: int):
            chunk = chunks[i]
            digest = hashlib.md5(",".join(chunk).encode()).hexdigest()[:12]
            out = hist_dir / f"b{i:03d}_{digest}_{start_s}_{end_s}.json"
            d = call_with_retry(
                ["index", "history-batch", "--thscodes", ",".join(chunk),
                 "--start-ms", str(start_ms), "--end-ms", str(end_ms), "--interval", "1d"],
                out,
                timeout=300,
            )
            return i, d

        if workers > 1:
            ex = ThreadPoolExecutor(max_workers=workers)
            futs = {ex.submit(fetch_chunk, i): i for i in range(len(chunks))}
            results = []
            try:
                for f in as_completed(futs):
                    results.append(f.result())
            finally:
                ex.shutdown(wait=True)
            results.sort(key=lambda x: x[0])
        else:
            results = [fetch_chunk(i) for i in range(len(chunks))]

        for i, d in results:
            groups = d.get("data", {}).get("item") or []
            for g in groups:
                code = g.get("thscode") or g.get("ts_code")
                if not code:
                    continue
                seen_codes.add(code)
                rows = parse_index_group(g, cutoff)
                if rows:
                    con.executemany(
                        "INSERT OR REPLACE INTO ths_index_daily"
                        "(ts_code,trade_date,close,open,high,low,pre_close,change,pct_chg,vol,amount) "
                        "VALUES(?,?,?,?,?,?,?,?,?,?,?)", rows)
                total_rows += len(rows)
            con.commit()
            if (i + 1) % 5 == 0 or i == len(chunks) - 1:
                print(f"  index batch {i + 1}/{len(chunks)} seen_codes={len(seen_codes)} rows={total_rows} elapsed={time.time() - t0:.0f}s", flush=True)

        missing = sorted(set(codes) - seen_codes)
        for m in missing:
            log_error(con, "index", m, "not returned by history-batch")
            errors += 1
        set_meta(con, "ths_index_daily.last_sync", now_iso())
        set_meta(con, "ths_index_daily.window_start", start_s)
        set_meta(con, "ths_index_daily.window_end_cutoff", cutoff)
        finish_run(con, run, "ok" if not missing else "partial",
                   json.dumps({"codes": len(codes), "seen": len(seen_codes), "missing": len(missing),
                               "rows_written": total_rows, "window": [start_s, end_s], "cutoff": cutoff},
                              ensure_ascii=False))
        print(f"index: done codes={len(seen_codes)}/{len(codes)} rows={total_rows} missing={len(missing)}", flush=True)
        if missing:
            print("  missing sample:", missing[:10])
    except Exception as e:
        finish_run(con, run, "error", repr(e))
        raise


# ----------------------------------------------------------------------------
# Futures / options metadata
# ----------------------------------------------------------------------------


def _load_or_fetch(path: Path, args: list[str], force: bool = False) -> dict:
    if force or not path.exists():
        call_with_retry(args, path)
    return read_json(path)


def sync_futures_meta(con: sqlite3.Connection, refresh: bool = False) -> None:
    run = start_run(con, "futures-meta")
    try:
        fetched = now_iso()
        fdir = CACHE / "futures"
        var = _load_or_fetch(fdir / "varieties.json", ["futures", "varieties"], refresh)
        rows = []
        for it in var["data"]["item"]:
            rows.append((
                it.get("variety_code"), it.get("quote_code"), it.get("name"), it.get("exchange_code"),
                it.get("exchange_name"), int(bool(it.get("has_night_session"))) if it.get("has_night_session") is not None else None,
                it.get("margin_rate"), it.get("main_contract_thscode"), it.get("trade_amount"),
                it.get("price_coefficient"), it.get("price_unit"), it.get("trade_unit"), it.get("tick_size"),
                it.get("contract_multiplier"), it.get("capital_flow"), it.get("long_short_ratio"),
                it.get("transaction_fee"), it.get("transaction_fee_rate"),
                json.dumps(it.get("trade_sessions"), ensure_ascii=False), json.dumps(it, ensure_ascii=False), fetched,
            ))
        con.executemany(
            "INSERT OR REPLACE INTO ths_futures_varieties VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
        cont = _load_or_fetch(fdir / "main_continuous.json", ["futures", "main-continuous"], refresh)
        rows = []
        for it in cont["data"]["item"]:
            rows.append((it["thscode"], it.get("ticker"), it.get("name"), it.get("exchange_code"),
                         it.get("statistics_date"), it.get("minute_visit_count"), it.get("kline_visit_count"),
                         json.dumps(it, ensure_ascii=False), fetched))
        con.executemany("INSERT OR REPLACE INTO ths_futures_continuous VALUES(?,?,?,?,?,?,?,?,?)", rows)
        main = _load_or_fetch(fdir / "main.json", ["futures", "main"], refresh)
        rows = []
        for it in main["data"]["item"]:
            rows.append((it["thscode"], it.get("ticker"), it.get("name"), it.get("exchange_code"),
                         it.get("variety_code"), it.get("variety_name"), it.get("list_date"), it.get("end_date"),
                         it.get("last_trade_date"), it.get("last_delivery_date"), json.dumps(it, ensure_ascii=False), fetched))
        con.executemany("INSERT OR REPLACE INTO ths_futures_main_snapshot VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", rows)

        cpath = fdir / "contracts_all.json"
        if refresh or not cpath.exists():
            # 分页重取（limit 1000）
            allitems = []
            offset = 0
            while True:
                p = fdir / f"contracts_page_{offset}.json"
                d = call_with_retry(["futures", "contracts", "--limit", "1000", "--offset", str(offset)], p)
                xs = d["data"].get("item") or []
                allitems += xs
                if len(xs) < 1000:
                    break
                offset += 1000
            write_json(cpath, {"items": allitems})
        citems = read_json(cpath)["items"]
        rows = [(i["thscode"], i.get("ticker"), i.get("name"), i.get("exchange_code"), i.get("variety_code"),
                 i.get("list_date"), i.get("end_date"), i.get("last_trade_date"), i.get("last_delivery_date"), fetched)
                for i in citems]
        con.executemany("INSERT OR REPLACE INTO ths_futures_contracts VALUES(?,?,?,?,?,?,?,?,?,?)", rows)
        con.commit()
        set_meta(con, "ths_futures_varieties.last_sync", now_iso())
        finish_run(con, run, "ok", json.dumps({"varieties": len(var["data"]["item"]), "continuous": len(cont["data"]["item"]),
                                                "main": len(main["data"]["item"]), "contracts": len(citems)}))
        print(f"futures meta: varieties={len(var['data']['item'])} continuous={len(cont['data']['item'])} main={len(main['data']['item'])} contracts={len(citems)}", flush=True)
    except Exception as e:
        finish_run(con, run, "error", repr(e))
        raise


def sync_options_meta(con: sqlite3.Connection, refresh: bool = False) -> None:
    run = start_run(con, "options-meta")
    try:
        fetched = now_iso()
        odir = CACHE / "options"
        var = _load_or_fetch(odir / "varieties.json", ["options", "varieties"], refresh)
        rows = []
        for it in var["data"]["item"]:
            rows.append((
                it.get("variety_code"), it.get("name"), it.get("exchange_code"), it.get("exchange_name"),
                int(bool(it.get("has_night_session"))) if it.get("has_night_session") is not None else None,
                it.get("margin_rate"), it.get("trade_amount"), it.get("price_coefficient"), it.get("price_unit"),
                it.get("trade_unit"), it.get("tick_size"), it.get("contract_multiplier"), it.get("transaction_fee"),
                it.get("exercise_fee"), it.get("settlement_type"), json.dumps(it.get("trade_sessions"), ensure_ascii=False),
                json.dumps(it, ensure_ascii=False), fetched,
            ))
        con.executemany("INSERT OR REPLACE INTO ths_options_varieties VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
        cpath = odir / "contracts_all.json"
        if refresh or not cpath.exists():
            allitems = []
            offset = 0
            while True:
                p = odir / f"contracts_page_{offset}.json"
                d = call_with_retry(["options", "contracts", "--limit", "1000", "--offset", str(offset)], p)
                xs = d["data"].get("item") or []
                allitems += xs
                if len(xs) < 1000:
                    break
                offset += 1000
            write_json(cpath, {"items": allitems})
        citems = read_json(cpath)["items"]
        rows = [(i["thscode"], i.get("ticker"), i.get("name"), i.get("exchange_code"), i.get("variety_code"),
                 i.get("list_date"), i.get("end_date"), i.get("last_trade_date"), i.get("last_delivery_date"), fetched)
                for i in citems]
        con.executemany("INSERT OR REPLACE INTO ths_options_contracts VALUES(?,?,?,?,?,?,?,?,?,?)", rows)
        con.commit()
        set_meta(con, "ths_options_varieties.last_sync", now_iso())
        finish_run(con, run, "ok", json.dumps({"varieties": len(var["data"]["item"]), "contracts": len(citems)}))
        print(f"options meta: varieties={len(var['data']['item'])} contracts={len(citems)}", flush=True)
    except Exception as e:
        finish_run(con, run, "error", repr(e))
        raise


# ----------------------------------------------------------------------------
# Futures daily
# ----------------------------------------------------------------------------


def parse_fut_options_daily(d: dict, cutoff: str) -> list[tuple]:
    code = d.get("data", {}).get("thscode")
    out = []
    for r in d.get("data", {}).get("item") or []:
        ts = r.get("timestamp")
        if ts is None:
            continue
        td = ms_to_date(int(ts))
        if td > cutoff:
            continue
        vol = r.get("volume")
        turnover = r.get("turnover")
        out.append((code, td, r.get("open_price"), r.get("high_price"), r.get("low_price"), r.get("close_price"),
                    vol, None if turnover is None else turnover / 1000.0, r.get("open_interest")))
    return out


def sync_futures_daily(con: sqlite3.Connection, workers: int = 1) -> None:
    run = start_run(con, "futures-daily")
    try:
        cutoff = local_cutoff()
        codes = [r[0] for r in con.execute("SELECT ts_code FROM ths_futures_continuous ORDER BY ts_code")]
        if not codes:
            raise RuntimeError("ths_futures_continuous 为空，先跑 sync-futures-meta")
        start_ms = to_ms(date(1990, 1, 1))
        c = date(int(cutoff[:4]), int(cutoff[4:6]), int(cutoff[6:]))
        end_ms = to_ms(c + timedelta(days=1))
        ddir = CACHE / "futures" / "daily"
        ddir.mkdir(parents=True, exist_ok=True)
        total = 0
        errors = 0
        t0 = time.time()

        def fetch(code: str):
            p = ddir / f"{code}.json"
            return code, call_with_retry(
                ["futures", "daily", "--thscode", code, "--start", str(start_ms), "--end", str(end_ms)], p, timeout=300)

        def consume(code, d):
            nonlocal total
            rows = parse_fut_options_daily(d, cutoff)
            if not rows:
                log_error(con, "futures-daily", code, "empty item")
                return 0
            con.executemany("INSERT OR REPLACE INTO ths_futures_daily VALUES(?,?,?,?,?,?,?,?,?)", rows)
            con.commit()
            total += len(rows)
            return len(rows)

        if workers > 1:
            with ThreadPoolExecutor(max_workers=workers) as ex:
                futs = [ex.submit(fetch, c) for c in codes]
                for i, f in enumerate(as_completed(futs)):
                    try:
                        code, d = f.result()
                        consume(code, d)
                    except Exception as e:
                        errors += 1
                        print("  futures err", repr(e)[:200], flush=True)
                    if (i + 1) % 10 == 0 or i == len(codes) - 1:
                        print(f"  futures daily {i + 1}/{len(codes)} rows={total} elapsed={time.time() - t0:.0f}s", flush=True)
        else:
            for i, code in enumerate(codes):
                try:
                    code, d = fetch(code)
                    consume(code, d)
                except Exception as e:
                    errors += 1
                    log_error(con, "futures-daily", code, repr(e))
                if (i + 1) % 10 == 0 or i == len(codes) - 1:
                    print(f"  futures daily {i + 1}/{len(codes)} rows={total} elapsed={time.time() - t0:.0f}s", flush=True)

        set_meta(con, "ths_futures_daily.last_sync", now_iso())
        finish_run(con, run, "ok" if errors == 0 else "partial",
                   json.dumps({"codes": len(codes), "rows_written": total, "errors": errors, "cutoff": cutoff}))
        print(f"futures daily: codes={len(codes)} rows={total} errors={errors}", flush=True)
    except Exception as e:
        finish_run(con, run, "error", repr(e))
        raise


def sync_futures_main_daily(con: sqlite3.Connection, workers: int = 1) -> None:
    """当前主力合约（ths_futures_main_snapshot）的完整日线，补主连序列缺失的最近交易日。"""
    run = start_run(con, "futures-main-daily")
    try:
        cutoff = local_cutoff()
        codes = [r[0] for r in con.execute("SELECT ts_code FROM ths_futures_main_snapshot ORDER BY ts_code")]
        if not codes:
            raise RuntimeError("ths_futures_main_snapshot 为空，先跑 sync-futures-meta")
        start_ms = to_ms(date(1990, 1, 1))
        c = date(int(cutoff[:4]), int(cutoff[4:6]), int(cutoff[6:]))
        end_ms = to_ms(c + timedelta(days=1))
        ddir = CACHE / "futures" / "main_daily"
        ddir.mkdir(parents=True, exist_ok=True)
        total = 0
        errors = 0
        t0 = time.time()

        def fetch(code: str):
            p = ddir / f"{code}.json"
            return code, call_with_retry(
                ["futures", "daily", "--thscode", code, "--start", str(start_ms), "--end", str(end_ms)], p, timeout=300)

        for i, code in enumerate(codes):
            try:
                code, d = fetch(code)
                rows = parse_fut_options_daily(d, cutoff)
                if rows:
                    con.executemany("INSERT OR REPLACE INTO ths_futures_main_daily VALUES(?,?,?,?,?,?,?,?,?)", rows)
                    con.commit()
                    total += len(rows)
                else:
                    log_error(con, "futures-main-daily", code, "empty item")
            except Exception as e:
                errors += 1
                log_error(con, "futures-main-daily", code, repr(e))
                print("  futures main err", code, repr(e)[:200], flush=True)
            if (i + 1) % 10 == 0 or i == len(codes) - 1:
                print(f"  futures main daily {i + 1}/{len(codes)} rows={total} elapsed={time.time() - t0:.0f}s", flush=True)

        set_meta(con, "ths_futures_main_daily.last_sync", now_iso())
        finish_run(con, run, "ok" if errors == 0 else "partial",
                   json.dumps({"codes": len(codes), "rows_written": total, "errors": errors, "cutoff": cutoff}))
        print(f"futures main daily: codes={len(codes)} rows={total} errors={errors}", flush=True)
    except Exception as e:
        finish_run(con, run, "error", repr(e))
        raise


# ----------------------------------------------------------------------------
# Sentiment: hot-stock history (1y), limit-up pool with reasons (1y)
# ----------------------------------------------------------------------------


def sync_sentiment(con: sqlite3.Connection, workers: int = 1, parts: str = "hot,limit") -> None:
    run = start_run(con, "sentiment")
    try:
        cutoff = local_cutoff()
        cut_dt = date(int(cutoff[:4]), int(cutoff[4:6]), int(cutoff[6:]))
        today = datetime.now(TZ).date()
        # 同花顺 hot-stock-history / hot-stock-trend 为近一年滚动窗口
        start_dt = today - timedelta(days=365)
        dates = local_trade_dates(start_dt.strftime("%Y%m%d"), cutoff)
        print(f"sentiment: {len(dates)} trade dates {dates[0] if dates else None} .. {dates[-1] if dates else None}", flush=True)
        total_hot = 0
        total_limit = 0
        errors = 0
        t0 = time.time()

        if "hot" in parts:
            hdir = CACHE / "sentiment" / "hot_stock_history"
            hdir.mkdir(parents=True, exist_ok=True)

            def fetch_hot(td: str):
                p = hdir / f"{td}.json"
                return td, call_with_retry(["special", "hot-stock-history", "--date", iso_from_yyyymmdd(td)], p)

            def consume_hot(td: str, d: dict):
                nonlocal total_hot
                items = d.get("data", {}).get("item") or []
                rows = [(td, it["thscode"], it.get("ticker"), it.get("name"), it.get("rank")) for it in items if it.get("thscode")]
                if rows:
                    con.executemany("INSERT OR REPLACE INTO ths_hot_rank_history VALUES(?,?,?,?,?)", rows)
                    con.commit()
                total_hot += len(rows)
                return len(rows)

            if workers > 1:
                with ThreadPoolExecutor(max_workers=workers) as ex:
                    futs = [ex.submit(fetch_hot, td) for td in dates]
                    for i, f in enumerate(as_completed(futs)):
                        try:
                            td, d = f.result()
                            consume_hot(td, d)
                        except Exception as e:
                            errors += 1
                            print("  hot err", repr(e)[:200], flush=True)
                        if (i + 1) % 20 == 0 or i == len(dates) - 1:
                            print(f"  hot {i + 1}/{len(dates)} rows={total_hot} elapsed={time.time() - t0:.0f}s", flush=True)
            else:
                for i, td in enumerate(dates):
                    try:
                        td, d = fetch_hot(td)
                        consume_hot(td, d)
                    except Exception as e:
                        errors += 1
                        log_error(con, "sentiment-hot", td, repr(e))
                    if (i + 1) % 20 == 0 or i == len(dates) - 1:
                        print(f"  hot {i + 1}/{len(dates)} rows={total_hot} elapsed={time.time() - t0:.0f}s", flush=True)

        if "limit" in parts:
            ldir = CACHE / "sentiment" / "limit_up_pool"
            ldir.mkdir(parents=True, exist_ok=True)
            ticker_to_ts = {}
            if LOCAL_REF.exists():
                rc = sqlite3.connect(str(LOCAL_REF))
                try:
                    ticker_to_ts = {str(r[0]): r[1] for r in rc.execute("SELECT symbol, ts_code FROM stock_basic")}
                finally:
                    rc.close()
            for i, td in enumerate(dates):
                ms = to_ms(date(int(td[:4]), int(td[4:6]), int(td[6:])))
                page = 1
                try:
                    while True:
                        p = ldir / f"{td}_{page}.json"
                        d = call_with_retry(["special", "limit-up-pool", "--date-ms", str(ms), "--page", str(page),
                                             "--size", "200"], p, timeout=180)
                        items = d.get("data", {}).get("item") or []
                        pg = d.get("data", {}).get("pagination") or {}
                        rows = []
                        for it in items:
                            # 同花顺该字段偶发 thscode=null（ticker/name 仍在）；用本地 stock_basic 的 symbol->ts_code 补齐
                            code = it.get("thscode") or ticker_to_ts.get(str(it.get("ticker") or ""))
                            if not code:
                                log_error(con, "sentiment-limit", td, f"missing ts_code for {it.get('ticker')} {it.get('name')}")
                                continue
                            rows.append((td, code, it.get("ticker"), it.get("name"), int(bool(it.get("is_st"))),
                                         int(bool(it.get("is_new"))), it.get("last_price"), it.get("price_change_ratio_pct"),
                                         it.get("limit_up_time"), it.get("limit_up_reason"), it.get("continue_day_text"),
                                         it.get("continue_day_cnt"), it.get("seal_money"), it.get("max_seal_money"),
                                         it.get("open_times")))
                        if rows:
                            con.executemany("INSERT OR REPLACE INTO ths_limit_up_pool VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
                            total_limit += len(rows)
                        con.commit()
                        pages = int(pg.get("pages") or 1)
                        if page >= pages or not items:
                            break
                        page += 1
                except Exception as e:
                    errors += 1
                    log_error(con, "sentiment-limit", td, repr(e))
                    print("  limit err", td, repr(e)[:200], flush=True)
                if (i + 1) % 20 == 0 or i == len(dates) - 1:
                    print(f"  limit {i + 1}/{len(dates)} rows={total_limit} elapsed={time.time() - t0:.0f}s", flush=True)

        if "hot" in parts:
            set_meta(con, "ths_hot_rank_history.last_sync", now_iso())
        if "limit" in parts:
            set_meta(con, "ths_limit_up_pool.last_sync", now_iso())
        finish_run(con, run, "ok" if errors == 0 else "partial",
                   json.dumps({"dates": len(dates), "hot_rows": total_hot, "limit_rows": total_limit, "errors": errors}))
        print(f"sentiment: dates={len(dates)} hot_rows={total_hot} limit_rows={total_limit} errors={errors}", flush=True)
    except Exception as e:
        finish_run(con, run, "error", repr(e))
        raise


def sync_daily(con: sqlite3.Connection, workers: int = 4, budget: int = 150) -> None:
    """只补「新交易日」的同花顺数据（owso 看板日更调用）。

    跟 sync-index / sync-sentiment 的全窗口重取不同，这里只请求本地
    ths_extra.db 里还没有的日期：
      - ths_hot_rank_history：> 已有最大日期 的交易日
      - ths_limit_up_pool  ：> 已有最大日期 的交易日
      - ths_index_daily    ：从已有最大日期再往前一天起取（拿昨收算 pct），只写新日期
    网络失败 / 超预算只记 partial，不影响看板继续用旧数据出图。
    """
    t0 = time.time()
    run = start_run(con, "daily")
    errors = 0
    detail: dict = {"tried": []}

    def _left(seconds: float = 0.0) -> float:
        return budget - seconds - (time.time() - t0)

    try:
        cutoff = local_cutoff()
        today = datetime.now(TZ).date()
        dates = local_trade_dates((today - timedelta(days=365)).strftime("%Y%m%d"), cutoff)
        if not dates:
            finish_run(con, run, "ok", json.dumps({"note": "no local trade dates"}))
            return

        # ---------------- hot-stock-history ----------------
        hmax = con.execute("SELECT MAX(trade_date) FROM ths_hot_rank_history").fetchone()[0]
        need_hot = [d for d in dates if (not hmax or d > hmax)]
        if not hmax:
            need_hot = dates[-10:]
        hdir = CACHE / "sentiment" / "hot_stock_history"
        hdir.mkdir(parents=True, exist_ok=True)
        hot_rows = 0
        hot_ok = 0
        for td in need_hot:
            if _left() <= 0:
                errors += 1
                print(f"  daily: budget exhausted before hot {td}", flush=True)
                break
            detail["tried"].append(f"hot:{td}")
            try:
                p = hdir / f"{td}.json"
                d = call_with_retry(["special", "hot-stock-history", "--date", iso_from_yyyymmdd(td)],
                                    p, attempts=2, timeout=90)
                items = d.get("data", {}).get("item") or []
                rows = [(td, it["thscode"], it.get("ticker"), it.get("name"), it.get("rank"))
                        for it in items if it.get("thscode")]
                if rows:
                    con.executemany("INSERT OR REPLACE INTO ths_hot_rank_history VALUES(?,?,?,?,?)", rows)
                    con.commit()
                    hot_rows += len(rows)
                    hot_ok += 1
                print(f"  daily hot {td}: {len(rows)} rows", flush=True)
            except Exception as e:
                errors += 1
                log_error(con, "daily-hot", td, repr(e)[:500])
                print(f"  daily hot {td}: ERR {repr(e)[:160]}", flush=True)
        if hot_ok:
            set_meta(con, "ths_hot_rank_history.last_sync", now_iso())
        detail["hot_rows"] = hot_rows

        # ---------------- limit-up-pool ----------------
        lmax = con.execute("SELECT MAX(trade_date) FROM ths_limit_up_pool").fetchone()[0]
        need_limit = [d for d in dates if (not lmax or d > lmax)]
        if not lmax:
            need_limit = dates[-10:]
        ldir = CACHE / "sentiment" / "limit_up_pool"
        ldir.mkdir(parents=True, exist_ok=True)
        ticker_to_ts = {}
        if LOCAL_REF.exists():
            rc = sqlite3.connect(str(LOCAL_REF))
            try:
                ticker_to_ts = {str(r[0]): r[1] for r in rc.execute("SELECT symbol, ts_code FROM stock_basic")}
            finally:
                rc.close()
        limit_rows = 0
        limit_ok = 0
        for td in need_limit:
            if _left() <= 0:
                errors += 1
                print(f"  daily: budget exhausted before limit {td}", flush=True)
                break
            detail["tried"].append(f"limit:{td}")
            ms = to_ms(date(int(td[:4]), int(td[4:6]), int(td[6:])))
            try:
                page = 1
                got_td = 0
                while True:
                    p = ldir / f"{td}_{page}.json"
                    d = call_with_retry(
                        ["special", "limit-up-pool", "--date-ms", str(ms), "--page", str(page), "--size", "200"],
                        p, attempts=2, timeout=90)
                    items = d.get("data", {}).get("item") or []
                    pg = d.get("data", {}).get("pagination") or {}
                    rows = []
                    for it in items:
                        code = it.get("thscode") or ticker_to_ts.get(str(it.get("ticker") or ""))
                        if not code:
                            log_error(con, "daily-limit", td, f"missing ts_code for {it.get('ticker')} {it.get('name')}")
                            continue
                        rows.append((td, code, it.get("ticker"), it.get("name"), int(bool(it.get("is_st"))),
                                     int(bool(it.get("is_new"))), it.get("last_price"), it.get("price_change_ratio_pct"),
                                     it.get("limit_up_time"), it.get("limit_up_reason"), it.get("continue_day_text"),
                                     it.get("continue_day_cnt"), it.get("seal_money"), it.get("max_seal_money"),
                                     it.get("open_times")))
                    if rows:
                        con.executemany("INSERT OR REPLACE INTO ths_limit_up_pool VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
                        got_td += len(rows)
                    con.commit()
                    pages = int(pg.get("pages") or 1)
                    if page >= pages or not items:
                        break
                    page += 1
                    if _left() <= 0:
                        errors += 1
                        print(f"  daily limit {td}: budget exhausted mid-pages", flush=True)
                        break
                if got_td:
                    limit_rows += got_td
                    limit_ok += 1
                print(f"  daily limit {td}: {got_td} rows", flush=True)
            except Exception as e:
                errors += 1
                log_error(con, "daily-limit", td, repr(e)[:500])
                print(f"  daily limit {td}: ERR {repr(e)[:160]}", flush=True)
        if limit_ok:
            set_meta(con, "ths_limit_up_pool.last_sync", now_iso())
        detail["limit_rows"] = limit_rows

        # ---------------- index daily（只写新日期） ----------------
        imax = con.execute("SELECT MAX(trade_date) FROM ths_index_daily").fetchone()[0]
        idx_rows = 0
        if imax and cutoff > imax and _left() > 0:
            prev = con.execute("SELECT MAX(trade_date) FROM ths_index_daily WHERE trade_date<?", (imax,)).fetchone()[0] or imax
            pd_dt = date(int(prev[:4]), int(prev[4:6]), int(prev[6:]))
            start_ms = to_ms(pd_dt)
            _, end_ms = index_window_ms(cutoff)
            codes = [r[0] for r in con.execute("SELECT ts_code FROM ths_index_catalog ORDER BY tag, ts_code")]
            chunks = [codes[i:i + 10] for i in range(0, len(codes), 10)]
            hist_dir = CACHE / "index_history_daily"
            hist_dir.mkdir(parents=True, exist_ok=True)
            start_s = pd_dt.strftime("%Y%m%d")

            def _batch(i: int):
                chunk = chunks[i]
                digest = hashlib.md5(",".join(chunk).encode()).hexdigest()[:12]
                out = hist_dir / f"b{i:03d}_{digest}_{start_s}_{cutoff}.json"
                d = call_with_retry(
                    ["index", "history-batch", "--thscodes", ",".join(chunk),
                     "--start-ms", str(start_ms), "--end-ms", str(end_ms), "--interval", "1d"],
                    out, attempts=2, timeout=120)
                return i, d

            # 先探一个 chunk：上游不可达时不要 85 个 chunk 一起重试把时间耗光
            probe = None
            try:
                detail["tried"].append("index:probe")
                probe = _batch(0)
            except Exception as e:
                errors += 1
                log_error(con, "daily-index", "probe", repr(e)[:500])
                print(f"  daily index probe: ERR {repr(e)[:160]}", flush=True)

            if probe is not None:
                ordered: dict[int, dict] = {0: probe[1]}
                rest = list(range(1, len(chunks)))
                failed_chunks = 0
                while rest and _left() > 0 and failed_chunks < 3:
                    wave = rest[:max(1, workers)]
                    rest = rest[len(wave):]
                    with ThreadPoolExecutor(max_workers=max(1, workers)) as ex:
                        futs = {ex.submit(_batch, i): i for i in wave}
                        for f in as_completed(futs):
                            try:
                                i, d = f.result()
                                ordered[i] = d
                            except Exception as e:
                                errors += 1
                                failed_chunks += 1
                                log_error(con, "daily-index", "chunk", repr(e)[:300])
                                print(f"  daily index chunk ERR {repr(e)[:120]}", flush=True)
                if rest:
                    print(f"  daily index: {len(rest)} chunks left for next run", flush=True)
                for i in sorted(ordered):
                    d = ordered[i]
                    groups = d.get("data", {}).get("item") or []
                    for g in groups:
                        code = g.get("thscode") or g.get("ts_code")
                        if not code:
                            continue
                        rows = [r for r in parse_index_group(g, cutoff) if r[1] > imax]
                        if rows:
                            con.executemany(
                                "INSERT OR REPLACE INTO ths_index_daily"
                                "(ts_code,trade_date,close,open,high,low,pre_close,change,pct_chg,vol,amount) "
                                "VALUES(?,?,?,?,?,?,?,?,?,?,?)", rows)
                            idx_rows += len(rows)
                    con.commit()
                if ordered:
                    set_meta(con, "ths_index_daily.last_sync", now_iso())
                    set_meta(con, "ths_index_daily.window_end_cutoff", cutoff)
                detail["index_chunks"] = len(ordered)
                detail["index_chunks_total"] = len(chunks)
        detail["index_rows"] = idx_rows

        status = "ok" if errors == 0 else "partial"
        finish_run(con, run, status,
                   json.dumps({"cutoff": cutoff, "hot_rows": hot_rows, "limit_rows": limit_rows,
                               "index_rows": idx_rows, "errors": errors, **detail}, ensure_ascii=False)[:4000])
        print(f"daily: cutoff={cutoff} hot={hot_rows} limit={limit_rows} index={idx_rows} errors={errors} "
              f"elapsed={time.time() - t0:.0f}s", flush=True)
    except Exception as e:
        finish_run(con, run, "error", repr(e)[:1000])
        raise


# ----------------------------------------------------------------------------
# Verify
# ----------------------------------------------------------------------------

TABLE_KEYS = {
    "ths_index_catalog": "ts_code",
    "ths_index_daily": "ts_code, trade_date",
    "ths_futures_varieties": "variety_code",
    "ths_options_varieties": "variety_code",
    "ths_futures_contracts": "ts_code",
    "ths_futures_continuous": "ts_code",
    "ths_futures_main_snapshot": "ts_code",
    "ths_options_contracts": "ts_code",
    "ths_futures_daily": "ts_code, trade_date",
    "ths_futures_main_daily": "ts_code, trade_date",
    "ths_options_daily": "ts_code, trade_date",
    "ths_hot_rank_history": "trade_date, ts_code",
    "ths_limit_up_pool": "trade_date, ts_code",
}


def verify(con: sqlite3.Connection) -> None:
    print("=== ths_extra.db summary ===")
    for t in TABLE_KEYS:
        exists = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (t,)).fetchone()
        if not exists:
            continue
        n = con.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0]
        cols = [r[1] for r in con.execute(f'PRAGMA table_info("{t}")')]
        if "trade_date" in cols:
            mm = con.execute(f'SELECT min(trade_date), max(trade_date), count(distinct ts_code) FROM "{t}"').fetchone()
            print(f"{t}: rows={n} codes={mm[2]} dates={mm[0]}..{mm[1]}")
        else:
            print(f"{t}: rows={n}")
    print("\n=== index daily coverage ===")
    print(con.execute("SELECT count(*), count(distinct ts_code), min(trade_date), max(trade_date) FROM ths_index_daily").fetchone())
    print("by catalog tag:")
    for r in con.execute("SELECT c.tag_name, count(distinct d.ts_code), count(*), min(d.trade_date), max(d.trade_date) FROM ths_index_daily d JOIN ths_index_catalog c ON c.ts_code=d.ts_code GROUP BY c.tag_name ORDER BY 2 DESC"):
        print(" ", r)
    print("row-count distribution:", con.execute("SELECT min(n), max(n) FROM (SELECT count(*) n FROM ths_index_daily GROUP BY ts_code)").fetchone())
    print("catalog codes with zero bars:", con.execute("SELECT count(*) FROM ths_index_catalog c WHERE NOT EXISTS(SELECT 1 FROM ths_index_daily d WHERE d.ts_code=c.ts_code)").fetchone()[0])
    print("new vs local catalog:", con.execute("SELECT tag, ts_code, name FROM ths_index_catalog WHERE in_local_ths_index=0").fetchall()[:20])

    print("\n=== futures daily ===")
    print(con.execute("SELECT count(*), count(distinct ts_code), min(trade_date), max(trade_date) FROM ths_futures_daily").fetchone())
    print("earliest 5 series:", con.execute("SELECT ts_code, min(trade_date), count(*) FROM ths_futures_daily GROUP BY ts_code ORDER BY min(trade_date) LIMIT 5").fetchall())
    print("latest-date rows:", con.execute("SELECT count(*) FROM ths_futures_daily WHERE trade_date=(SELECT max(trade_date) FROM ths_futures_daily)").fetchone())

    print("\n=== sentiment ===")
    if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ths_hot_rank_history'").fetchone():
        print("hot:", con.execute("SELECT count(*), count(distinct trade_date), count(distinct ts_code), min(trade_date), max(trade_date) FROM ths_hot_rank_history").fetchone())
    if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ths_limit_up_pool'").fetchone():
        print("limit_up:", con.execute("SELECT count(*), count(distinct trade_date), count(distinct ts_code), min(trade_date), max(trade_date) FROM ths_limit_up_pool").fetchone())
        print("reason non-empty:", con.execute("SELECT sum(CASE WHEN limit_up_reason IS NOT NULL AND limit_up_reason != '' THEN 1 ELSE 0 END), count(*) FROM ths_limit_up_pool").fetchone())

    # Compare THS index series to local index_daily (same vendor codes) and unit factors
    print("\n=== local cross-check: 000300.SH ===")
    rows = con.execute("SELECT trade_date, close, vol, amount FROM ths_index_daily WHERE ts_code='000300.SH' ORDER BY trade_date").fetchall()
    if rows:
        lc = sqlite3.connect(str(LOCAL_EVENT))
        try:
            loc = {r[0]: r[1:] for r in lc.execute("SELECT trade_date, close, vol, amount FROM index_daily WHERE ts_code='000300.SH'")}
        finally:
            lc.close()
        common = [r for r in rows if r[0] in loc]
        print("THS rows", len(rows), "common dates", len(common), "range", common[0][0] if common else None, common[-1][0] if common else None)
        if common:
            import statistics
            diffs_close = [abs(r[1] - loc[r[0]][0]) for r in common]
            ratios_vol = [r[2] / loc[r[0]][1] for r in common if loc[r[0]][1]]
            ratios_amt = [r[3] / loc[r[0]][2] for r in common if loc[r[0]][2]]
            print("max abs close diff", max(diffs_close), "median vol ratio", statistics.median(ratios_vol), "median amount ratio", statistics.median(ratios_amt))
    print("\n=== runs ===")
    for r in con.execute("SELECT id,task,status,detail FROM _sync_runs ORDER BY id DESC LIMIT 15"):
        print(r)
    if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='_fetch_errors'").fetchone():
        print("fetch_errors:", con.execute("SELECT task, count(*) FROM _fetch_errors GROUP BY task").fetchall())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("task", choices=["init", "sync-index", "sync-futures-meta", "sync-futures-daily",
                                     "sync-futures-main-daily",
                                     "sync-options-meta", "sync-sentiment", "sync-daily", "verify"])
    ap.add_argument("--workers", type=int, default=1)
    ap.add_argument("--budget", type=int, default=150, help="sync-daily 的时间预算（秒）")
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--parts", default="hot,limit")
    args = ap.parse_args()
    con = connect()
    ensure_schema(con)
    if args.task == "init":
        print("initialised", DB_PATH, "schema; existing tables:", [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")])
    elif args.task == "sync-index":
        sync_index(con, workers=args.workers, refresh_catalog=args.refresh)
    elif args.task == "sync-futures-meta":
        sync_futures_meta(con, refresh=args.refresh)
    elif args.task == "sync-futures-daily":
        sync_futures_daily(con, workers=args.workers)
    elif args.task == "sync-futures-main-daily":
        sync_futures_main_daily(con, workers=args.workers)
    elif args.task == "sync-options-meta":
        sync_options_meta(con, refresh=args.refresh)
    elif args.task == "sync-sentiment":
        sync_sentiment(con, workers=args.workers, parts=args.parts)
    elif args.task == "sync-daily":
        sync_daily(con, workers=args.workers, budget=args.budget)
    elif args.task == "verify":
        verify(con)
    con.close()


if __name__ == "__main__":
    main()
