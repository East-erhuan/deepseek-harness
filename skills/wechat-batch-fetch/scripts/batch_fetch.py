#!/usr/bin/env python3
"""
批量扒微信公众号文章（混合方案）
wx-mp-rss-core: 登录 + 获取文章列表
curl + Android UA: 下载正文
"""
import os, re, subprocess, time
from pathlib import Path
from datetime import datetime
from wx_rss import WeChatMP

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


def fetch_content(url):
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
    def hr(m): return chr(int(m.group(1), 16))
    decoded = re.sub(r'\\x([0-9a-fA-F]{2})', hr, raw)
    text = re.sub(r'<[^>]+>', '', decoded)
    text = re.sub(r'\n{3,}', '\n\n', text)
    text = text.replace('&nbsp;',' ').replace('&amp;','&').replace('&lt;','<').replace('&gt;','>').replace('&quot;','"')
    return text.strip()


def sanitize(name):
    return "".join(c for c in name if c.isalnum() or c in "._- ")[:60]


def main():
    print("=" * 50)
    print("  批量扒微信公众号文章")
    print("=" * 50)
    with WeChatMP(token_file=TOKEN_FILE) as mp:
        if not mp._is_logged_in:
            print("\n📱 请扫二维码登录（或打开 static/wx_qrcode.png）...")
            mp.login()
            print("✅ 登录成功")
        else:
            print("✅ 已登录")
        total = 0
        for mp_name in TARGETS:
            print(f"\n{'─' * 40}\n🔍 {mp_name}")
            results = mp.search_feed(mp_name, limit=3)
            if not results:
                print("  ❌ 未找到"); continue
            feed = results[0]
            fakeid, nickname = feed['fakeid'], feed['nickname']
            print(f"  找到: {nickname}")
            articles = mp.fetch_articles(fakeid=fakeid, count=ARTICLES_PER, with_content=False)
            if not articles:
                print("  ⚠️ 无文章"); continue
            print(f"  列表: {len(articles)} 篇")
            saved = 0
            for a in articles:
                title = a.get('title', 'untitled')
                url = a.get('url', '')
                pub_ts = a.get('publish_time', 0)
                if not url: continue
                date_str = datetime.fromtimestamp(pub_ts).strftime('%Y%m%d')
                fname = f"{date_str}_{sanitize(title)}.txt"
                fpath = VAULT_RAW / nickname / fname
                if fpath.exists():
                    saved += 1; continue
                content = fetch_content(url)
                if not content or len(content) < 100:
                    print(f"  ⚠️ 跳过: {title[:30]}...")
                    time.sleep(1); continue
                fpath.parent.mkdir(parents=True, exist_ok=True)
                with open(fpath, 'w', encoding='utf-8') as f:
                    f.write(f"---\nsource: {nickname}\ntitle: {title}\ndate: {date_str}\nurl: {url}\n---\n\n# {title}\n\n{content}")
                saved += 1
                print(f"  ✅ {title[:40]}... ({len(content)}字)")
                time.sleep(SLEEP_BETWEEN)
            total += saved
            print(f"  📂 保存 {saved}/{len(articles)} 篇")
    print(f"\n{'=' * 50}\n🎉 完成！共 {total} 篇\n📂 {VAULT_RAW}\n{'=' * 50}")


if __name__ == '__main__':
    main()
