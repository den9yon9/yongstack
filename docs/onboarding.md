# 本地新手上手

首次运行只需两条命令：

```bash
pnpm bootstrap   # 装依赖、生成 .env、起基础设施、建 bucket、迁移、seed 管理员
pnpm dev         # 日常启动全部服务
```

服务地址与本地管理员见 [README](../README.md#快速开始)。

## 前置条件

| 工具   | 版本                                                        |
| ------ | ----------------------------------------------------------- |
| Bun    | >= 1.2，推荐 1.3.x（CI 用 1.3.14）                          |
| Node   | >= 22                                                       |
| pnpm   | >= 12，推荐 12.9.x                                          |
| Docker | Docker Desktop / OrbStack / Colima，需支持 `docker compose` |

macOS / Linux 直接使用；Windows 建议 WSL2。

## `pnpm bootstrap` 做了什么

1. 检查 Bun / Node / pnpm；默认 Docker 模式还会检查 Docker。
2. 没有 `.env` 就从 `.env.example` 创建，并生成 `SESSION_SECRET`。
3. 执行 `pnpm install`。
4. 启动 `postgres`、`redis-session`、`redis-queue`、`seaweedfs`（或使用已有服务）。
5. 执行 `pnpm storage:init` 创建媒体 bucket。
6. 执行 `pnpm db:migrate`。
7. 执行 `pnpm db:seed`，按 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 创建或更新管理员。
8. 打印访问地址。

重复执行是安全的：不覆盖已有有效配置，只补缺失项；bucket 初始化、迁移与管理员 seed 都是幂等的（seed 会按 `.env` 同步管理员密码）。

## 常用参数

```bash
pnpm bootstrap                     # Docker 起 PG/Redis(session+queue)/SeaweedFS
pnpm bootstrap --no-docker         # 使用 .env 里已经配置好的服务
pnpm bootstrap --external-storage  # 用 R2/COS，跳过 SeaweedFS 和 storage:init
pnpm bootstrap --reset             # 删除本地 Docker 数据卷后重来（二次确认）
pnpm bootstrap --check-only        # 只检查环境，不改任何东西
```

也可以直接用脚本：`bun scripts/dev-bootstrap.ts --help`。

## 没有 Docker 怎么办

1. 安装 Docker Desktop / OrbStack / Colima，然后重新执行 `pnpm bootstrap`。
2. 或自备 Postgres、两个 Redis（session/queue）、S3 兼容存储，配置 `.env` 后执行 `pnpm bootstrap --no-docker`。

## 默认适配器

- 邮件：`MAIL_TRANSPORT=console`（worker 日志）；生产改 `smtp` 并配置 `SMTP_*`、`MAIL_FROM`。
- 短信：`SMS_PROVIDER=console`（app-api/admin-api 日志）；开发/e2e 可用 `SMS_DEV_CODE` 固定验证码（生产启动会拒绝）。

## 测试与 e2e

```bash
pnpm test   # 需要 postgres + redis（TESTING_* 配置）
pnpm e2e    # 需要 postgres + redis + SeaweedFS，且首次需安装 Playwright 浏览器
pnpm --filter @yongstack/e2e exec playwright install chromium
pnpm verify # 无服务依赖的静态门禁 + web 构建
```

分层与运行细节见 [testing.md](testing.md)。

## 常见问题

| 现象                       | 处理                                                            |
| -------------------------- | --------------------------------------------------------------- |
| 5432/6379/6380/8333 被占用 | 停掉已有服务，或 `pnpm bootstrap --no-docker` 复用已有实例      |
| 存储 bucket 不存在         | `pnpm storage:init`                                             |
| 数据库表缺失               | `pnpm db:migrate`                                               |
| `.env` 缺少新变量          | 重新执行 `pnpm bootstrap`，会从 `.env.example` 补齐缺失项       |
| e2e 浏览器未安装           | `pnpm --filter @yongstack/e2e exec playwright install chromium` |
