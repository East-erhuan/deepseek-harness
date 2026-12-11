---
name: gateway-troubleshooting
description: "Diagnose and fix Hermes Gateway issues, especially WeChat (weixin) platform problems."
version: 1.0.0
---

# Gateway Troubleshooting

Diagnose and recover from Hermes Gateway failures, with focus on WeChat (weixin) platform — connection drops, silent failures, rate limiting, and service health.

## Trigger Conditions

- User reports gateway not responding ("不回复", "没反应", "收不到消息")
- Gateway logged errors about connection, rate limiting, or disconnection
- After WSL restart, Windows sleep/resume, or VPN state change
- Gateway service definition shows "outdated" warning

## Diagnostic Workflow

### Step 1: Check Gateway Status

```bash
hermes gateway status
```

Look for:
- Service state: `active (running)` — if not, it's crashed
- "outdated" warning — service definition needs refresh
- Uptime — if very short, it may be crash-looping

### Step 2: Check Logs for WeChat Errors

```bash
tail -200 ~/.hermes/logs/gateway.log | grep -a -E 'weixin|ERROR|poll error|disconnect|rate limited|inbound'
```

Key failure patterns:

| Log pattern | Meaning | Fix |
|-------------|---------|-----|
| `poll error: Connection reset by peer` | WeChat iLink server dropped the TCP connection | Restart gateway |
| `poll error: Server disconnected` | WeChat server actively terminated the poll session | Restart gateway |
| `send failed: rate limited` | Long message triggered WeChat rate limiting | Split messages, wait 30s+ |
| No `inbound` messages for hours | Connection died silently; adapter didn't auto-recover | Restart gateway |
| `Session expired; pausing for 10 minutes` (repeats every 10 min) | iLink session token expired — could be context token OR bot credential | **Check recency**: if connected fine recently, try restart first. If it's been hours/days of repeated expired errors (or error started after QR code expired), skip restart and re-auth (Step 3b) |
| Repeated SIGTERM / restart loop | Systemd is killing and restarting the gateway | Check `journalctl --user -u hermes-gateway` |

### Step 3: Check Token Expiry Before Restarting

**Critical distinction**: There are TWO token types involved:
- **WEIXIN_TOKEN** (in `~/.hermes/.env`) — the iLink Bot API credential (format: `account_id@im.bot:hexstring`). This is the bot's identity on the iLink platform.
- **Context tokens** (in `~/.hermes/weixin/accounts/<account_id>.context-tokens.json`) — per-user session tokens for reply continuity.

When "Session expired" appears:
- If the gateway was working fine until recently (hours/days), a simple restart (Step 3a) may fix it.
- If "Session expired" has been repeating for hours without recovery, **the WEIXIN_TOKEN itself has expired on the iLink platform side**. Clearing context tokens won't help. Skip to Step 3b (re-auth).

### Step 3a: Restart Gateway (fixes transient issues)

```bash
hermes gateway restart
```

This also auto-updates the systemd service definition if it's outdated.

Wait 5 seconds, then verify:

```bash
tail -10 ~/.hermes/logs/gateway.log | grep -a 'weixin connected'
```

Should see: `✓ weixin connected` and `Gateway running with 1 platform(s)`

### Step 3b: Re-authenticate WeChat (for expired WEIXIN_TOKEN)

When restart doesn't fix "Session expired" — the iLink bot credential has expired. The user must re-scan the QR code.

**This is interactive and requires the user at the terminal:**

```bash
hermes gateway stop
hermes gateway setup
```

Then:
1. Select **Weixin / WeChat** (option showing "configured")
2. Choose **Reconfigure** when prompted
3. A QR code will display in the terminal
4. Scan it with the WeChat mobile app and confirm login on phone
5. New credentials auto-save to `.env` and `~/.hermes/weixin/accounts/`
6. Gateway auto-starts with the new session

**Old context tokens** (in `~/.hermes/weixin/accounts/<id>.context-tokens.json`) are per-user and will be regenerated automatically after re-auth. Back them up before clearing if desired, but the re-auth flow handles this.

After re-auth, verify with Step 4.

### Step 4: Verify Recovery

Send a test message from WeChat. Confirm response arrives within ~30 seconds.

## Common Failure Modes

