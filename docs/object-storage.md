# 对象存储

媒体资源存放在 S3 兼容对象存储，数据库只保存可公开访问的 URL。上传、读取与 provider 无关，Cloudflare R2、腾讯云 COS、AWS S3、自建 SeaweedFS 共用同一套代码（`@aws-sdk/client-s3`）。

## 环境变量

```env
# 本地 SeaweedFS
STORAGE_ENDPOINT=http://localhost:8333
STORAGE_REGION=us-east-1
STORAGE_BUCKET=yongstack
STORAGE_ACCESS_KEY_ID=admin
STORAGE_SECRET_ACCESS_KEY=secret
STORAGE_FORCE_PATH_STYLE=true
STORAGE_PUBLIC_BASE_URL=http://localhost:8333/yongstack
STORAGE_KEY_PREFIX=media
```

生产切 R2：

```env
STORAGE_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
STORAGE_REGION=auto
STORAGE_BUCKET=yongstack
STORAGE_FORCE_PATH_STYLE=false
STORAGE_PUBLIC_BASE_URL=https://img.example.com
```

R2 的 S3 API 不支持对象级 ACL，公开访问通过 Cloudflare 控制台的 Custom Domain（推荐）或 `r2.dev` 开启。`r2.dev` 有速率限制，只适合开发/演示，正式上线前必须配置自定义域名。

## 本地开发

```bash
docker compose -f docker/docker-compose.yml up -d seaweedfs
pnpm storage:init   # 创建 bucket + 匿名只读
pnpm dev
```

上传的资源通过 `STORAGE_PUBLIC_BASE_URL/<key>` 访问。

## 上传路径

| 路径                                                    | 适用                | 校验                                                                    |
| ------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------- |
| `POST /files`                                           | 小文件              | 服务端读取内容，仅按 **magic bytes** 判定类型（不信任声明 MIME/文件名） |
| `POST /files/presign` → PUT → `POST /files/:id/confirm` | 大文件 / 浏览器直传 | 只校验声明 MIME 与大小（已参与签名），**不做内容嗅探/magic bytes 校验** |

预签名流程：

```text
POST /files/presign        → { fileId, key, uploadUrl, headers, expiresInSeconds }
  (校验 size / mime，创建 files.status = 'pending')
PUT  uploadUrl             → 客户端直传，headers 必须原样带上
POST /files/:id/confirm    → HEAD 校验对象，files.status = 'ready'，记审计
```

- `uploadUrl` 已签名 `Content-Type` 与 `Cache-Control`，客户端必须发送返回的 `headers`，否则签名不匹配。
- 未确认的 pending 记录由 worker 按 `FILE_PENDING_MAX_AGE_MS` 回收对象与行。
- 小文件仍可用 `POST /files`（服务端读取 + magic bytes 校验）。
- 预签名路径拿不到文件内容，因此不能做内容嗅探；只允许可信的登录用户上传。

## 约定

- 对象 key：`media/<uuid>.<ext>`，不使用用户文件名。
- 类型由设置 `upload.allowedTypes` 控制，默认 JPEG / PNG / WebP / PDF；大小上限 `upload.maxBytes`（默认 5MB）。
- 上传时设置 `Cache-Control: public, max-age=31536000, immutable`。
- 媒体资源是公开资源；未来私有文件用 `Storage.presignGet()` 生成短期签名 URL。
- 上传接口只允许登录用户，文件按 owner 隔离。

## 管理端媒体资源

「媒体资源」页是唯一的文件入口：

- 上传：`POST /admin/files/presign` 拿预签名 URL → 浏览器 PUT → `POST /admin/files/:id/confirm`
- 查看：列表展示缩略图、类型、大小、用途；图片弹窗预览，PDF 新窗口打开
- 下载 / 复制公开 URL / 软删除
- 权限：`files:read:any` / `files:write:any` / `files:delete:any`（跨用户作用域；自有文件按 owner 隐式授权）

数据库 `files` 表是业务资产事实源；对象存储 bucket 只负责物理文件，不提供独立的「存储资源」页面。

## 浏览器直传与 CORS

预签名 PUT 由浏览器**直接**发到对象存储域名，不经过 API，因此 bucket 必须允许前端站点跨域：

- 本地：`pnpm storage:init` 按 `STORAGE_CORS_ORIGINS`（默认 `http://localhost:5173,http://localhost:5174`）设置 bucket CORS；SeaweedFS compose 另带 `-s3.allowedOrigins=*` 兜底。
- 生产 R2 / COS：控制台配置 CORS，至少允许 `GET` / `PUT` / `HEAD`，`AllowedHeaders: *`，来源填两个前端域名。
- 生产 CSP：`nginx-web.template` 的 `connect-src` 必须包含 `STORAGE_UPLOAD_ORIGIN`（= `STORAGE_ENDPOINT` 的 origin），否则请求不会到达对象存储。
- 上传一直停在「上传中」或浏览器报 `Failed to fetch`，优先检查 bucket CORS 与 `STORAGE_ENDPOINT` 是否可从浏览器访问。

> `STORAGE_CORS_ORIGINS` 只在 `storage:init` 时使用，不是运行时变量。修改后重新执行 `pnpm storage:init`（SeaweedFS）或在云控制台保存。

## 迁移

**自有媒体域名**：R2 绑定 `img.yourdomain.com`（CNAME）→ 修改 `STORAGE_PUBLIC_BASE_URL` → 按需替换数据库中旧 URL 前缀。

**迁移到 COS**：`rclone` / `aws s3 sync` 同步对象 → 修改 `STORAGE_ENDPOINT` / `STORAGE_REGION` / `STORAGE_BUCKET` 和密钥 → CDN 源站切到 COS。数据库 URL 不变，无需迁移；COS 的 header/签名细节与 R2 略有差异，切换前跑一次上传/读取 e2e。

## 相关文档

- [deploy.md](deploy.md)
- [tech-debt.md](tech-debt.md)
