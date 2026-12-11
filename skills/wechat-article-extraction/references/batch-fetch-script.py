"""
批量扒微信公众号文章 v2（混合方案 · 已验证 2026-07-06）
========================================================
wx-mp-rss-core: 登录 + 获取文章列表（MP 后台 API）
curl + Android UA: 下载文章正文（绕过 Playwright 超时）

⚠️ 必须用 terminal(background=true) 启动，不能直接在 Hermes 进程中跑
   （Playwright sync API 与 asyncio 冲突）

已验证产出：中信建投证券研究 10篇 + 中信证券研究 10篇
"""

import os, re, subprocess, time
from pathlib import Path
from datetime import datetime
from wx_rss import WeChatMP

# ── 配置 ──
VAULT_RAW = Path("E:/iCloudDrive/iCloudDrive/iCloud~md~obsidian/Alex Work Vault/raw/wx_articles")
VAULT_RAW.mkdir(parents=True, exist_ok=True)

TARGETS = [
    "中信建投证券研究",
    "中信证券研究",
]

ARTICLES_PER = 10
SLEEP_BETWEEN = 3
TOKEN_FILE = str(Path.home() / ".wx_mp_token.json")

UA = "Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Mobile Safari/537.36"


def fetch_article_content(url):
    """curl + Android UA 下载正文（绕过 Playwright WSL 超时问题）"""
    cmd = ["curl", "-s", "-L", "--connect-timeout", "10", "--max-time", "20",
           "-H", f"User-Agent: {UA}", url]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=25)
        html = result.stdout
    except:
        return ""

    if not html or len(html) < 500:
        return ""

    m = re.search(r"content_noencode:\s*'([^']*)'", html)
    if not m:
        m = re.search(r'content_noencode:\s*"([^"]*)"', html)
    if not m:
        return ""

    raw = m.group(1)
    decoded = re.sub(r'\\x([0-9a-fA-F]{2})', lambda m: chr(int(m.group(1), 16)), raw)
    text = re.sub(r'<[^>]+>', '', decoded)
    text = re.sub(r'\n{3,}', '\n\n', text)
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
    return text.strip()


def sanitize(name):
    return "".join(c for c in name if c.isalnum() or c in "._- ")[:60]


def main():
    with WeChatMP(token_file=TOKEN_FILE) as mp:
        if not mp._is_logged_in:
            mp.login()  # 终端显示二维码，微信扫码
        for mp_name in TARGETS:
            results = mp.search_feed(mp_name, limit=3)
            if not results: continue
            feed = results[0]
            fakeid = feed['fakeid']
            nickname = feed['nickname']
            # 1. 获取文章列表（不含正文，快）
            articles = mp.fetch_articles(fakeid=fakeid, count=ARTICLES_PER, with_content=False)
            if not articles: continue
            # 2. curl 逐篇下载正文
            for a in articles:
                title = a.get('title', 'untitled')
                url = a.get('url', '')
                pub_ts = a.get('publish_time', 0)
                date_str = datetime.fromtimestamp(pub_ts).strftime('%Y%m%d')
                fname = f"{date_str}_{sanitize(title)}.txt"
                fpath = VAULT_RAW / nickname / fname
                if fpath.exists(): continue
                content = fetch_article_content(url)
                if not content or len(content) < 100: continue
                fpath.parent.mkdir(parents=True, exist_ok=True)
                with open(fpath, 'w', encoding='utf-8') as f:
                    f.write(f"---\nsource: {nickname}\ntitle: {title}\ndate: {date_str}\nurl: {url}\n---\n\n# {title}\n\n{content}")
                time.sleep(SLEEP_BETWEEN)


if __name__ == '__main__':
    main()
