---
name: insurance-disclosure-download
description: Download annual disclosure reports (年度信息披露报告) from Chinese property insurance company websites. Use when the user asks to batch-download disclosure PDFs from multiple insurers' official sites.
triggers:
  - "下载.*保险公司.*信息披露"
  - "download.*insurance.*disclosure"
  - "年度信息披露报告.*PDF"
  - "同业信息披露"
category: research
---

# Insurance Disclosure Report Download

Batch-download annual disclosure reports from Chinese property insurance company websites.

**Session archives**: `references/2025-session-17-insurers.md` (17家公司完整下载状态 + 12家应收保费率提取结果 + 主表页码速查 + 提取脚本模式), `references/2025-session-12-insurers.md` (早期批量)

## Workflow

### Phase 1: Prepare & Discover (per company)

1. **Navigate to the homepage** with `browser_navigate`. If the homepage fails (connection refused, timeout), the site is likely down — mark as "未找到" and skip.

2. **Find the disclosure menu.** Look for these exact labels in the snapshot:
   - "公开信息披露" — preferred, direct to disclosure section
   - "信息披露" / "信息披露专栏" — common alternative
   - "年度信息" — sometimes nested under a sidebar

3. **Navigate into the annual reports section.** Click through disclosure → annual information. Many sites use SPAs where clicking sidebar links doesn't change the snapshot visibly (content loaded via JS). Don't give up — proceed to JS extraction.

4. **Extract PDF URLs via JS console** when the DOM snapshot is unhelpful:

   ```js
   // Find all PDF links on the page
   Array.from(document.querySelectorAll('a'))
     .filter(a => a.href && a.href.includes('.pdf'))
     .map(a => ({href: a.href, text: a.textContent.trim()}))
   
   // Find links mentioning the target year
   Array.from(document.querySelectorAll('a'))
     .filter(a => a.textContent.includes('2025') || (a.href && a.href.includes('2025')))
     .map(a => ({href: a.href, text: a.textContent.trim().substring(0, 100)}))
   ```

   This works even when the snapshot shows empty list items, because the JS rendering already populated the DOM.

### Phase 2: Download & Verify

5. **Download with curl**, using a browser UA to avoid blocking:

   ```bash
   SAVE_DIR="E:/HERMES DOC/02_保险工作/同业信息披露/2025年度"
   curl -sL --max-time 60 -A 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' \
     '<pdf_url>' -o "${SAVE_DIR}/<公司简称>_2025年度信息披露报告.pdf"
   ```

6. **Verify the downloaded file is a real PDF:**

   ```bash
   file "${SAVE_DIR}/<公司简称>_2025年度信息披露报告.pdf"
   ```

   Expected output: `PDF document, version 1.7, N page(s)`

### Naming Convention

`<公司简称>_2025年度信息披露报告.pdf`

Examples: `浙商财险_2025年度信息披露报告.pdf`, `永诚财险_2025年度信息披露报告.pdf`

## Pitfalls

### JS Dynamic Loading
Many Chinese insurance sites load disclosure lists via API calls that populate the DOM *after* the page renders. The `browser_snapshot` accessibility tree may show empty `<list>` elements, but `browser_console` JS queries WILL find the already-rendered `<a>` tags. **Always try JS extraction before declaring a page empty.**

### Group vs Subsidiary Reports
Some insurance group sites (e.g., 华泰保险集团 at ehuatai.com) publish only group-level reports. If the user requests a subsidiary (华泰财险), note that the downloaded file is the group report. The subsidiary may not have a separate disclosure.

### Unreachable Sites
Small/mid Chinese insurers frequently have sites that are down, blocked, or simply unresponsive. Common failure modes:
- `ERR_CONNECTION_REFUSED` — site not running
- `ERR_BLOCKED_BY_CLIENT` — might need different network
- `CDP command timed out` — server accepts TCP but never responds
- curl returns `000` — no HTTP response at all

Record these as "未找到" with the specific error reason.

### Detail-Page PDF Wrapping
Some sites (e.g., 永安保险) don't link to PDFs directly from the list page. Instead, list items link to detail pages (`/news/show?cid=29&id=9248`), where the actual PDF is embedded in an `<article>` block. After clicking into a detail page, use `browser_console` to extract the PDF href — the DOM `<a>` tags will have it even if the snapshot doesn't show it clearly.

### Fake HTML extensions
Some sites serve PDFs from URLs ending in `.html` (e.g., `/down/news/1428.html` is actually a PDF). Always verify with `file`, never trust the URL extension.

### Chinese Numeral Year Labels
Some sites label reports with Chinese numerals rather than Arabic digits (e.g., "二〇二五年" instead of "2025"). When searching for the target year, check both forms in JS filter expressions:

