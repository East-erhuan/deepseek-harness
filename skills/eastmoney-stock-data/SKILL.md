---
name: eastmoney-stock-data
description: "通过东方财富API获取A股实时行情、日K线历史数据、概念板块成分股、公司基本信息、公告批量下载。"
version: 1.0.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [stock, A股, data, finance, 东方财富, 腾讯, API, K线, 行情]
---

# 东方财富A股实时数据获取

通过东方财富公开的HTTP API获取A股实时行情、概念板块成分股和公司基本信息。无需API密钥，直接curl即可。

## 核心接口

### 0. 日K线历史数据（量化回测核心）

**比腾讯API更优：2000条 vs 800条，覆盖2018年至今**

```bash
# secid格式：1.{code}=上海, 0.{code}=深圳
# klt=101:日线, fqt=1:前复权, end=20500101:到未来, lmt=2000:最大条数
curl -sL --max-time 15 \
  -H "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0" \
  -H "Referer: https://quote.eastmoney.com/" \
  "https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=1.600000&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=2000"
```

**返回结构：**
```json
{
  "data": {
    "klines": [
      "2020-01-02,10.50,10.65,10.80,10.30,500000,5300000,4.76,1.43,0.15,1.20",
      ...
    ]
  }
}
```

**字段顺序**（逗号分隔）：
| 索引 | 字段 | 含义 | 单位 |
|------|------|------|------|
| 0 | date | 日期 | YYYY-MM-DD |
| 1 | open | 开盘价 | 元 |
| 2 | close | 收盘价 | 元 |
| 3 | high | 最高价 | 元 |
| 4 | low | 最低价 | 元 |
| 5 | volume | 成交量 | 手 |
| 6 | amount | 成交额 | 元 |
| 7 | amplitude | 振幅 | % |
| 8 | pct_change | 涨跌幅 | % |
| 9 | change | 涨跌额 | 元 |
| 10 | turnover | 换手率 | % |

**参数说明：**
| 参数 | 含义 | 可选值 |
|------|------|--------|
| `secid` | 股票代码 | `1.600000`(上证), `0.000001`(深证), `1.000001`(上证指数) |
| `klt` | K线类型 | `101`=日线, `102`=周线, `103`=月线 |
| `fqt` | 复权方式 | `0`=不复权, `1`=前复权, `2`=后复权 |
| `lmt` | 返回条数 | 最大2000（约8年日线） |
| `end` | 截止日期 | `20500101`=到未来（获取全部） |

**⚠️ 腾讯API限制**：腾讯K线API只返回~800条（约3年），对于需要60日/200日回看周期的策略不适用。量化回测优先使用此接口。

### 1. 概念板块成分股（按市值排序）

```bash
# BK0963 = 商业航天板块（按需替换）
# f20 = 总市值，po=1 降序排列
curl -s -L --max-time 30 \
  -H "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0" \
  -H "Referer: https://www.eastmoney.com/" \
  "https://push2.eastmoney.com/api/qt/clist/get?cb=&fid=f20&po=1&pz=50&pn=1&np=1&fltt=2&invt=2&fs=b:BK0963&fields=f2,f3,f12,f14,f20"
```

**参数说明：**

| 参数 | 含义 | 可选值 |
|------|------|--------|
| `fs` | 筛选条件 | `b:BK0963` = 板块成分股, `m:0+t:6` = 沪市A股, `m:0+t:13` = 深市A股 |
| `fid` | 排序字段 | `f20`=总市值, `f2`=现价, `f3`=涨跌幅, `f12`=代码 |
| `po` | 排序方向 | `0`=升序, `1`=降序 |
| `pz` | 每页条数 | 最大建议50 |
| `pn` | 页码 | 从1开始 |

**关键fields字段：**

| field | 含义 | field | 含义 |
|-------|------|-------|------|
| `f2` | 现价 | `f3` | 涨跌幅(%) |
| `f4` | 涨跌额 | `f12` | 股票代码 |
| `f14` | 股票名称 | `f15` | 最高价 |
| `f16` | 最低价 | `f17` | 开盘价 |
| `f18` | 昨收价 | `f20` | 总市值 |

