# 部署文档

---

## 项目信息

| 项目 | 值 |
|------|-----|
| 访问地址 | https://resume.haiyawl.com |
| 服务器 IP | 47.242.176.185 |
| SSH 别名 | `kyapi` |
| 服务器路径 | `/opt/kyapi/resume` |

---

## 架构概览

```
resume.haiyawl.com (Caddy · 自动 HTTPS)
├── /          → localhost:5173  (frontend · Nginx 容器)
└── /api/*     → localhost:3001  (backend · Node.js 容器)
                    └── http://chroma:8000 (ChromaDB 容器)
```

### 技术栈

| 层 | 技术 | 端口 |
|----|------|------|
| 反向代理 | Caddy（自动申请 Let's Encrypt 证书） | 80 / 443 |
| 前端 | React + Vite，Nginx 容器服务静态文件 | 5173 |
| 后端 | Node.js + Express，Docker 容器 | 3001 |
| 向量数据库 | ChromaDB，Docker 容器 | 8000（仅内网） |
| 容器编排 | Docker Compose | — |

---

## 本地一键部署

```powershell
# 在项目根目录执行
.\deploy.ps1
```

### 脚本执行的步骤

1. 创建临时目录 `deploy_package`，复制项目文件
2. 删除 `node_modules`、`dist` 等构建产物（服务器重新构建）
3. 打包为 `resume-deploy.tar.gz`
4. `scp` 上传到服务器 `/tmp/`
5. SSH 连接服务器，执行：
   - `docker compose down` 停止旧容器
   - 解压到 `/opt/kyapi/resume`
   - `docker compose up -d --build` 重新构建并启动

---

## Docker Compose 服务配置

```yaml
services:
  chroma:
    image: chromadb/chroma:latest
    ports: ["8000:8000"]
    volumes: ["./data/chroma:/chroma/chroma"]

  backend:
    build: { dockerfile: Dockerfile.backend }
    ports: ["3001:3001"]
    depends_on: [chroma]
    volumes:
      - ./data/uploads:/app/data/uploads
      - ./data/knowledge-base:/app/data/knowledge-base
    environment:
      OPENAI_API_KEY: ...
      EMBEDDING_API_KEY: ...
      OPENAI_BASE_URL: https://api.linkapi.ai/
      CHROMA_URL: http://chroma:8000
      DEFAULT_MODEL: gpt54
      PORT: 3001
      UPLOAD_DIR: /app/data/uploads
      KNOWLEDGE_DIR: /app/data/knowledge-base

  frontend:
    build: { dockerfile: Dockerfile.frontend }
    ports: ["5173:80"]
```

---

## Caddy 配置

文件路径：`/etc/caddy/Caddyfile`

```
resume.haiyawl.com {
    handle /api/* {
        reverse_proxy localhost:3001 {
            flush_interval -1        # 禁止缓冲，SSE 流式输出必需
            transport http {
                read_timeout  10m    # LLM 调用最长 10 分钟
                write_timeout 10m
            }
        }
    }
    handle {
        reverse_proxy localhost:5173
    }
}
```

> **关键配置说明**：`flush_interval -1` 和 10 分钟超时是 SSE 正常工作的必要条件。缺少这两项配置，长时间运行的 LLM 调用会被 Caddy 中断，前端收到 `ERR_HTTP2_PROTOCOL_ERROR`。

修改后重载：
```bash
sudo systemctl reload caddy
```

---

## Dockerfile 关键点

### Dockerfile.backend（多阶段构建）

```dockerfile
FROM node:20-alpine AS builder
# 构建阶段：编译 TypeScript

FROM node:20-alpine
# 生产阶段：只复制编译产物

# 重要：prompt 文件是 .md/.txt，TypeScript 不会编译，需要手动复制
COPY packages/backend/src/prompts/*.md ./packages/backend/dist/prompts/
COPY packages/backend/src/prompts/*.txt ./packages/backend/dist/prompts/
```

### Dockerfile.frontend（SPA 路由支持）

```dockerfile
FROM nginx:alpine
# Nginx 需要配置 try_files，否则直接访问 /optimize 等路由会 404
RUN echo 'server {
    listen 80;
    root /usr/share/nginx/html;
    location / { try_files $uri $uri/ /index.html; }
}' > /etc/nginx/conf.d/default.conf
```

---

## 数据持久化

部署时以下目录通过 Docker Volume 挂载，**不会因重新部署而丢失**：

| 目录 | 内容 | 说明 |
|------|------|------|
| `./data/chroma` | ChromaDB 向量数据 | 已预先向量化，部署时直接复制，无需重新 ingest |
| `./data/uploads` | 用户上传的临时文件 | 可定期清理 |
| `./data/knowledge-base` | 知识库原始文件 | 当前生产环境不开放上传入口 |

---

## 服务器常用命令

```bash
# SSH 连接
ssh kyapi

cd /opt/kyapi/resume

# 查看容器状态
docker compose ps

# 查看后端日志（实时）
docker compose logs -f backend

# 重启单个服务
docker compose restart backend

# 完全重建（代码有变更时）
docker compose down
docker compose up -d --build

# 清理旧镜像（节省磁盘）
docker image prune -a
```

---

## 健康检查

```bash
# 后端服务
curl https://resume.haiyawl.com/api/health
# 期望返回: {"status":"ok","timestamp":"..."}

# 前端
curl -I https://resume.haiyawl.com
# 期望返回: HTTP/2 200

# SSL 证书有效期
echo | openssl s_client -connect resume.haiyawl.com:443 -servername resume.haiyawl.com 2>/dev/null \
  | openssl x509 -noout -dates
```

---

## 故障排查

### 502 Bad Gateway

```bash
# 1. 检查后端容器是否在运行
docker compose ps

# 2. 查看后端启动日志
docker compose logs backend

# 常见原因：
# - 缺少 prompt 文件 → 检查 Dockerfile COPY 命令
# - ChromaDB 未就绪 → 检查 depends_on 配置和 chroma 容器状态
# - 端口冲突 → lsof -i :3001
```

### ERR_HTTP2_PROTOCOL_ERROR

```bash
# 检查 Caddy 是否有正确的 flush_interval 和 timeout 配置
cat /etc/caddy/Caddyfile

# 重载配置
sudo systemctl reload caddy
```

### 前端加载旧版本（浏览器缓存）

浏览器强制刷新：`Ctrl + Shift + R`（Windows/Linux）或 `Cmd + Shift + R`（Mac）

---

## DNS 配置

| 项目 | 值 |
|------|-----|
| 服务商 | 阿里云 DNS |
| 记录类型 | A |
| 主机记录 | `resume` |
| 记录值 | `47.242.176.185` |
| TTL | 10 分钟 |

---

## 备份

```bash
# 在服务器上创建数据备份（向量库 + 上传文件）
cd /opt/kyapi
tar -czf resume-backup-$(date +%Y%m%d).tar.gz resume/data

# 恢复
tar -xzf resume-backup-20260522.tar.gz
```