### SPA API Mining (重大突破，2026-08 泰康在线案例)
Some SPAs render the annual-report list entirely from an API — no `<a>` tags at all, only Vue/React click handlers. `browser_snapshot` shows the titles but no links, and clicking opens a download (or about:blank). **Don't give up — mine the API**:

1. Fetch the app JS: `curl -sL "<site>/js/app.<hash>.js" -o /tmp/app.js` (find hash from `src="js/app.*.js"` in HTML).
2. Grep for API definitions: `grep -oE 'getPublicInfo[^,]{0,100}' /tmp/app.js` → finds `getPublicInfo:{url:\`${CommonPath}/tk-cms-api/publicInfo/getPublicInfo\`}`.
3. Resolve `CommonPath` (usually `location.origin`): `grep -oE 'CommonPath[^,;]{0,120}' /tmp/app.js`.
4. Call the API. GET often returns 405 — use POST with JSON body:
   ```bash
   curl -sL -X POST -H "Content-Type: application/json" \
     "https://<site>/tk-cms-api/publicInfo/getPublicInfo" \
     -d '{"columnCode":"tk01_ndxx","pageNum":1,"pageSize":300}'
   ```
   Returns `{"code":"0000","data":{"list":[{"disclosureDate":...,"attachmentName":...,"qingCloudUrl":"<pdf_url>"}]}}`.
5. The list item DOM may carry `columnCode` in the component code (e.g. `tk01_ndxx` from `ndxx-DgRGIHW1.js` chunk). Fetch lazy chunks with their hashed filenames found via `grep 'assets/ndxx-' /tmp/app.js`.

**Lazy chunk naming trap**: webpack chunk IDs (`n.e(305)`) are NOT file names. Don't fetch `/js/chunk-305.js` (404). Find the real hashed file (`assets/ndxx-DgRGIHW1.js`) by grepping the app bundle for the route component name.

### Click-then-Capture URL (永诚财险模式)
Some SPAs (永诚财险 alltrust.com.cn) navigate to the PDF URL on click instead of downloading. Click the list item via JS, then read the new `window.location.href`:
```js
(() => { const el = Array.from(document.querySelectorAll('*'))
  .find(el => el.textContent.includes('2025年度信息披露报告') && el.children.length === 0);
  el.click(); return JSON.stringify({url: window.location.href}); })()
```
The URL is the PDF direct link (possibly URL-encoded Chinese filename). Capture it, then curl-download.

## Domain Traps (2026-08 实测, 易误导)

These domains look like insurer sites but are NOT the target company. Always verify the site title/company name before spending time:

| 你以为的 | 实际域名 | 实际是什么 |
|---------|---------|-----------|
| 渤海财险 | bpic.com | 美国眼科医疗器械公司 (Barron Precision Instruments) |
| 锦泰财险 | jtai.com | 美国软件公司 (Justransform) |
| 阳光财险 | funde-ins.com | 富德产险 (funde=富德拼音) |
| 中意财险 | generalichina.com | 中意人寿（寿险公司） |
| 安联财险 | allianz.com.cn | 安联人寿（寿险公司） |
| 中华联合 | cic.com.cn | 域名不存在；正确是 **property.cic.cn** |
| 大地财险 | ccic-net.com.cn | ✅ 正确 |

**验证方法**：browser_navigate 后看 `<title>` 或 snapshot 首行是否含"财产保险"/公司名。若是寿险/外企/无关站点，立即标记"域名错误"换域名，不要继续点。

**公司特殊情况**：
- 天安财险：2020年被接管（明天系），官网披露停在2019年，无2025报告
- 安达保险 (chubb.com.cn)：清算中，只有清算公告，无披露报告
- 阳光财险：官网是 `ygbx.com`/`4000-000-000.com`（阳光车险热线域名），披露在 SPA 内
- 泰山保险：`taishan-ins.com` 超时，原域名曾被劫持（用户所在公司，报告可从内部获取）

## Common URL Patterns

| Pattern | Example |
|---------|---------|
| `/upload/cms/shop/<YYYYMM>/<hash>.pdf` | 华安保险 (CMS direct PDF) |
| `/uploadfile/<YYYY>/<MMDD>/<hash>.pdf` | 永安保险 (detail-page wrapped) |
| `/news/show?cid=29&id=<id>` | 永安保险 (detail page, not PDF) |
| `/about-us/annual-information` | 永诚财险 |
| `/webDoc/information/infolist.html?id=ndxx` | 浙商财险 |
| `/annualinformation.html` | 华泰集团 |
| `/profile/upload/attachments/<uuid>.pdf` | 浙商财险 (direct PDF) |
