# WeChat Gateway Error Patterns

Real error transcripts from gateway.log for pattern matching.

## Silent Connection Death (Today's case)

```
2026-07-01 08:48:20  INFO  [Weixin] Connected account=b6188678
2026-07-01 08:48:45  INFO  response ready: ... response=141 chars
2026-07-01 08:48:58  INFO  Gateway stopped (SIGTERM)
2026-07-01 08:52:23  INFO  [Weixin] Connected account=b6188678  ← restarted OK
2026-07-01 10:47:18  ERROR [Weixin] poll error (1/3): [Errno 104] Connection reset by peer
2026-07-01 11:11:45  ERROR [Weixin] poll error (1/3): Server disconnected
                                                              ← NO more inbound messages
2026-07-01 17:33:23  INFO  Gateway stopped (SIGTERM)         ← dead for 6+ hours
```

The gateway process stayed "active" the entire time, but WeChat messages stopped arriving after the poll errors.

## Rate Limiting

```
2026-06-24 14:22:15  ERROR [Weixin] send failed to=o9cq801d: iLink sendmessage rate limited; cooldown active for 30.0s
2026-06-24 14:22:15  INFO  ✓ weixin disconnected (0.01s)     ← rate limit triggers full disconnect
2026-06-26 17:06:52  ERROR [Weixin] send failed: rate limited  (×2 in same second)
2026-06-26 20:42:49  ERROR [Weixin] send failed: rate limited
```

Rate limiting on WeChat iLink is a protocol-level restriction. Long messages (~3000 chars) trigger it. Multiple rapid sends compound the cooldown. The gateway may disconnect entirely after hitting the limit.
