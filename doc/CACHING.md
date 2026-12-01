# 缓存方案设计

---

## 概述

LLM 调用耗时长（30-120 秒）且费用较高。对于相同简历+相同岗位的重复请求，通过缓存机制可以避免重复计算，显著提升响应速度并降低成本。

---

## 当前状态

本项目**目前未实现缓存**，每次请求均直接调用 LLM。本文档描述推荐的缓存方案设计，供后续扩展参考。

---

## 缓存键设计

缓存的核心是如何唯一标识一次请求。对于简历分析场景：

```
cacheKey = hash(resumeText + jobDescription + model + feature)
```

| 参数 | 说明 |
|------|------|
| `resumeText` | 简历文本（去首尾空白后 hash） |
| `jobDescription` | 岗位描述（无则为空字符串） |
| `model` | 使用的模型名（不同模型结果不同） |
| `feature` | 功能名：`review` / `optimize` / `extract` |

推荐使用 **SHA-256** 对拼接字符串做哈希，生成固定长度的 key：

```typescript
import crypto from 'crypto';

function buildCacheKey(
  resumeText: string,
  jobDescription: string = '',
  model: string,
  feature: string,
): string {
  const raw = [feature, model, jobDescription, resumeText.trim()].join('||');
  return crypto.createHash('sha256').update(raw).digest('hex');
}
```

---

## 推荐方案：Redis

### 为什么选 Redis

| 方案 | 优点 | 缺点 |
|------|------|------|
| **Redis** | 性能极高、支持 TTL 自动过期、支持分布式 | 需要额外部署 |
| 内存 Map | 零依赖、实现简单 | 重启丢失、不支持多进程、无持久化 |
| 文件系统 | 持久化 | 慢、并发写入有风险 |

### 数据结构

使用 Redis **String** 类型，value 存储 JSON 序列化的结果：

```
key:   "resume:review:a3f9c2d1..."
value: '{"overallScore":78,"sections":{...},...}'
TTL:   3600 秒（1小时，可配置）
```

### 集成方案（伪代码）

```typescript
import { createClient } from 'redis';

const redis = createClient({ url: process.env.REDIS_URL ?? 'redis://localhost:6379' });

// 带缓存的点评函数
async function reviewWithCache(
  resumeText: string,
  model: ModelName,
  jobDescription?: string,
): Promise<ReviewResult> {
  const key = buildCacheKey(resumeText, jobDescription, model, 'review');

  // 1. 查缓存
  const cached = await redis.get(key);
  if (cached) {
    console.log('[cache] hit:', key.slice(0, 16));
    return JSON.parse(cached) as ReviewResult;
  }

  // 2. 缓存未命中，调用 LLM
  const result = await generateReviewResult(resumeText, model, jobDescription);

  // 3. 写入缓存，TTL 1小时
  await redis.setEx(key, 3600, JSON.stringify(result));

  return result;
}
```

---

## 缓存分层策略

根据缓存对象的不同，建议分三层：

```
┌─────────────────────────────────────────────────────┐
│  Layer 1: 解析缓存（文件级）                          │
│  key: hash(fileBuffer)                               │
│  value: extractedText                                │
│  TTL: 24h                                            │
│  收益: 避免重复 PDF 解析（CPU 密集）                   │
├─────────────────────────────────────────────────────┤
│  Layer 2: 结构化结果缓存（请求级）                    │
│  key: hash(resumeText + jd + model + feature)        │
│  value: ReviewResult / OptimizeResult / ResumeInfo   │
│  TTL: 1h                                             │
│  收益: 避免重复 LLM 调用（最大收益）                   │
├─────────────────────────────────────────────────────┤
│  Layer 3: Embedding 缓存（向量级）                   │
│  key: hash(text + model)                             │
│  value: float32[]                                    │
│  TTL: 7d                                             │
│  收益: 避免重复调用 Embedding API                     │
└─────────────────────────────────────────────────────┘
```

实际开发中优先实现 **Layer 2**，收益最大且实现最简单。

---

## Docker Compose 集成

在 `docker-compose.yml` 中新增 Redis 服务：

```yaml
services:
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - ./data/redis:/data
    command: redis-server --appendonly yes  # 开启持久化

  backend:
    # ...现有配置...
    environment:
      REDIS_URL: redis://redis:6379
    depends_on:
      - chroma
      - redis
```

---

## 缓存失效场景

以下情况需要主动清除缓存或设置较短 TTL：

| 场景 | 处理方式 |
|------|----------|
| 用户修改了简历后重新提交 | resumeText 变化，自动生成新 key，旧缓存自然过期 |
| 切换模型 | model 参数包含在 key 中，不同模型有独立缓存 |
| 提示词（Prompt）更新 | 需手动执行 `redis-cli FLUSHDB` 清空全部缓存 |
| 知识库更新（重新 ingest） | RAG 检索结果变化，建议同时清空缓存 |

---

## 预期收益

| 场景 | 无缓存 | 有缓存（命中） |
|------|--------|----------------|
| 简历点评 | 60-90 秒 | < 100ms |
| 简历优化（两阶段） | 90-150 秒 | < 100ms |
| LLM API 费用 | 每次调用 | 命中时 ¥0 |