**返回JSON结构：**
```json
{
  "rc": 0,
  "data": {
    "total": 298,
    "diff": [
      {"f2": 38.10, "f3": 0.71, "f12": "601698", "f14": "中国卫通", "f20": 160950000000}
    ]
  }
}
```

### 2. 公司基本信息（F10）

```bash
# SH = 上海交易所, SZ = 深圳交易所
curl -s -L --max-time 15 \
  -H "User-Agent: Mozilla/5.0" \
  "https://emweb.securities.eastmoney.com/PC_HSF10/CompanySurvey/CompanySurveyAjax?code=SH601698"
```

返回公司名称、英文名、曾用名、A股代码等基本信息。
注意：该接口可能不返回主营业务描述，如需业务详情可尝试其他F10子页面。

### 3. 搜索概念板块代码

用百度搜索 `东方财富 商业航天板块 BK` 然后在结果中提取 `BK\d{4}` 即可找到板块代码。

### 4. 搜索F10新版接口（详细信息）

```bash
# 新版F10接口，含主营业务
curl -s -L --max-time 15 \
  -H "User-Agent: Mozilla/5.0" \
  "https://emweb.securities.eastmoney.com/pc_hsf10/pages/index.html?type=web&code=SH601698&color=r#/gsjj"
```

### 5. 批量指数实时行情（ulist.np）

`ulist.np/get` 端点比 `clist/get` 更不容易被封，适合批量获取指数行情。使用 `secids` 参数批量查询，格式为 `{market}.{code}`（market: 1=上海, 0=深圳）。

```bash
# 批量获取四大指数：上证、深证、创业板、科创50
curl -sL --max-time 10 \
  -H "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0" \
  -H "Referer: https://quote.eastmoney.com/" \
  "https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&invt=2&fields=f2,f3,f4,f12,f13,f14&secids=1.000001,0.399001,0.399006,1.000688"
```

**返回示例：**
```json
{
  "data": {
    "diff": [
      {"f2": 4010.03, "f3": 1.28, "f4": 50.69, "f12": "000001", "f13": 1, "f14": "上证指数"},
      {"f2": 15268.71, "f3": 3.02, "f4": 447.52, "f12": "399001", "f13": 0, "f14": "深证成指"}
    ]
  }
}
```

**secids 格式规则：**
| 交易所 | market前缀 | 示例 |
|--------|-----------|------|
| 上海（上证/科创） | `1.` | `1.000001`（上证）, `1.000688`（科创50） |
| 深圳（深证/创业） | `0.` | `0.399001`（深证）, `0.399006`（创业板） |

**与 clist/get 的区别：** `ulist.np` 不通配查询（需显式给出所有 secids），但更稳定、限流更宽松。适合已知代码列表的批量查询场景。

### 6. 公告批量下载（np-anotice-stock API）

**最可靠的A股公告批量获取方案**，无需API密钥、cookie。2026-07-13实测：天岳先进(688234) 27份公告100%下载成功。

**Step 1 — 获取公告列表**：

```bash
# ann_type=A 是必须的过滤器！不加则返回50000条全市场公告且stock_list过滤失效
curl -sL --max-time 15 \
  -H "User-Agent: Mozilla/5.0" \
  -H "Referer: https://data.eastmoney.com/" \
  "https://np-anotice-stock.eastmoney.com/api/security/ann?\
page_size=30&page_index=1&ann_type=A\
&stock_list=688234\
&begin_time=2026-05-01&end_time=2026-07-13&f=json"
```

**关键参数**：
| 参数 | 含义 | 注意事项 |
|------|------|----------|
| `ann_type=A` | 只查A股公告 | **必须加**！否则返回债券/基金/港股50000条 |
| `stock_list` | 六位代码 | 逗号分隔多只，如`688234,688017` |
| `f=json` | 返回JSON | 不加可能返回JSONP |

**返回**：`art_code`（下载PDF用）、`title_ch`（标题）、`notice_date`（日期）、`columns[0].column_name`（公告类型）。

**Step 2 — 下载PDF**：

