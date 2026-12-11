# dsh-voicestudio

A configuration-only DSH bundle that mounts the [VoiceStudio](https://github.com/debpalash/VoiceStudio)
MCP server into DeepSeek Harness. It adds no code of its own: `cordis.patch.yml`
inserts the built-in `@deepseek-ai/dsh-mcp-client`, pointed at the HTTP MCP
endpoint the VoiceStudio desktop app serves on this machine.

Once VoiceStudio is running, the agent sees `mcp__voicestudio__*` tools for
speech synthesis, voice cloning and design, transcription, and dubbing jobs.

## Requirements

- VoiceStudio installed and **running** on this machine. Its backend listens on
  `http://127.0.0.1:3900`, and the MCP endpoint is `/mcp/` on that port.
- Nothing else. The bundle never starts VoiceStudio; it only connects.

`failOnStartupError` is false and the reconnect supervisor retries with backoff,
so the bundle installs and the harness boots even when VoiceStudio is closed.
Opening the app later brings the tools in without restarting DSH.

## Endpoint and transport

| Setting | Value |
| --- | --- |
| Transport | `streamable-http` |
| URL | `http://127.0.0.1:3900/mcp/` — the trailing slash matters |
| Header | `X-OmniVoice-Client-Id: dsh` (binds this agent's voice on newer builds) |
| Tool timeout | 600000 ms (cold model loads and queue waits exceed the 60 s default) |

To point at a different port, edit `url` in `cordis.patch.yml` and reinstall.
VoiceStudio's own `OMNIVOICE_PORT` changes the port its backend listens on.

## Output mode

By default the server returns audio as MCP **resources** (base64 payloads that
land in the model's context). For long renders, set these in the environment
VoiceStudio starts with, then restart the app:

```
OMNIVOICE_MCP_OUTPUT_MODE=files
OMNIVOICE_MCP_BASE_PATH=D:\voice-out
```

With `files`, tool results carry paths instead of audio bytes. Every path
argument the agent sends must resolve inside `OMNIVOICE_MCP_BASE_PATH`; paths
outside it are rejected by the server.

## Limitations

- Local only. Requests go to `127.0.0.1:3900`, never to a cloud service.
- The first speech generation downloads the default OmniVoice model, about
  2.3 GB.
- Default OmniVoice weights are non-commercial (CC-BY-NC); Pro/Cloud tiers are
  optional and paid.
- Voice cloning must have the speaker's permission. The bundled skill at
  `skills/voicestudio/SKILL.md` states this rule for the agent.
- Turning the bundle off removes the tools and nothing else; VoiceStudio keeps
  working on its own.

## Files

| Path | Purpose |
| --- | --- |
| `cordis.patch.yml` | The MCP client row this bundle inserts |
| `locale/{en,zh}.json` | Plugin Manager title, description, detail document |
| `icon.svg` | Plugin icon (36×36) |
| `docs/DETAIL.md`, `docs/DETAIL.zh.md` | Detail-page documents, one image each |
| `docs/preview.svg` | Shared, text-free feature image |
| `skills/voicestudio/SKILL.md` | Source copy of the agent skill; install it to `~/.dsh/skills/voicestudio/` |

## Upstream

VoiceStudio is © its authors, licensed AGPL-3.0. This bundle only references its
local HTTP endpoint and ships no upstream code.
