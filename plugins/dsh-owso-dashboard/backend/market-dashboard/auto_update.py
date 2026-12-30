# -*- coding: utf-8 -*-
"""
auto_update.py — 交易日自动更新（Windows 计划任务调用）

流程:
  1. 查交易日历，判断今天/最近是否交易日；非交易日直接退出
  2. 本地 K 线库如果落后，从 Tushare 补 K 线（前复权，按本地最后交易日因子对齐）→ dashboard.db.kline_fill
  3. 跑 fetch.py 补每日指标/涨跌停/指数/两融/ETF/龙虎榜 等
  3b. 跑 ths_supplement_sync.py sync-daily 补同花顺涨停池/人气榜/指数（尽力而为，失败不挡 build）
  4. 跑 build.py 重算并出 HTML
  5. 追加日志到 logs/update_YYYYMM.log

用法:
  python auto_update.py            # 正常跑
  python auto_update.py --force    # 忽略"非交易日"直接跑（调试）
  python auto_update.py --check    # 只打印状态，不动数据
"""
import os
import sys
import time
import sqlite3
import datetime as dt
import subprocess

import pandas as pd
import tushare as ts

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "dashboard.db")
OUT = os.path.join(BASE, "out")
LOG_DIR = os.path.join(BASE, "logs")
KLINE_DB = r"E:\Quant\db\local_kline.db"
TOKEN_FILE = r"C:\Users\24128\.dsh\secrets\tushare.token"
THS_SCRIPT = r"E:\Quant\scripts\ths_supplement_sync.py"
PY = sys.executable

os.makedirs(LOG_DIR, exist_ok=True)


def log(msg, quiet=False):
    line = f"[{dt.datetime.now():%Y-%m-%d %H:%M:%S}] {msg}"
    if not quiet:
        print(line)
    with open(os.path.join(LOG_DIR, f"update_{dt.date.today():%Y%m}.log"),
              "a", encoding="utf-8") as f:
        f.write(line + "\n")


def pro():
    return ts.pro_api(open(TOKEN_FILE).read().strip())


def ro(path):
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def rw():
    c = sqlite3.connect(DB)
    c.executescript("""
    CREATE TABLE IF NOT EXISTS kline_fill(
      ts_code TEXT, trade_date TEXT, open REAL, high REAL, low REAL,
      close REAL, vol REAL, amount REAL,
      PRIMARY KEY(ts_code, trade_date));
    CREATE TABLE IF NOT EXISTS cal(trade_date TEXT PRIMARY KEY);
    """)
    return c


def open_days(p, start, end):
    """交易日历：优先用本地缓存，缺则拉 Tushare 并落库"""
    c = rw()
    have = set(r[0] for r in c.execute(
        "SELECT trade_date FROM cal WHERE trade_date BETWEEN ? AND ?", (start, end)))
    need = pd.date_range(start, end).strftime("%Y%m%d").tolist()
    # 缓存够密也要检查「最新一天」在不在：否则今天刚开盘/收盘时会被旧日历挡住
    stale_tail = end > (max(have) if have else "") and pd.Timestamp(end).weekday() < 5
    if len(have) < len(need) * 0.7 or stale_tail:
        try:
            cal = p.trade_cal(exchange="SSE", start_date=start, end_date=end, is_open="1")
        except Exception as e:                       # 日历接口也挂时别静默退回旧缓存
            cal = None
            log(f"  ⚠ 交易日历拉取失败（{type(e).__name__}），退回本地缓存")
        if cal is not None and len(cal):
            cal[["cal_date"]].rename(columns={"cal_date": "trade_date"}).to_sql(
                "_t", c, if_exists="replace", index=False)
            c.execute("INSERT OR REPLACE INTO cal SELECT trade_date FROM _t")
            c.execute("DROP TABLE _t")
            c.commit()
            have = set(r[0] for r in c.execute(
                "SELECT trade_date FROM cal WHERE trade_date BETWEEN ? AND ?", (start, end)))
        elif end > (max(have) if have else ""):
            log(f"  ⚠ 本地日历止于 {max(have) if have else '无'}，{end} 未确认是交易日")
    c.close()
    return sorted(have)