```bash
# PDF始终在 pdf.dfcfw.com，模式：H2_{art_code}_1.pdf
# curl直下，不需cookie
curl -sL --max-time 20 \
  -H "User-Agent: Mozilla/5.0" \
  -H "Referer: https://data.eastmoney.com/" \
  -o "公告文件.pdf" \
  "https://pdf.dfcfw.com/pdf/H2_AN202607011826637484_1.pdf"
```

**Python批量模板**：
```python
import json, subprocess, os, time

def download_announcements(stock_code, begin, end, dest_dir):
    # Step 1: get list
    url = (f"https://np-anotice-stock.eastmoney.com/api/security/ann?"
           f"page_size=30&page_index=1&ann_type=A"
           f"&stock_list={stock_code}&begin_time={begin}&end_time={end}&f=json")
    r = subprocess.run(['curl', '-sL', '--max-time', '15',
        '-H', 'User-Agent: Mozilla/5.0',
        '-H', 'Referer: https://data.eastmoney.com/', url],
        capture_output=True, text=True)
    items = json.loads(r.stdout)['data']['list']
    
    for it in items:
        art = it['art_code']
        title = it['title_ch'].split(':',1)[-1].strip().replace('/','_')[:80]
        fpath = os.path.join(dest_dir, f'{title}.pdf')
        if os.path.exists(fpath) and os.path.getsize(fpath) > 10000:
            continue
        subprocess.run(['curl', '-sL', '--max-time', '20',
            '-H', 'User-Agent: Mozilla/5.0',
            '-H', 'Referer: https://data.eastmoney.com/',
            '-o', fpath, f'https://pdf.dfcfw.com/pdf/H2_{art}_1.pdf'])
        time.sleep(0.5)
    return len(items)
```

**与其他方案对比**：
| 方案 | 批量 | 可行性 | 限制 |
|------|:--:|:--:|------|
| SSE static.sse.com.cn curl | ❌ | ❌ | 返回gzip假文件(3872B) |
| Tushare anns_d | ❌ | ❌ | 8120分不够(40203) |
| SSE浏览器 | ❌ | 🟡 | 逐条手动 |
| 巨潮 cninfo API | ❌ | 🟡 | 需orgId |
| **东方财富 np-anotice** | ✅ | ✅ | **推荐** |

## Python调用模板

```python
import subprocess, json

def safefloat(v):
    """安全转换，处理停牌股'-'"""
    try:
        return float(v) if v and v != '-' else 0.0
    except:
        return 0.0

def get_board_stocks(board_code="BK0963", sort_by="f20", desc=True, page_size=50):
    """获取概念板块成分股"""
    url = (
        f"https://push2.eastmoney.com/api/qt/clist/get?"
        f"cb=&fid={sort_by}&po={1 if desc else 0}"
        f"&pz={page_size}&pn=1&np=1&fltt=2&invt=2"
        f"&fs=b:{board_code}"
        f"&fields=f2,f3,f12,f14,f20"
    )
    
    result = subprocess.run(
        ["curl", "-s", "-L", "--max-time", "30",
         "-H", "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0",
         "-H", "Referer: https://www.eastmoney.com/",
         url],
        capture_output=True, text=True, timeout=35
    )
    
    data = json.loads(result.stdout)
    stocks = []
    for s in data['data']['diff']:
        stocks.append({
            'code': str(s.get('f12', '')),
            'name': str(s.get('f14', '')),
            'price': safefloat(s.get('f2')),
            'chg_pct': safefloat(s.get('f3')),
            'market_cap': safefloat(s.get('f20'))
        })
    
    return stocks, data['data']['total']
```

## push2 API 被封时的浏览器降级策略

当 `push2.eastmoney.com` API 返回空响应（curl 报 "Empty reply from server"）时，东方财富的数据中心 Web 页面通常仍可访问。使用 `browser_navigate` + `browser_console` 提取页面中的表格数据。

### 推荐降级链（按稳定性和数据完整度排序）

