---
name: wechat-article-extraction
description: Extract and archive content from WeChat Official Account (微信公众号) articles. Use when the user sends a mp.weixin.qq.com/s/ URL, wants to read research reports from WeChat accounts, or needs to extract article text for analysis or vault storage.
---

# WeChat Article Extraction

## When to Use

- User sends a `mp.weixin.qq.com/s/xxxxx` URL
- User wants to read content from a specific WeChat Official Account
- User needs to extract research report content from WeChat for analysis or Obsidian storage
- User asks "打开这篇公众号文章" or "这篇文章写入了知识库"

## Extraction Method: curl with Android UA

The only reliable method in WSL environment is `curl` with a mobile User-Agent. Do NOT use browser tools — WeChat triggers captcha on headless browsers.

### Step 1: Download the HTML

```bash
curl -s -L \
  -H "User-Agent: Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Mobile Safari/537.36" \
  "https://mp.weixin.qq.com/s/XXXXX" \
  -o /tmp/wx_article.html
```

### Step 2: Extract metadata and body

The article text is stored in the JavaScript variable `content_noencode`. Extract with:

```bash
grep -oP "content_noencode: '\\K[^']+" /tmp/wx_article.html | head -1
```

The content is hex-encoded (`\x3c` = `<`, `\x3e` = `>`, `\x26` = `&`). Decode these to get the original HTML, then strip tags for plain text.

Metadata is available from:
- `var nickname` — account name
- `var msg_title` — article title  
- `var publish_time` — publish timestamp (Unix)
- `bizuin` / `msgid` / `msgidx` — article identifier from `s1s_context_info`

### Step 3: Parse and format

Decode hex escapes, strip HTML tags, and format the content. Keep the structure (headings, lists) but remove formatting cruft.

## Batch Download Method: wx-mp-rss-core (MP Backend API)

When the user wants to **batch-download articles from specific WeChat accounts** (for corpus building, style learning, or training data), use **wx-mp-rss-core** rather than the single-article curl method. This tool bypasses the public-facing article page (which triggers captcha) by using the **WeChat MP management backend** — the same interface account operators use to browse other accounts.

**GitHub**: https://github.com/ditingdapeng/wx-mp-rss-core | **⭐6** | **Python** | **Updated 2026-06**

### Principle

```
Your own 公众号 login credentials
  → MP backend (mp.weixin.qq.com management panel)
    → search_feed("中信建投证券研究") → get fakeid
      → fetch_articles(fakeid, count=20, with_content=True)
        → JSON with full article text, title, timestamp, URL
```

This does NOT scrape public article pages. It uses the legitimate MP backend API that account operators use to browse other accounts.

### Installation

```bash
git clone https://github.com/ditingdapeng/wx-mp-rss-core.git
cd wx-mp-rss-core && pip install -e .
python -m playwright install firefox
```

### Key API

```python
from wx_rss import WeChatMP

mp = WeChatMP(token_file="wx_token.json")
mp.login()                                          # QR code in terminal → scan with WeChat
results = mp.search_feed("中信建投证券研究", limit=5)  # search by name
fakeid = results[0]['fakeid']                        # get internal identifier
articles = mp.fetch_articles(fakeid=fakeid, count=20, with_content=True)
# Each article: {id, title, url, digest, content, publish_time, author}
```

### Limitations

| Limit | Detail |
|-------|--------|
| Max 10-20 per fetch | MP backend restriction |
| Serial only | Playwright browser single-threaded |
| Token expires in 3-7d | Delete `wx_token.json` and re-login |
| Must own a 公众号 | Cannot log in without one |
| QR code times out in 180s | Scan quickly when prompted |

### Script Template

See `references/batch-fetch-script.py` for a working batch download script that searches accounts by name, fetches articles with full content, and saves as TXT files with YAML frontmatter to the Obsidian vault.

### Relationship to Single-Article curl Method

| Approach | Use Case | Speed | Auth |
|----------|---------|-------|------|
| curl + Android UA | Single article, quick read | ~2s | None |
| wx-mp-rss-core | Batch corpus, training data | ~20 articles/session  | Your own 公众号 |

## Pitfalls

### Playwright Firefox times out on article pages in WSL

**DO NOT use `with_content=True`** in `mp.fetch_articles()` — the underlying Playwright Firefox `page.goto()` times out (30s) on individual WeChat article pages. curl with Android UA returns HTTP 200 in <1s for the same URLs.

**Fix**: Use `with_content=False` for the article list (fast), then fetch each article's content via `curl + Android UA`. This is the "hybrid approach" — wx-mp-rss-core for authentication + article discovery, curl for content extraction.

### asyncio conflict in Hermes agent process

Running wx-mp-rss-core (which uses Playwright sync API) directly inside a Hermes agent turn crashes with:
```
Playwright Sync API inside the asyncio loop. Please use the Async API instead.
```