def local_last():
    try:
        k = ro(KLINE_DB)
        v = k.execute("SELECT MAX(trade_date) FROM daily").fetchone()[0]
        try:
            v = k.execute("SELECT v FROM meta WHERE k='last_update'").fetchone()[0] or v
        except Exception:
            pass
        k.close()
        return v
    except Exception as e:
        log(f"本地K线库读取失败: {e}")
        return None


def fill_kline(p, days):
    """把本地库没有的交易日从 Tushare 补进来（前复权）

    返回成功补到的日期集合；没补到的由调用方转 web_fallback 兜底。
    """
    if not days:
        return set()
    c = rw()
    last = local_last()
    k = ro(KLINE_DB)
    base = pd.read_sql("SELECT ts_code, adj_factor FROM adj_factor WHERE trade_date=?",
                       k, params=(last,))
    k.close()
    base_map = dict(zip(base.ts_code, base.adj_factor))
    n = 0
    done = set()
    for d in days:
        for attempt in range(3):
            try:
                daily = p.daily(trade_date=d)
                adj = p.adj_factor(trade_date=d)
            except Exception as e:                  # 接口挂掉时不要空等 3 轮 120 秒
                log(f"  {d} 拉取异常，跳过：{e}")
                daily = None
                break
            if daily is not None and len(daily) and adj is not None and len(adj):
                break
            if attempt < 2:
                log(f"  {d} 数据未就绪，120 秒后重试 ({attempt + 1}/3)")
                time.sleep(120)
            else:
                log(f"  {d} 数据未就绪，已重试 3 次，放弃")
        if daily is None or not len(daily) or adj is None or not len(adj):
            log(f"  {d} 日线或复权因子缺失，跳过")
            continue
        df = daily[["ts_code", "trade_date", "open", "high", "low", "close", "vol", "amount"]].copy()
        a = adj[["ts_code", "adj_factor"]].copy()
        df = df.merge(a, on="ts_code", how="left")
        df["adj_factor"] = df.adj_factor.fillna(df.ts_code.map(base_map))
        # 新上市股票没有基准因子 → 用自身当日因子做基准（等价于不复权）
        df["adj_factor"] = df.adj_factor.fillna(0)
        ratio = df.apply(lambda r: 1.0 if not r.adj_factor or not base_map.get(r.ts_code)
                         else r.adj_factor / base_map[r.ts_code], axis=1)
        for col in ("open", "high", "low", "close"):
            df[col] = (df[col] * ratio).round(4)
        df = df[["ts_code", "trade_date", "open", "high", "low", "close", "vol", "amount"]]
        df.to_sql("_t", c, if_exists="replace", index=False)
        c.execute("INSERT OR REPLACE INTO kline_fill SELECT * FROM _t")
        c.execute("DROP TABLE _t")
        c.commit()
        n += len(df)
        done.add(d)
        log(f"  K线补齐 {d}: {len(df)} 只")
        time.sleep(0.5)
    c.close()
    return done


def fallback_days(days):
    """Tushare 拿不到当天行情时，用新浪/东财补齐（只写 dashboard.db 的 fill 表）"""
    if not days:
        return True
    try:
        if BASE not in sys.path:
            sys.path.insert(0, BASE)
        import web_fallback
    except Exception as e:
        log(f"  兜底模块不可用：{e}")
        return False
    ok_all = True
    for d in days:
        try:
            t0 = time.time()
            r = web_fallback.fill_day(d, DB, log=lambda *a: log("  " + " ".join(map(str, a))))
            log(f"  ✓ 兜底 {d}（{r.get('provider')}，{r.get('kline')} 只，"
                f"{time.time() - t0:.1f}s）")
        except Exception as e:
            ok_all = False
            log(f"  ✗ 兜底 {d} 失败：{e}")
    return ok_all