1. **`ulist.np/get` API** → 先尝试这个端点（比 `clist/get` 更宽松），用于批量指数查询
2. **Quote 页面标题** → `quote.eastmoney.com/zsXXXXXX.html`，页面 title 直接含收盘数据，无需 JS 渲染
3. **数据中心页面** → `data.eastmoney.com/bkzj/hy.html`，顶部文本含涨跌家数+成交额
4. **金融新闻收盘播报** → `finance.eastmoney.com/a/czqyw.html`，文章含涨停数+领涨板块+总结
5. **新浪财经 API** → `vip.stock.finance.sina.com.cn`（见下方备选数据源），用于全市场排序
6. **腾讯财经 API** → `qt.gtimg.cn` 用于指数行情，`web.ifzq.gtimg.cn` 用于日K线

### 核心数据页面

| 页面 URL | 可提取数据 |
|----------|-----------|
| `https://quote.eastmoney.com/zs000001.html` | 上证指数页面标题含收盘价+涨跌幅+涨跌额（如`上证指数 4010.03 50.69(1.28%)`） |
| `https://quote.eastmoney.com/zs399001.html` | 同上，深证成指 |
| `https://quote.eastmoney.com/zs399006.html` | 同上，创业板指 |
| `https://quote.eastmoney.com/zs000688.html` | 同上，科创50 |
| `https://data.eastmoney.com/bkzj/hy.html` | 上证/深证涨跌家数、成交额、行业板块排行（名称+涨跌幅+主力净流入） |
| `https://data.eastmoney.com/bkzj/gn.html` | 概念板块资金流向排行 |
| `https://data.eastmoney.com/stock/tradedetail.html` | 龙虎榜详情（含净买额/涨跌幅/上榜理由） |
| `https://quote.eastmoney.com/center/gridlist.html` | 行情中心首页，含沪深港通额度数据 |
| `https://finance.eastmoney.com/a/czqyw.html` | 收盘播报文章，含涨停数、领涨/领跌板块、成交额汇总 |

### 提取页面表格数据

```javascript
// 在 browser_console 中执行，从第1个表格提取行情数据
(() => {
    const rows = document.querySelectorAll('table tbody tr');
    const data = [];
    rows.forEach(row => {
        const cells = row.querySelectorAll('td');
        if (cells.length >= 5) {
            data.push({
                name: cells[1]?.textContent?.trim(),       // 名称
                pct_change: cells[3]?.textContent?.trim(), // 涨跌幅
                net_flow: cells[4]?.textContent?.trim()    // 主力净流入
            });
        }
    });
    return JSON.stringify(data);
})();
```

### 市场概览数据（无需表格）

`data.eastmoney.com/bkzj/hy.html` 页面顶部直接显示：
- 上证/深证实时行情 + 涨跌家数 + 成交额
- 格式示例：`上证 : 4057.78 ↓-26.19 ↓-0.64% 1.27万亿元 (涨: 581 平: 29 跌: 1742)`

这些文本在 `browser_snapshot` 的 StaticText 中直接可见，无需额外提取。

### 金融新闻页作为市场简报数据源

当 push2 API 被封且需要获取"涨停家数、领涨/领跌板块、市场概况"等汇总数据时，东方财富财经频道的收盘播报文章是最可靠的数据源。即使 API 全部不可用，该页面仍能正常访问。

**数据页面：** `https://finance.eastmoney.com/a/czqyw.html`

**可提取的关键信息（从文章标题和摘要）：**
- 涨停家数（如"逾140只股涨停"）
- 领涨板块（如"电子化学品、半导体、能源金属涨幅居前"）
- 领跌板块（如"煤炭跌幅居前"）
- 北向/南向资金动向
- 市场成交额

**提取模式：** `browser_navigate` 到该页面 → 查找标题含"收盘播报"的文章 → `browser_click` 进入 → `browser_snapshot` 提取全文数据。

该页面还常有时事关联文章（如"美方将阿里巴巴列入涉军清单"），可帮助理解当日市场逻辑。

## 腾讯财经指数行情补充

当 push2 API 被封且指数数据通过浏览器页面不易提取时，腾讯财经 `qt.gtimg.cn` 是补充指数数据的最简方式。