**Fix**: Launch the batch script via `terminal(background=true)`, which spawns a clean subprocess without an asyncio event loop.

### QR code image path for Windows access

The QR code is displayed as ASCII art in the terminal AND saved to `static/wx_qrcode.png` in the CWD. The Windows path (`E:\HERMES DOC\03_量化策略\工具\static\wx_qrcode.png`) is easier to scan — open in Windows file explorer and scan with WeChat directly.
Navigating to mp.weixin.qq.com in a browser triggers "环境异常" captcha that requires human interaction. Do NOT attempt browser-based access. Use curl only.

### Sogou WeChat Search is fully blocked
weixin.sogou.com returns anti-spider pages for both curl and browser. The account search (type=1) returns "暂无官方认证订阅号" even for verified accounts. Article search (type=2) loads results via JavaScript that curl cannot render.

### EastMoney Research Center is a partial alternative
`data.eastmoney.com/report/stock.jshtml` shows research reports from many brokerages, but major firms (中信证券, 中信建投, 中金) may not appear in default pagination. The `window.initdata` JS object contains page 1 data and can be read via `browser_console` without network requests.

### Encoding issues with Chinese text
The `content_noencode` format uses `\xNN` hex escapes. `encode('latin-1').decode('unicode_escape')` works for most content but fails on Unicode characters embedded directly in the source. Use regex-based hex replacement (`re.sub(r'\\x([0-9a-fA-F]{2})', replace_fn, raw)`) for robustness.

### Article content may be truncated
The grep output can be very large (4MB+). Use `head -1` to get just the content_noencode line. The raw article body with full styling can exceed terminal buffer limits — extract text only, not HTML.

## Batch Download Method: wx-mp-rss-core (MP Backend)

When the user wants to batch-download articles from specific WeChat accounts (for corpus building, style learning, or research), use **wx-mp-rss-core** rather than the single-article curl method. This tool bypasses the public-facing article page (which has captcha) by using the WeChat MP management backend — the same interface account operators use to browse other accounts.

**Repository**: https://github.com/ditingdapeng/wx-mp-rss-core
**Stars**: 6 | **Language**: Python | **Last updated**: 2026-06-05
**Base**: Forked from we-mp-rss (rachelos/we-mp-rss) with Playwright automation

### How It Works

```
Your WeChat Official Account login
  → MP backend (mp.weixin.qq.com management panel)
    → search_feed("中信建投证券研究") → fakeid
      → fetch_articles(fakeid, count=20, with_content=True)
        → JSON Feed with full article text
```

This is LEGITIMATE usage of the MP platform — you're browsing other accounts through the backend, not scraping public pages.

### Prerequisites

- A WeChat Official Account (公众号) — user has one
- Python 3.8+, Playwright, Firefox/Chromium
- First-time login requires QR code scan (token lasts 3-7 days)

### Quick Start

```bash
pip install wx-mp-rss-core
python -m playwright install firefox
```

```python
from wx_rss import WeChatMP

with WeChatMP() as mp:
    mp.login()  # QR code appears in terminal
    fakeid = mp.get_feed_fakeid("中信建投证券研究")
    articles = mp.fetch_articles(fakeid=fakeid, count=20, with_content=True)
    for a in articles:
        # Save as Markdown for vault
        ...
```

### Limitations (be honest about these)

| Limitation | Detail |
|-----------|--------|
| Max 10-20 articles per fetch | WeChat MP backend limit |
| Serial only | Playwright browser can't parallelize |
| Token expires in 3-7 days | Delete wx_token.json and re-scan |
| Needs your own 公众号 | Must have an MP account to log in |
| MP backend access | Only works from the management panel, not public pages |

### Known Account fakeids

| Account | bizuin | Notes |
|---------|--------|-------|
| 中信建投证券研究 | 3278028246 | Broker research |
| 中信证券研究 | 3535174307 | Broker research |
| 中金点睛 | TBD | Use mp.search_feed() to find |

These bizuin values were extracted from article URLs. The `fakeid` used by wx-mp-rss-core is a DIFFERENT identifier (base64-encoded, like `MzIz...`). Use `mp.search_feed("account name")` to get the correct fakeid.

### Comparison: Single vs Batch

| Method | Use Case | Rate | Setup |
|--------|---------|------|-------|
| curl + Android UA | One article, quick read | ~2s per article | None |
| wx-mp-rss-core | Batch download, corpus building | ~20 articles per session | Playwright + QR scan |

## Vault Integration

When the user says "写入知识库", save extracted articles to:

```
{Obsidian Vault}/raw/{source}-{topic}-{date}.md
```

Format with YAML frontmatter (source, url, date, tags) and clean Markdown body. See `obsidian` skill for vault path and conventions.

## Reference

- This skill was created after a 30+ turn session discovering the above patterns
- For Obsidian vault writing conventions, see the `obsidian` skill's `references/vault-config.md`
