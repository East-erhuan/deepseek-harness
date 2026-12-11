---
name: china-dev-network
description: "GitHub/PyPI 在国内网络环境下的镜像和加速方案。触发：git clone 超时、pip install 慢、GitHub 连接失败、网络问题。"
category: devops
---

# 国内开发网络加速

在中国大陆网络环境下，GitHub 直连和 PyPI 官方源经常不稳定。记录已验证可用的镜像和加速方案。

## GitHub 克隆

### ghfast.top（已验证 2026-07-22）

```bash
# 原始命令：git clone https://github.com/OWNER/REPO.git
# 替换为：
git clone --depth=1 https://ghfast.top/https://github.com/OWNER/REPO.git
```

`--depth=1` 减少传输量，加速克隆。

### 备选方案（按优先级）

1. **ghfast.top** — `https://ghfast.top/https://github.com/...`
2. **gh-proxy.com** — `https://gh-proxy.com/https://github.com/...`（待验证）
3. **mirror.ghproxy.com** — `https://mirror.ghproxy.com/https://github.com/...`（待验证）

### 诊断

```bash
# 快速测试 GitHub 连通性
curl -m 10 -o /dev/null -s -w "%{http_code}" https://github.com
# 200 = 正常，超时/拒绝连接 = 需要镜像
```

## PyPI 加速

```bash
# 清华源（通常最快）
pip install xxx -i https://pypi.tuna.tsinghua.edu.cn/simple

# 阿里源
pip install xxx -i https://mirrors.aliyun.com/pypi/simple/
```

## 注意事项

- 镜像服务可能随时变更域名或失效，优先尝试直连
- `pip install` 用 `--no-cache-dir` 可避免缓存问题
- 此 skill 记录的是长期可复用的方案，不是一次性工作区