### Silent Connection Death

**Symptom**: Gateway status shows "active", but no WeChat messages are being received or responded to.

**Root cause**: WeChat iLink poll connection drops (`Connection reset by peer` or `Server disconnected`) and the platform adapter's retry loop doesn't fully recover. The gateway process stays alive, but the WeChat poll socket is dead.

**Fix**: `hermes gateway restart`

### Rate Limiting

**Symptom**: `iLink sendmessage rate limited; cooldown active for 30.0s`

**Root cause**: WeChat iLink protocol-level limit on message size/frequency. Messages ~3000+ chars tend to trigger this. Multiple rapid sends compound the cooldown.

**Workaround**: Split long content into 500-char chunks with 10s pauses between sends. For very long content, use file delivery instead.

### Token / Session Expiry

**Symptom**: `[Weixin] Session expired; pausing for 10 minutes` — repeats every 10 minutes indefinitely. Gateway shows "✓ weixin connected" at startup, then immediately expires.

**Root cause**: The iLink bot credential (`WEIXIN_TOKEN` in `.env`) has expired on the iLink platform side. This is NOT the same as the context tokens in `~/.hermes/weixin/accounts/`. The QR code that was originally scanned to link the bot has a finite lifetime.

**Fix**: Run `hermes gateway setup` → select Weixin → Reconfigure → scan new QR code. See Step 3b above.

**Pitfall**: Do NOT waste time clearing context tokens or restarting repeatedly. If "Session expired" has been looping for hours, the TOKEN is dead. Re-auth is the only fix.

### Service Definition Outdated

**Symptom**: `⚠ Installed gateway service definition is outdated`

**Fix**: `hermes gateway restart` — it auto-refreshes the systemd unit file.

## Model Switch → Cron Jobs Fail Closed (#44585)

**Symptom**: After changing the global default model (`hermes config set model.default X`), the `hermes config set` output warns that N enabled unpinned cron jobs have stale model_snapshots. Their next runs fail with:
```
RuntimeError: Skipped to prevent unintended spend: global inference config drifted since this job was created (model 'old' -> 'new'), and this job is unpinned.
```
(The error appears in `journalctl --user -u hermes-gateway` / gateway.log because the cron scheduler runs inside the gateway process.)

**Root cause**: Deliberate fail-closed protection — jobs silently switching model after a global config change could cause unintended spend. Unpinned jobs are blocked until explicitly pinned.

**Fix — pin every affected job**:
```bash
# CRITICAL: the in-session `cronjob` tool's update action does NOT accept
# model/provider args ("No updates provided."). Use the CLI instead:
for job in <job_id1> <job_id2> ...; do
  hermes cron edit $job --model deepseek-v4-flash --provider deepseek
done
```
- Get job IDs from `hermes cron list` — the warning message names the count; the failed jobs show the exact error in their Last run.
- Pin ALL agent-based jobs (LLM-driven); skip no-agent script jobs (`Mode: no-agent`) — they make no inference calls.
- Also update `delegation.model` in the same pass: `hermes config set delegation.model <model>` (child agents keep the old model otherwise).
- Cron jobs run inside the gateway process, so after `hermes config set` changes + `hermes cron edit` pins, restart the gateway once for config to load fully: `hermes gateway restart`.
- The old error rows in `hermes cron list` are historical — jobs run cleanly on their next scheduled tick.

## Configuration Notes

- Gateway uses WeChat iLink API (`https://ilinkai.weixin.qq.com`)
- The `messaging` toolset enables `send_message` tool — keep enabled if using cron jobs or cross-platform messaging from within sessions
- WSL2 requires `systemd=true` in `/etc/wsl.conf` for systemd services to survive terminal close
- Systemd linger must be enabled: `sudo loginctl enable-linger $USER`

## Reference Files

- `references/wechat-error-patterns.md` — Real error transcripts from gateway.log with annotated failure timelines

## Pitfalls

- **DON'T remove `messaging` toolset for gateway users** — it powers `send_message` which cron jobs and cross-session messaging depend on
- The gateway can show "active/running" while WeChat is effectively dead — always verify with a test message
- Gateway restart via `systemctl --user restart hermes-gateway` works but skips the service definition update; prefer `hermes gateway restart`
