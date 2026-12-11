---
name: voicestudio
description: 用本机 VoiceStudio（127.0.0.1:3900）做本地语音合成、声音克隆与声音设计、音频转录、视频配音。用户说"把这段文字读出来""用 XX 的声音念""克隆这个声音""设计一个低沉男声""把这段录音转成文字""给这个视频做中文配音""做有声书"，或提到 VoiceStudio / OmniVoice / 本地 TTS 时使用。也可在 MCP 未连接时改用同端口的 REST 接口。
---

# VoiceStudio 本地语音

VoiceStudio 是一个完全本地运行的 ElevenLabs 替代品：合成、克隆、设计、转录、配音都在本机 GPU 上跑，音频不出机器。你负责**驱动它**，不负责安装它。

## 先决条件：它得在跑

先探活，再谈能力：

```
curl -sS http://127.0.0.1:3900/health
```

- 有 JSON 返回 → 后端在线，继续。
- 连接被拒 / 空响应 → 应用没打开。直接告诉用户"VoiceStudio 没在运行，请先打开桌面应用"，**不要**试图自己启动它、下载安装包或装模型。
- 401/403 → 是认证问题，报告给用户，**不要**把它当成"需要关掉认证"的信号。

后端在线时，`GET http://127.0.0.1:3900/v1/audio/voices` 列出可用音色，`GET /openapi.json` 是接口事实来源。

## 工具形态

Dsh 已通过 `dsh-voicestudio` 插件把后端 MCP 端点（`/mcp/`）挂成 `mcp__voicestudio__*`，可用工具：

| 工具 | 用途 |
| --- | --- |
| `generate_speech` | 文本 → 语音。要产出一段朗读、旁白、口播，用它 |
| `clone_voice` | 从参考音频克隆音色。**必须**先有本人许可 |
| `describe_voice` | 分析参考音频的音色特征，或按文字描述生成音色方案 |
| `design_voice` | 按文字描述设计一个新音色 |
| `transcribe` | 音频 → 文字（带时间戳） |
| `list_voices` / `list_personalities` / `list_languages` / `list_engines` | 枚举现有资源，选参数前先查 |
| `search_gallery_voices` | 在音色库检索，找现成音色 |
| `list_projects` / `get_project` / `list_history` / `get_generation` / `list_dub_history` | 读历史与项目，复用已生成的资产 |
| `start_dub_prep` / `list_jobs` / `get_job_status` | 视频配音作业：准备、查进度 |
| `check_health` | 同上文的探活 |

## 标准流程

**合成**
1. `list_languages`（或直接看用户语言）→ `list_voices` 找一个音色 ID，或 `design_voice` 造一个。
2. `generate_speech`，传文本、音色、语言、输出格式。
3. 拿到结果：`files` 模式下是文件路径，`resources` 模式下是音频资源。把路径/文件如实报给用户。

**克隆**
1. 确认用户对这声音有处置权（本人、已获授权、或有明确商用授权）。没有 → 拒绝并说明原因，不要"先做了再说"。
2. `clone_voice` 接受参考音频路径 → 得到新音色 ID → 用它合成。

**转录**：`transcribe`，长音频要分段，别一次塞进去。

**配音作业**：`start_dub_prep` 建作业 → 记下 job id → `get_job_status` / `list_jobs` 轮询。作业是异步的，**不要**在没拿到 job id 前就说"已完成"。

## 硬性守则

- **不编造 ID**。音色、人格、语言、工程 ID 必须来自工具返回值或用户给的输入。猜一个会得到看似成功的错误结果。
- **不悄悄装东西**。模型下载（默认 OmniVoice 约 2.3 GB）、引擎安装都必须先告知用户并获得同意；首次合成可能触发下载。
- **路径在边界内**。文件类参数（参考音频、输出目录）必须落在后端配置的 `OMNIVOICE_MCP_BASE_PATH` 内，否则服务端会拒绝。越界时把约束解释给用户，不要换个路径硬试。
- **不谎报成功**。只有工具真的返回了音频/路径才算完成。失败就把原始错误给用户。
- 克隆他人音色需许可；默认 OmniVoice 权重是非商用许可（CC-BY-NC），涉及商用要提醒用户。

## MCP 不可用时的兜底

插件没连上（工具列表里没有 `mcp__voicestudio__*`）但 `/health` 通时，用 REST：

```
# 合成
curl -sS -X POST http://127.0.0.1:3900/v1/audio/speech \
  -H 'Content-Type: application/json' \
  -d '{"model":"tts-1","voice":"alloy","input":"要读的文字","response_format":"wav"}' \
  --output out.wav

# 转录
curl -sS -X POST http://127.0.0.1:3900/v1/audio/transcriptions \
  -F file=@clip.wav -F model=whisper-1 -F response_format=verbose_json
```

在 Windows 上优先用 `curl.exe`，避免 `curl` 别名问题。

## 故障对照

| 现象 | 处置 |
| --- | --- |
| `ECONNREFUSED` | 应用没开。让用户打开 VoiceStudio，插件会自动重连，无需重启 DSH |
| 工具列表里没有 voicestudio 工具 | 插件装了但当时后端不在线；打开应用后重试，仍无则让用户到 Plugin Manager 看该插件是否启用 |
| 首次合成卡很久 | 在下载默认模型（2.3 GB），告知用户等待，别重复发起 |
| 长文本合成超时 | 分段合成再拼接，或让用户调高 `OMNIVOICE_MCP_TIMEOUT_S` |
| 返回的音频进了上下文导致爆 token | 让用户在启动 VoiceStudio 的环境里设 `OMNIVOICE_MCP_OUTPUT_MODE=files` 和 `OMNIVOICE_MCP_BASE_PATH`，然后重启应用 |

## 环境事实

- 端口默认 3900，可用 `OMNIVOICE_PORT` 改；改了要同步改插件 `cordis.patch.yml` 的 `url`。
- 引擎默认装在应用数据目录下的 `engines`，可用 `OMNIVOICE_ENGINES_DIR` 迁到别的盘（含模型时体积可观）。
- 完全本地；不联网也能跑推理（模型已下载的前提下）。
