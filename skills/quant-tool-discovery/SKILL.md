---
name: quant-tool-discovery
description: 在 GitHub 上发现、评估、筛选量化工具/库/框架，判断是否能填补现有底座缺口。用于搜索外部项目来完善量化交易体系。
---

# 量化工具发现与评估

## 触发条件
- 用户要求去 GitHub "找策略、找数据、完善量化底座"
- 用户提到某个量化库/框架，需要评估是否值得引入
- 量化底座升级讨论

## 评估框架

### 第一步：先摸清现状
在搜索前必须明确当前底座有什么、缺什么。查看：
- `E:\HERMES DOC\03_量化策略\量化策略优化日志.md`（策略矩阵、因子库、模型层）
- `E:\HERMES DOC\quant/` 目录结构（六层架构：data/factorlib/backtest/model/risk/pipeline）

### 第二步：搜索策略
- **优先用 `gh search`** 而非 `web_search`（web_search 可能没配后端）
- 中文搜索词在 `gh search` 中效果差，用英文关键词
- 先搜已知优质项目的上游更新，再搜新项目
- 搜索时同步检查：stars、最近更新时间、是否还在维护

### 第三步：快速筛选
用 `gh repo view --json` 批量拉取星数和活跃度：
```bash
for repo in "a/b" "c/d"; do
    gh repo view "$repo" --json name,stargazerCount,updatedAt,pushedAt --jq '...'
done
```

### 第四步：按缺口匹配
找到项目后，不追求"功能全"，只评估：
1. 这个项目填补了底座的哪个缺口？
2. 接入成本多高？（是否需要改数据格式？是否需要额外数据？）
3. 跟现有架构是否冲突？
4. 分档推荐（立即可试 / 需改造 / 不适合）

### 第五步：呈现结论
- 每个候选项目一句话总结价值
- 明确优先级排序
- 不 clone 不安装，先让用户看 README 确认方向

## 已有分析记录
- 参考 `references/qlib-model-zoo.md` 了解 Qlib 可用 DL 模型
- 参考 `references/riskfolio-hrp.md` 了解组合优化方案
- 参考 `references/github-quant-repos-eval.md` 了解完整项目评估

## 注意事项
- **不要反复尝试镜像/代理**来访问 GitHub。WSL 中直连 GitHub 通常是可用的（2MB/s 左右），`git clone` 偶尔超时可能是仓库太大或瞬态网络抖动，不要据此断定"git 协议被阻断"。让用户自己跑一次简单 clone 验证。
- **不要过度诊断网络问题**：一两次 `git ls-remote` 超时就断言"协议被阻断"是错误的。实操中 `git clone --depth 1` 小仓库通常能成功。多试几个不同大小的仓库再做结论。
- 用户偏好"先探索后动手"：评估完所有候选项目、用户确认方向后，再开始 clone/安装/写代码
- `gh search` 返回结果可能包含大量无关 repo，需要手动过滤
- **PyPI 装大包可能超时**（PyTorch ~2GB 在 WSL 容易超时）。应对：先写好自包含的实现代码（零额外依赖），用户网络好时再装包跑
