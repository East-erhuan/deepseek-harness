# Allianz China (安联) Disclosure Retrieval — SPA Pitfall

**Domain**: www.allianz.com.cn
**Entity**: 安联人寿保险有限公司 (Life Insurance, NOT Property & Casualty)
**Site type**: Type B — Vue.js SPA, curl returns identical ~9KB shell for all paths

## The Problem

1. Every URL returns HTTP 200 with the same ~9KB SPA shell. Content is loaded from backend APIs.
2. The browser snapshot showed "公开信息披露" and "年度信息" in the DOM (via innerText) but these elements were inside a mega-menu that wasn't expanded.
3. Clicking "年度信息" navigated to `/about` instead of a disclosure page — the menu items trigger Vue Router navigation.
4. Attempts to access common paths (`/informationDisclosure`, `/xxpl`, etc.) all returned the SPA shell or redirected to `/found404`.

## Attempted Approaches

| Approach | Result |
|----------|--------|
| curl + grep for PDFs | No PDF links in the shell HTML |
| curl common paths (/xxpl, /informationDisclosure, etc.) | All return SPA shell (200) or 404 redirect |
| Browser + accessibility snapshot | Menu items not expanded in accessibility tree |
| Browser + JS query for disclosure elements | Found "年度信息" `<a>` element in hidden mega-menu |
| Click "年度信息" | Navigated to About page, not disclosure |
| robots.txt | Returns 404 |
| Vue router extraction | Only 7 routes visible (home, found404, failure, etc.), rest loaded dynamically |

## Current Status

**UNRESOLVED.** The disclosure section likely requires:
1. Discovering the backend API endpoint that serves the menu/navigation data
2. Finding the API endpoint that serves the disclosure document list
3. Or using a different domain (Allianz P&C may have been restructured/merged)

## Key Learning

For Vue/React SPAs with dynamic route loading, neither curl nor basic browser interaction is sufficient. Need to monitor network requests or find the API that feeds the frontend.
