---
name: wechat-document-delivery
description: Send documents and reports to the user on WeChat. Covers file format quirks, rate limiting, and when to use text vs file attachments.
---

# WeChat Document Delivery

## Trigger
User asks to "send", "发", "发我", or "发到微信" any document, report, or file.

## CRITICAL: default is review-first, not auto-send

**The user's default workflow for 公众号文章/报告 is: save .md + generate .docx, WAIT for manual review. Do NOT auto-send to WeChat unless the user explicitly says "发微信/发出去".**

- "转成docx保存待人工审核，先不发微信" is the normal instruction — honor it literally.
- If the user says "先不发微信" (or just asks for docx conversion), save both versions, report paths, stop. Do not route through cron/deliver.
- Only when the user says 发/发微信/发给领导 do you invoke the delivery flow below.
- When revising after review: update the .md (source of truth), then re-generate .docx.

## CRITICAL: MEDIA format support

| Format | Works as MEDIA attachment? |
|--------|---------------------------|
| `.txt` | ✅ Yes — arrives as downloadable file |
| `.md` | ❌ No — user sees file path, NOT a file |
| Images (png/jpg) | ✅ Yes |
| `.docx` | ✅ Yes — arrives as downloadable Word document |

**Rule: Never use `MEDIA:` with `.md` files on WeChat. Always convert to `.txt` or `.docx` first.**

```
# Correct: .txt
cp report.md /tmp/report.txt
send_message("MEDIA:/tmp/report.txt", target="weixin")

# Correct: .docx (convert with script)
python /tmp/md2docx.py report.md report.docx
send_message("MEDIA:/path/to/report.docx", target="weixin")

# Wrong — user will see the path, not a file
send_message("MEDIA:E:/HERMES DOC/report.md", target="weixin")
```

### Converting .md to .docx

Use the bundled script `scripts/md2docx.py` in this skill:

```bash
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe \
  $(hermes skill path wechat-document-delivery)/scripts/md2docx.py \
  input.md output.docx
```

Or directly:
```bash
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe \
  ~/.hermes/skills/productivity/wechat-document-delivery/scripts/md2docx.py \
  input.md output.docx
```

Parses markdown (headings, bold, tables, horizontal rules) → styled .docx with 微软雅黑. Requires `python-docx` in `~/.hermes-docx-venv/`.

### PermissionError when converting to Windows mount

If the target .docx is **open in Word/WPS** (user reviewing it), saving over it fails with:
`PermissionError: [Errno 13] Permission denied: '...docx'` — and `rm` also fails the same way.

**Fix**: don't retry the same path. Generate with a versioned filename (`_v2.docx`, `_v3.docx`) and tell the user the old file is locked by their open viewer. When a user asks to revise after review and the file was left open, expect this — go straight to the versioned filename.

## Rate limiting

WeChat iLink has aggressive rate limiting (`ret=-2`). Two rules:

1. **Space sends by ≥60 seconds** when sending multiple files or long messages.
2. **If rate-limited, wait 60s** before retrying. Shorter waits will fail.

```
# Safe pattern for 2+ files
send file 1 → wait 60s → send file 2
```

If a send fails with rate limit, use `sleep 60` then retry once. If the second retry also fails, paste the content as inline text in a new message.

## CLI-mode delivery: pushing content to WeChat via cron

**When the user is in CLI/TUI mode** and asks to "发到微信" — the normal response channel is the terminal, NOT the gateway. MEDIA tags won't route to WeChat from CLI.

Use a **one-shot cron job with `deliver='all'`** to push content through the gateway:

1. Get a timestamp 1 minute from now:
   `date -d '+1 minute' '+%Y-%m-%dT%H:%M:%S'`

2. Create a one-shot cron job — prompt is the exact content to deliver, schedule is the timestamp, deliver is `'all'`

Pitfalls:
- `schedule='now'` is NOT valid. Always use a timestamp 1+ minute in the future.
- The cron agent may try to add commentary. Include "将以下内容原样输出给用户，不做任何修改或补充" at the start of the prompt.
- One-shot cron jobs auto-expire after firing. No cleanup needed.

## When to use text vs file

| Content length | Method |
|---------------|--------|
| Short (<2000 chars) | Inline text is fine |
| Medium (2000-5000 chars) | Either — text usually works, slightly risky |
| Long reports (>5000 chars) | **Always use .txt file** — long inline text also triggers rate limits |

## Workflow for report delivery

1. Generate report → save to `E:\HERMES DOC\` (user's default path)
2. If sending to WeChat: `cp` to `/tmp/filename.txt`
3. Send with `MEDIA:/tmp/filename.txt`
4. Include a short text summary alongside so the file has context
5. For 2+ reports, space sends by ≥60s