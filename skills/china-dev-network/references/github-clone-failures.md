# GitHub 克隆失败 — 诊断参考

## 典型错误

### 1. 直连超时
```
fatal: unable to access 'https://github.com/ditingdapeng/wx-mp-rss-core.git/':
  Failed to connect to github.com port 443 after 125466 ms: Couldn't connect to server
```

→ 使用 ghfast.top 镜像重试。

### 2. Git clone 极慢
```
Cloning into 'some-repo'...
[长时间无响应，最终超时或中断]
```

→ 加 `GIT_HTTP_LOW_SPEED_LIMIT=0 GIT_HTTP_LOW_SPEED_TIME=999999` 环境变量延长容忍度，或直接用镜像。

### 3. 根因判断流程
```bash
# Step 1: 测试 GitHub 是否可达
curl -m 10 -s -o /dev/null -w "%{http_code}" https://github.com
# 如果超时或非200 → 网络层面的阻断

# Step 2: 测试镜像是否可达
curl -m 10 -s -o /dev/null -w "%{http_code}" https://ghfast.top
# 200 → 可用
```
