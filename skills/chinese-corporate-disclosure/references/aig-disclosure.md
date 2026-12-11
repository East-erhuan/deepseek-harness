# AIG China (美亚财险) Disclosure Retrieval

**Domain**: www.aig.com.cn
**CMS**: Adobe Experience Manager (AEM)
**Site type**: Type A — curl works directly on source HTML

## Proven URL Pattern

The annual disclosure page:
```
https://www.aig.com.cn/individuals/information-disclosures/annual-info
```

PDFs are served from the DAM (Digital Asset Manager):
```
/content/dam/aig/apac/china/documents/information-disclosures/<year>-info-disclosure.pdf
```

Full URL for 2025:
```
https://www.aig.com.cn/content/dam/aig/apac/china/documents/information-disclosures/2025-info-disclosure.pdf
```

## Discovery Commands

These work from terminal without browser overhead:

```bash
# Find all PDF links on the disclosure page
curl -sL --max-time 30 \
  -A 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' \
  'https://www.aig.com.cn/individuals/information-disclosures/annual-info' \
  | grep -oP 'href=["\047][^"\047]*\.pdf[^"\047]*["\047]'

# Download the 2025 report
curl -sL --max-time 60 \
  -A 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' \
  'https://www.aig.com.cn/content/dam/aig/apac/china/documents/information-disclosures/2025-info-disclosure.pdf' \
  -o '美亚财险_2025年度信息披露报告.pdf'
```

## Key Insight

The browser snapshot showed only navigation items (基本信息, 年度信息, 重大事项, 专项信息) but NO document list content. The AEM SPA rendered the tabs but the content component wasn't captured by the accessibility tree. Meanwhile `curl` pulled the full HTML source, which contained all PDF hrefs in clear text. **curl-first beats browser-first for AEM sites.**

## File Details

- 2025 report: 758,797 bytes (~741 KB)
- Format: PDF 1.6, zip deflate encoded