```bash
# 批量获取四大指数
curl -s -L --max-time 10 \
  -H "User-Agent: Mozilla/5.0" \
  "https://qt.gtimg.cn/q=sh000001,sz399001,sz399006,sh000688"
```

返回 GBK 编码文本，`~` 分隔字段。关键字段索引：
- `[1]` 名称, `[3]` 现价, `[4]` 昨收, `[31]` 涨跌额, `[32]` 涨跌幅(%)
- `[6]` 成交量(手), `[37]` 成交额(万元)

Python 解析模板：
```python
import re, subprocess

def get_index_tencent(codes=['sh000001','sz399001','sz399006','sh000688']):
    url = f"https://qt.gtimg.cn/q={','.join(codes)}"
    raw = subprocess.run(['curl', '-sL', '--max-time', '10', url],
                         capture_output=True).stdout.decode('gbk')
    indices = {}
    for line in raw.strip().split('\n'):
        m = re.search(r'v_(\w+)="([^"]*)"', line)
        if m:
            parts = m.group(2).split('~')
            indices[m.group(1)] = {
                'name': parts[1], 'close': float(parts[3]),
                'pct_change': float(parts[32]),
                'amount_yi': float(parts[37]) / 1e4 if len(parts) > 37 else 0
            }
    return indices
```

## 常见坑

1. **停牌股处理**：停牌股票的 `f2`（现价）字段值为字符串 `"-"`，必须用 `safefloat()` 处理
2. **市值字段单位**：`f20` 返回值单位是**元**，要转为亿需除以 `1e8`
3. **请求头必备**：必须带 `Referer` 和 User-Agent，否则可能被拒
4. **板块成分股数量变化**：总数 `total` 会随市场变化，分页时注意使用 `total` 值
5. **push2 API 频繁调用被封**：短时间内多次调用会被限流，加入 `time.sleep(1.5)` 间隔
6. **腾讯K线成交量单位**：`web.ifzq.gtimg.cn` 返回的 `volume` 字段单位是**手**（1手=100股），需乘以 100 转换为股。东方财富 API 的成交量单位也是手，两者一致
7. **腾讯API编码**：`qt.gtimg.cn` 返回 **GBK 编码**，必须 `.decode('gbk')` 而非 UTF-8
8. **腾讯板块接口不可用**：概念/行业板块排行在腾讯不可用，需回退到东方财富
9. **北交所代码判断**：920xxx 不能简单用 `code.startswith('9')` 判断为上海，应用 `startswith(('60', '68'))`

## 备选数据源：新浪财经 API（全市场排序 + 成交额排行）

当东方财富 push2 被封且需要全市场按成交额排序的股票列表时，新浪财经 API 是最佳替代方案。**比腾讯 API 更适合批量排名类查询。**

### 全A股按成交额排行

```bash
# sort=amount 按成交额降序, node=hs_a 沪深A股
# page从1开始, num最大80
curl -sL --max-time 15 \
  -H "User-Agent: Mozilla/5.0" \
  -H "Referer: https://vip.stock.finance.sina.com.cn/" \
  'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=1&num=80&sort=amount&asc=0&node=hs_a'
```

**关键字段：**

| 字段 | 含义 | 单位 |
|------|------|------|
| `symbol` | 市场+代码（如 `sh603986`） | — |
| `code` | 纯代码（如 `603986`） | — |
| `name` | 股票名称 | — |
| `trade` | 现价 | 元 |
| `changepercent` | 涨跌幅 | % |
| `amount` | **成交额** | **元** |
| `volume` | 成交量 | 股 |
| `turnoverratio` | 换手率 | % |
| `mktcap` | 总市值 | 万元 |
| `per` | 市盈率 | — |
| `pb` | 市净率 | — |

**参数说明：**
- `page`：页码（从1开始）
- `num`：每页条数（最大80）
- `sort`：排序字段（`amount`=成交额, `volume`=成交量, `changepercent`=涨跌幅, `code`=代码）
- `asc`：`0`=降序, `1`=升序
- `node`：`hs_a`=沪深A股, `sh_a`=沪A, `sz_a`=深A

