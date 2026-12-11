# 2025 Session: Chinese Property Insurers — Disclosure Report Downloads

Attempted 2026-08-04. Target directory: `E:/HERMES DOC/02_保险工作/同业信息披露/2025年度/`

## Batch 1 (12 insurers)

| Company | Domain | Status | PDF URL / Reason |
|---------|--------|--------|------------------|
| 英大泰和 | ydth.com.cn | ❌ ERR_CONNECTION_REFUSED | curl returned 000, browser also blocked |
| 紫金财险 | zking.com.cn | ❌ CDP timeout | curl returned 000 |
| 浙商财险 | zsins.com | ✅ 140 pages | `https://www.zsins.com/profile/upload/attachments/8a9d81c0-9cc1f918-019d-dd622fdd-001f.pdf` |
| 华泰财险 | ehuatai.com | ✅ Group report | `https://www.ehuatai.com/down/news/1428.html` (serves PDF despite .html) |
| 永诚财险 | alltrust.com.cn | 🔄 Found page, no PDF extracted | `/about-us/annual-information` — JS-loaded list |

## Batch 2 (10 insurers)

| Company | Domain | Status | PDF URL / Reason |
|---------|--------|--------|------------------|
| 华安保险 | sinosafe.com.cn | ✅ 8.8MB | `https://www.sinosafe.com.cn/upload/cms/shop/202604/28173656k4yf.pdf` |
| 永安保险 | yaic.com.cn | 🔄 PDF found, download blocked | List→detail page: `http://www.yaic.com.cn/uploadfile/2026/0430/20260430031437154.pdf` |
| 天安财险 | tianan-insurance.com | ⏳ Pending | — |
| 中银保险 | bocins.cn | ⏳ Pending | — |
| 英大泰和 | ydth.com.cn | ⏳ Pending | — |
| 紫金财险 | zking.com.cn | ⏳ Pending | — |
| 浙商财险 | zsins.com | ⏳ Pending | — |
| 华泰财险 | ehuatai.com | ⏳ Pending | — |
| 永诚财险 | alltrust.com.cn | ⏳ Pending | — |
| 鼎和财险 | dinghe.com.cn | ⏳ Pending | — |

## Key Discovery Pages Found

| Company | Disclosure URL |
|---------|---------------|
| 华安保险 | `https://www.sinosafe.com.cn/` → nav "公开信息披露" → sidebar "年度信息" |
| 永安保险 | `https://www.yaic.com.cn/` → nav "公开信息披露" → sidebar "年度信息" |
| 浙商财险 | `https://www.zsins.com/webDoc/information/index.html` |
| 永诚财险 | `https://www.alltrust.com.cn/about-us/annual-information` |
| 华泰集团 | `https://www.ehuatai.com/annualinformation.html` |

## New Pattern: Detail-Page PDF Wrapping

永安保险 uses a two-layer pattern: the list page links to detail pages (`/news/show?cid=29&id=9248`), not directly to PDFs. The detail page contains an `<article>` block with the actual PDF `<a>` tag. After clicking into the detail page, use `browser_console` to extract the PDF href. This is different from sites like 华安保险 where list items link directly to PDF files. |

## Technique That Worked

For JS-rendered lists that appear empty in `browser_snapshot`, use `browser_console` with:

```js
Array.from(document.querySelectorAll('a'))
  .filter(a => a.href && a.href.includes('.pdf'))
  .map(a => ({href: a.href, text: a.textContent.trim()}))
```

This worked for 浙商财险 where the snapshot showed empty `<list>` elements but the DOM already had rendered `<a>` tags.
