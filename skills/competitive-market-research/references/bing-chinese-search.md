# Bing Search for Chinese Corporate Intelligence

When researching Chinese companies, partnerships, or market intelligence, Bing (cn.bing.com) via `browser_navigate` is often more effective than general web_search tools because it handles Chinese-language results well and doesn't require JS rendering.

## Search URL Construction

Use `browser_navigate` with a URL-encoded query. The base URL is:

```
https://cn.bing.com/search?q=URL_ENCODED_QUERY
```

### URL encoding for common Chinese characters

| Char | Encoded | Char | Encoded |
|------|---------|------|---------|
| 战略合作 | %E6%88%98%E7%95%A5%E5%90%88%E4%BD%9C |
| 签署 | %E7%AD%BE%E7%BD%B2 |
| 协议 | %E5%8D%8F%E8%AE%AE |
| 泰山保险 | %E6%B3%B0%E5%B1%B1%E4%BF%9D%E9%99%A9 |
| 泰山财产保险 | %E6%B3%B0%E5%B1%B1%E8%B4%A2%E4%BA%A7%E4%BF%9D%E9%99%A9 |

Quick encoding: `python3 -c "import urllib.parse; print(urllib.parse.quote('搜索词'))"`

### Search query patterns for Chinese partnership research

1. **Exact company name + keyword**: `"公司名" 战略合作 协议` — most specific, fewest false matches
2. **Company name + signing**: `"公司名" 战略合作 签署` — catches press releases about signings
3. **Broader search**: `公司名 战略合作` (no quotes) — more results but more noise
4. **Formal name variant**: Try both short name and full legal name (e.g., "泰山保险" AND "泰山财产保险")

### Pagination

Bing paginates with `&first=N` where N = 11, 21, 31, 41, etc. (not 1, 2, 3):

```
Page 1: &first=1  (default)
Page 2: &first=11
Page 3: &first=21
Page 4: &first=31
...
```

## Workflow

1. **Initial search**: `browser_navigate` to the search URL
2. **Scroll**: `browser_scroll` direction=down to reveal full results
3. **Snapshot**: `browser_snapshot` to read results
4. **Next page**: `browser_navigate` to next URL with `&first=21`
5. **Stop condition**: When 2-3 consecutive pages produce only duplicates or noise, stop

## Signal Detection

- Results from authoritative domains (新华网, 央广网, 省政府网站, 大众日报) are primary sources — prefer these
- Results from aggregators (今日头条, 腾讯新闻, 网易, 搜狐) are secondary — useful for cross-referencing but check primary source
- Company's own website (taishanpic.com for 泰山保险) is the definitive source but may not be indexed well
- "About X results" count is unreliable — actual unique results are typically far fewer
- Baidu may have more results but requires CAPTCHA pass; Bing cn.bing.com works without CAPTCHA

## Pitfalls

- Bing may return currency exchange rate results for Chinese company names that contain common characters — try adding quotes around the company name
- Some results are branch-level agreements (分公司/支公司) rather than corporate-level — note the distinction
- Bing's Chinese search quality degrades after ~8-10 pages; at that point, switch to narrower searches