**用途**：计算交易拥挤度、Top N 成交占比等需要全市场排序的场景。详见 `references/trading-congestion.md`。

### 批量获取多页（Python模板）

```python
import json, subprocess, time

def get_stocks_by_amount(pages=7, per_page=80):
    """获取按成交额排序的全A股列表"""
    stocks = []
    for page in range(1, pages + 1):
        url = (
            'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/'
            f'Market_Center.getHQNodeData?page={page}&num={per_page}'
            '&sort=amount&asc=0&node=hs_a'
        )
        raw = subprocess.run(
            ['curl', '-sL', '--max-time', '15',
             '-H', 'User-Agent: Mozilla/5.0',
             '-H', 'Referer: https://vip.stock.finance.sina.com.cn/',
             url],
            capture_output=True, text=True, timeout=20
        )
        data = json.loads(raw.stdout)
        for s in data:
            stocks.append({
                'code': s.get('code', ''),
                'name': s.get('name', ''),
                'amount': s.get('amount', 0),  # 元
                'change_pct': s.get('changepercent', 0),
                'turnover_ratio': s.get('turnoverratio', 0),
            })
        time.sleep(0.5)  # 礼貌节流
    return stocks
```：`major_news` 返回的JSON中，`content` 字段内嵌的HTML使用多层 `\"` 转义（如 `\\\\\\\\\\\"`），Python的 `json.loads` 或 `ast.literal_eval` 难以直接解析。最佳处理方式：使用 terminal `grep -oP` 直接在原始输出文件中搜索中文关键词提取标题片段，比尝试完整解析JSON更高效可靠。
8. **北交所 920xxx 代码的市场判断**：北交所新版代码以 `92` 开头（如 920808 曙光数创），旧版以 `8` 开头。不能用 `code.startswith('9')` 判断上海市场，会错误地把 920xxx 归类为SH。正确做法：上海用 `startswith(('60', '68'))`，北交所用 `startswith(('8', '92'))`。
9. **腾讯指数API编码**：`qt.gtimg.cn` 返回 **GBK 编码**，必须 `.decode('gbk')` 而非 UTF-8。指数的字段分隔符与个股不同（用 `~` 而非逗号），字段索引也不同——指数的涨跌幅在 `[32]`，成交额在 `[37]`（单位万元）。
10. **腾讯板块接口不可用**：`pt01801*` 等板块代码在 `qt.gtimg.cn` 上返回 `pv_none_match`，`web.ifzq.gtimg.cn` 的 board API 返回 404。腾讯不提供概念/行业板块排行，板块数据需回退到东方财富页面提取。
11. **板块代码非固定（⚠️ 2026-07-13验证）**：东方财富定期轮换概念板块代码。本次会话实测：BK1170（CPO）返回医药股，BK1135（光通信）返回金融股，BK1091（半导体设备）返回空。同一板块名称的BK代码可能在几周内完全失效。**每次使用前必须用2-3只返回股票人工验证**。验证失败时：优先从 `moneyflow_ind_dc` 返回数据中搜索板块名→代码映射；或跳过概念代码，直接拉已知龙头日线。
12. **SSE公告PDF curl下载一律失败**：上交所 `static.sse.com.cn` 的PDF直链对curl做了严格反爬，返回3872字节的gzip错误页而非真实PDF。只能用浏览器浏览，无法直接下载到本地。替代方案：东方财富公告页面或巨潮资讯网(cninfo.com.cn)。详见 `references/sse-announcement-scraping.md`。
13. **Tushare 8120积分权限边界**：`anns_d`/`irm_qa_sh`/`research_report`/`dc_concept` 返回40203。可用的公告类接口仅 `disclosure_date`/`forecast`/`express`。详见 `references/tushare-permission-tiers.md`。

## 选股结果导出至交易软件

选股研究完成后，可将股票列表自动导出为通达信/同花顺可导入的文件。详见 `references/import-formats.md`。

脚本: `scripts/generate_import_files.py` — 从报告的 Markdown 表格中自动提取股票代码，生成 .blk / .xml / .txt 三套导入文件。

