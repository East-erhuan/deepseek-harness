---
name: chinese-corporate-disclosure
description: Systematically retrieve public regulatory disclosure documents (年度信息披露报告, etc.) from Chinese corporate websites — insurance, banking, and other regulated financial institutions. Covers navigation patterns, curl-first-vs-browser tradeoffs, AEM/SPA pitfalls, and PDF verification.
category: research
---

# Chinese Corporate Disclosure Document Retrieval

Retrieve publicly disclosed regulatory reports from Chinese corporate websites, especially from insurance companies, banks, and other financial institutions. These sites publish annual disclosure reports (年度信息披露报告) under "公开信息披露" (Public Information Disclosure) sections, as required by CBIRC/NFRA regulations.

## Trigger Conditions

Use this skill when:
- Downloading annual/quarterly disclosure reports from Chinese insurer/bank websites
- Systematically scraping regulatory filings from multiple Chinese corporate sites
- User provides a list of corporate domains and asks for specific disclosure documents

## Workflow: curl-First, Browser-Fallback

### Step 1: Try curl on the disclosure page URL

For many CMS platforms (especially AEM/Adobe Experience Manager), PDF links are embedded in the HTML source but may not render in the DOM due to JavaScript. Curl bypasses this:

```bash
curl -sL --max-time 30 \
  -A 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' \
  'https://<domain>/<disclosure-path>' \
  | grep -oP 'href=["\047][^"\047]*\.pdf[^"\047]*["\047]'
```

### Step 2: If curl returns nothing usable, use browser

Navigate to the homepage, find the disclosure menu, and interact normally:
- Menu labels: "公开信息披露" / "信息披露" / "Public Disclosure" / "Information Disclosure"
- Sub-sections: "年度信息" / "年度信息披露报告" / "Annual Reports"

### Step 3: Download and verify

```bash
curl -sL --max-time 60 \
  -A 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' \
  '<pdf_url>' \
  -o '<save_path>'

file '<save_path>'         # Must show "PDF document"
ls -la '<save_path>'       # Record file size
```

## Common Site Architectures

### Type A: AEM / Traditional CMS (easy via curl)
- **Example**: AIG China (aig.com.cn)
- **Characteristics**: HTML source contains full link tree including PDF paths
- **Pattern**: PDF paths like `/content/dam/<org>/.../<year>-info-disclosure.pdf`
- **Approach**: curl the page, grep for `.pdf` in hrefs

### Type B: Vue/React SPA (hard, needs browser)
- **Example**: Allianz China (allianz.com.cn)
- **Characteristics**: All routes return the same ~9KB SPA shell; content loaded via API
- **Approach**: Browser navigation with menu interaction; may need to discover API endpoints
- **Pitfall**: `curl` on any path returns HTTP 200 with identical shell

### Type C: Traditional server-rendered (browser preferred)
- **Example**: Liberty Mutual China (libertymutual.com.cn)
- **Characteristics**: Server-rendered HTML with clear navigation structure
- **Approach**: Browser navigation works well; curl may also work

## Navigation Patterns

Chinese insurance company websites typically organize disclosure under:
1. **公开信息披露** (Public Information Disclosure) — top-level section
2. **年度信息** (Annual Information) — sub-section for annual reports
3. File names: `<year>-info-disclosure.pdf` or `<year>年度信息披露报告.pdf`

For foreign insurers (外资保险公司), the English equivalents may also appear:
- "Public Disclosure" / "Information Disclosure"
- "Annual Report" / "Annual Information"

## Naming Convention for Downloads

```
<公司简称>_2025年度信息披露报告.pdf
```

Examples: `美亚财险_2025年度信息披露报告.pdf`, `太保产险_2025年度信息披露报告.pdf`

## Pitfalls

1. **Life vs Property confusion**: Domains may redirect to a different entity type than expected. E.g., allianz.com.cn serves 安联人寿 (life), not 安联财险 (property). Verify the site title.
2. **SPA 404 trap**: SPA sites return HTTP 200 for all paths (including non-existent ones), then client-redirect to a 404 component. Don't trust HTTP status codes alone.
3. **Cookie walls**: Dismiss cookie consent banners before interacting with navigation. Some banners block DOM rendering.
4. **Mega-menu hover**: Some sites only reveal sub-navigation on hover. Use `browser_console` to query the DOM for hidden elements (e.g., `document.querySelectorAll('a')`) rather than relying on snapshot alone.
5. **Vision tool unavailability**: Not all models support `browser_vision`. When it fails, fall back to `browser_console` JavaScript evaluation.

## Verification

After every download:
```bash
file <path>              # Confirm "PDF document"
ls -la <path>            # Record file size in bytes
```

A valid PDF will show something like:
```
<name>.pdf: PDF document, version 1.6 (zip deflate encoded)
```
