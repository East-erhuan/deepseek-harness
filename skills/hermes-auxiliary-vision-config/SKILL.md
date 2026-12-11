---
name: hermes-auxiliary-vision-config
description: "Use when configuring Hermes vision models (Kimi/moonshot)."
version: 1.0.0
metadata:
  hermes:
    tags: [hermes, vision, auxiliary, kimi, moonshot, multimodal, config]
---

# Hermes Auxiliary Vision 配置

Hermes 的辅助模型（vision / compression / web extract）走 `auxiliary` 配置段，与主模型完全独立。视觉任务（vision_analyze、图片分析）如果配了纯文本模型会静默失败。本技能记录把视觉后端配到 Kimi（api.moonshot.cn）的完整路径与诊断方法。

## Trigger

- vision_analyze 报错（如 `unknown variant image_url` / HTTP 400 拒绝图像）
- 用户要求"图片识别用 Kimi / 多模态用某模型"
- 需要为 Hermes 配置或排查 auxiliary 模型

## 关键事实

1. **auxiliary.vision 默认可能指向纯文本模型**（如 deepseek-chat），图片输入直接 400：
   `Failed to deserialize the JSON body ... unknown variant 'image_url', expected 'text'`
   这不是图片格式问题——是模型不支持视觉。

2. **Hermes 的 provider 别名会把 kimi/moonshot 解析到 kimi-coding 端点**（api.kimi.com/coding，Kimi Code 订阅，Anthropic wire），而该端点**没有图像输入能力**（源码 `_PROVIDERS_WITHOUT_VISION` 明确列出 kimi-coding / kimi-coding-cn）。视觉能力在 Kimi Platform（api.moonshot.ai 国际版 / api.moonshot.cn 国内版，OpenAI wire，按量付费）。

3. **国内用户的 KIMI_API_KEY 通常只认 api.moonshot.cn**（国内版）。实测：
   - `https://api.moonshot.ai/v1/models` → Invalid Authentication
   - `https://api.kimi.com/coding/v1/models` → invalid key
   - `https://api.moonshot.cn/v1/models` → OK（返回模型列表，含 supports_image_in）

4. **模型选择**：`moonshot-v1-128k-vision-preview`（supports_image_in=true）是稳妥选择；`kimi-k2.6` 也支持 image+video+reasoning。

## 配置命令

```bash
KEY=$(grep "^KIMI_API_KEY=" ~/.hermes/.env | cut -d= -f2-)
hermes config set auxiliary.vision.provider kimi
hermes config set auxiliary.vision.model moonshot-v1-128k-vision-preview
hermes config set auxiliary.vision.base_url https://api.moonshot.cn/v1
hermes config set auxiliary.vision.api_key "$KEY"
```

注意：`provider` 填 `kimi` 即可（最终走 base_url 覆盖）；关键是 **base_url 必须显式设为 api.moonshot.cn/v1**，否则别名解析会指向无视觉的 kimi-coding 端点。

## 诊断流程（vision 失败时按序排查）

1. 先确认是不是模型不支持视觉：`hermes config` 看 `Auxiliary Models` 段是否 vision=纯文本模型（deepseek-chat 等）。
2. 确认 key 认哪个端点：
   ```bash
   curl -s https://api.moonshot.cn/v1/models -H "Authorization: Bearer $KEY" | head -c 2000
   ```
   成功时返回模型列表，`supports_image_in: true` 的模型可用；Invalid Auth 则换端点（.ai / .cn / api.kimi.com）逐个试。
3. 按上面配置命令设置，然后用 vision_analyze 传一张小图实测（缩小到 800px 宽，避免超限干扰判断）。
4. 配置改动对新会话/重启生效——当前会话的 vision client 可能已缓存旧 provider。

## Pitfalls

- **视觉模型配置只影响 vision 任务**：compression / web extract 仍在 auxiliary 段各自配置，不要为了修 vision 去动主模型。
- **key 不要写进 memory/skill**：只引用 `grep "^KIMI_API_KEY=" ~/.hermes/.env` 的方式。
- **缩小图片再测**：视觉 API 对超大图（4032×3024 原图）会拒绝或超时，先缩到 800px 排除干扰。
- **配置改动后重启才生效**：CLI 退出重进，或 gateway `/restart`。

## Related

- hermes-cron-administration：cron 任务模型切换/调度（同属 Hermes 配置类）
- gateway-troubleshooting：网关/微信投递问题