```bash
python generate_import_files.py 报告文件.md
```

## 选股报告 → 交易软件导入文件

当用户完成选股研究后，需要将股票列表导入通达信/同花顺时：

1. **格式规范** → 加载 `references/import-formats.md`（通达信 .blk 格式、同花顺 .txt 格式）
2. **自动生成** → 使用 `scripts/generate_import_files.py` 从 Markdown 报告中提取代码并生成导入文件

**关键 Pitfall**：同花顺自选股导入是 **TXT 格式**（纯6位代码，一行一个），不是 XML。曾被纠正过。

## 已知板块代码速查

| 板块名称 | 代码 | 成分股数(参考) |
|----------|------|---------------|
| **科技/AI** | | |
| 算力概念 | BK1134 | ~194 |
| 东数西算 | BK1072 | ~82 |
| AI芯片 | BK1099 | ~9 |
| 算力租赁 | BK1155 | ~103 |
| 液冷服务器 | BK1160 | ~74 |
| 信创 | BK1104 | ~245 |
| 半导体 | BK1036 | ~176 |
| 国产芯片 | BK0891 | ~375 |
| **机器人/汽车** | | |
| 机器人执行器 | BK1145 | ~35 |
| 人形机器人 | BK1184 | ~238 |
| 特斯拉概念 | BK0644 | ~213 |
| 新能源车 | BK0499 | ~189 |
| 汽车零部件 | BK0481 | ~272 |
| **航天** | | |
| 商业航天 | BK0963 | ~298 |
| 卫星互联网 | BK1002 | ~43 |
| 军工 | BK0596 | ~3773 |
| **贸易/消费** | | |
| 消费电子 | BK1009 | ~143 |
| 家电行业 | BK0456 | ~108 |
| 纺织服装 | BK0457 | ~140 |
| 光伏设备 | BK1031 | ~69 |
| **资源/避险** | | |
| 稀土永磁 | BK0539 | ~19 |
| 农业种植 | BK0501 | ~129 |
| **其他** | | |
| 茅指数 | BK0999 | — |

完整版（含更多板块及验证日期）见 `references/board-codes.md`。

## 研报数据获取（数据中心Web + `window.initdata` 提取）

东方财富研报中心页面（`data.eastmoney.com/report/`）在加载时将第1页数据注入全局变量 `window.initdata`。通过 `browser_console` 可直接读取已加载数据，无需API密钥。

**关键页面入口：** 个股研报、行业研报、策略报告、宏观研究、券商晨报（均适用同一提取模式）。

详情见 **`references/research-report-api.md`**，含：
- 浏览器提取模板（`browser_console` + `window.initdata`）
- 机构名称双字段策略（`orgName` 全称 + `orgSName` 简称）
- 分页机制与翻页坑（`href="javascript:"` 需完整UI交互触发数据重载）
- 东方财富数据中心API端点 + Tushare备选方案 + 权限说明

## 备选数据源：腾讯财经API（日K线 + 实时行情）

当东方财富 push2 API 不可用时（如服务器环境被拦截），腾讯财经 API 是可靠的备选方案。无需认证，curl 即可。

### 日K线历史数据

```bash
# qfq = 前复权, lmt 后的数字为获取条数, 最多约 320 条
curl -s -L --max-time 15 -H "User-Agent: Mozilla/5.0" \
  "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600276,day,,,120,qfq"
```

**返回JSON结构：**
```json
{
  "code": 0,
  "data": {
    "sh600276": {
      "qfqday": [
        ["2026-04-29", "54.830", "54.990", "55.080", "54.200", "591509.000"],
        ...
      ]
    }
  }
}
```

每条K线的字段：`[日期, 开盘, 收盘, 最高, 最低, 成交量(手)]`

**参数说明：**
- `param` 格式：`{market}{code},day,,,{条数},{复权}`
- `market`：上海用 `sh`，深圳用 `sz`
- `复权`：`qfq`=前复权，留空=不复权

### 实时行情报价