def stage(cmd, name):
    t0 = time.time()
    log(f"→ {name}")
    r = subprocess.run([PY, cmd], cwd=BASE, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    tail = (r.stdout or "").strip().splitlines()[-3:]
    for ln in tail:
        log(f"  {ln}")
    if r.returncode != 0:
        log(f"  ✗ {name} 失败 rc={r.returncode}")
        log(f"  stderr: {(r.stderr or '').strip()[-400:]}")
        return False
    log(f"  ✓ {name} {time.time() - t0:.1f}s")
    return True


def ths_stage():
    """同花顺增补库日更（只补新交易日：涨停池 / 人气榜 / 指数）。

    尽力而为：上游不可达、超时都只记日志，继续用已有的 THS 数据出图。
    时间预算留了余量：180s 子进程上限 + fetch ~50s + build ~12s < 插件 300s 刷新上限。
    显式关掉：--no-ths 或 OWSO_SKIP_THS=1。
    """
    if "--no-ths" in sys.argv or os.environ.get("OWSO_SKIP_THS") == "1":
        log("→ 同花顺短线数据：跳过（--no-ths / OWSO_SKIP_THS）")
        return
    if not os.path.exists(THS_SCRIPT):
        log(f"→ 同花顺短线数据：脚本不存在，跳过 {THS_SCRIPT}")
        return
    t0 = time.time()
    log("→ 同花顺短线数据（涨停池 / 人气榜 / 指数，增量）")
    try:
        r = subprocess.run([PY, THS_SCRIPT, "sync-daily", "--workers", "4", "--budget", "100"],
                           cwd=os.path.dirname(THS_SCRIPT), capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=180)
        out = (r.stdout or "").strip()
        for ln in out.splitlines()[-4:]:
            log(f"  {ln}")
        ok = r.returncode == 0 and "errors=0" in out
        if ok:
            log(f"  ✓ 同花顺短线数据 {time.time() - t0:.1f}s")
        else:
            log(f"  ⚠ 同花顺增量部分失败/上游不可达 rc={r.returncode}（沿用已有 THS 数据）"
                f" {time.time() - t0:.1f}s")
            err = (r.stderr or "").strip()[-300:]
            if err:
                log(f"  stderr: {err}")
    except subprocess.TimeoutExpired:
        log("  ⚠ 同花顺同步超时（>180s），沿用已有 THS 数据")
    except Exception as e:
        log(f"  ⚠ 同花顺同步异常：{e}（沿用已有 THS 数据）")


def status():
    c = rw()
    row = c.execute("SELECT MAX(trade_date) FROM mkt").fetchone()
    c.close()
    return {"built": row[0] if row else None, "kline_last": local_last()}


def main():
    force = "--force" in sys.argv
    check = "--check" in sys.argv
    p = pro()
    today = dt.date.today().strftime("%Y%m%d")
    start = (dt.date.today() - dt.timedelta(days=30)).strftime("%Y%m%d")
    days = open_days(p, start, today)
    if not days:
        log("最近 30 天没有交易日，退出")
        return 0
    tgt = days[-1]
    st = status()
    now = dt.datetime.now()

    # 19:00 之前 Tushare 当日行情还没出全，目标退到上一交易日。
    # force 也一样：force 只跳过「已是最新」的短路，不把盘中快照当收盘写进看板。
    if tgt == today and now.hour < 19:
        prev = [d for d in days if d < today]
        if prev:
            tgt = prev[-1]
            log(f"未到 19:00，今日行情未发布，按上一交易日 {tgt} 处理（force 同样只复用已收盘数据）")

    log(f"今天 {today} · 目标 {tgt} · 本地K线 {st['kline_last']} · 看板已出 {st['built']}")
    if check:
        return 0

    gap = [d for d in days if st["kline_last"] and st["kline_last"] < d <= tgt]
    if not force and not gap and st["built"] and st["built"] >= tgt:
        log("看板已是最新，无需更新")
        return 0

    if gap:
        log(f"本地K线落后 {len(gap)} 天：{gap[0]} → {gap[-1]}，从 Tushare 补")
        done = fill_kline(p, gap)
        missing = [d for d in gap if d not in done]
        if missing:
            log(f"Tushare 未补到 {len(missing)} 天：{missing[0]} → {missing[-1]}，转新浪/东财兜底")
            fallback_days(missing)
    else:
        log("本地K线已是最新，跳过补K线")

    ok = stage("fetch.py", "拉取外部数据")
    if ok:
        ths_stage()
        ok = stage("build.py", "重算并出图")

    st = status()
    log(f"完成 · 数据日期 {st['built']} · {'成功' if ok else '有失败'}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