```bash
# 批量查询，逗号分隔
curl -s -L --max-time 15 -H "User-Agent: Mozilla/5.0" \
  "https://qt.gtimg.cn/q=sh600276,sz000001,sz300750"
```

返回 `v_sh600276="1~名称~代码~现价~昨收~开盘~成交量..."` 格式字符串，用 `~` 分隔。关键字段索引：

| 索引 | 含义 | 索引 | 含义 |
|------|------|------|------|
| 1 | 股票名称 | 3 | 股票代码 |
| 4 | 现价 | 5 | 昨收 |
| 6 | 开盘 | 7 | 成交量(手) |

### 代码前缀规则

| 交易所 | 市场 | 前缀 | 示例 |
|--------|------|------|------|
| 上海主板 | SH | `sh` | `sh600276` |
| 科创板 | SH | `sh` | `sh688981` |
| 深圳主板 | SZ | `sz` | `sz000001` |
| 创业板 | SZ | `sz` | `sz300750` |
| 北交所 | BJ | `bj` | `bj920808` |

### 常见坑

1. **腾讯K线API限制**：单次最多返回约320条日K线，如需更长周期需用周线(`week`)或月线(`month`)
2. **腾讯K线成交量单位**：返回值的单位是**手**（1手=100股），与东方财富一致
3. **腾讯API无CORS限制**：终端curl可直接使用，浏览器需注意跨域
4. **两种API选择策略**：先试东方财富 push2（概念板块、F10 信息更全），失败则用腾讯（K线更可靠）
5. **批量拉取节流**：连续快速请求会被限流。加入 `time.sleep(0.25)` 间隔，50只股票约需30秒
6. **回测用次日收益**：量化回测时MUST用 `next_ret`（`ret.shift(-1)`）而非 `ret` 做收益计算，否则结果完全颠倒。详见 `quant-strategy-backtest` 技能。

## Python批量K线获取模板

### 东方财富K线API（推荐，2000条历史）

```python
import subprocess, json

def get_kline_eastmoney(code, days=2000):
    """通过东方财富API获取个股日K线（前复权），2000条≈8年"""
    if code.startswith(('60', '68')):
        secid = f'1.{code}'
    else:
        secid = f'0.{code}'
    
    url = (
        'https://push2his.eastmoney.com/api/qt/stock/kline/get?'
        f'secid={secid}&fields1=f1,f2,f3,f4,f5,f6'
        '&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61'
        f'&klt=101&fqt=1&end=20500101&lmt={days}'
    )
    
    result = subprocess.run(
        ["curl", "-sL", "--max-time", "15",
         "-H", "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0",
         "-H", "Referer: https://quote.eastmoney.com/",
         url],
        capture_output=True, text=True, timeout=20
    )
    
    data = json.loads(result.stdout)
    klines = data.get('data', {}).get('klines', [])
    
    parsed = []
    for row in klines:
        parts = row.split(',')
        if len(parts) >= 6:
            parsed.append({
                'date': parts[0],
                'open': float(parts[1]),
                'close': float(parts[2]),
                'high': float(parts[3]),
                'low': float(parts[4]),
                'volume': float(parts[5]),  # 手
            })
    return parsed
```

### 腾讯K线API（备用，~800条历史）

```python
import subprocess, json

def get_kline_tencent(code, days=120):
    """通过腾讯API获取个股日K线（前复权），最多约800条"""
    if code.startswith('6') or code.startswith('68'):
        market = 'sh'
    else:
        market = 'sz'
    
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={market}{code},day,,,{days},qfq"
    
    result = subprocess.run(
        ["curl", "-s", "-L", "--max-time", "15",
         "-H", "User-Agent: Mozilla/5.0", url],
        capture_output=True, text=True, timeout=20
    )
    
    data = json.loads(result.stdout)
    stock_key = f"{market}{code}"
    klines = data.get('data', {}).get(stock_key, {}).get('qfqday', [])
    
    parsed = []
    for row in klines:
        parsed.append({
            'date': row[0],
            'open': float(row[1]),
            'close': float(row[2]),
            'high': float(row[3]),
            'low': float(row[4]),
            'volume': float(row[5])  # 手
        })
    return parsed
```
