# yongstack

个人全栈技术栈模板：领域无关的 monorepo 工程底座。内置用户认证与 Session，其余业务通过 `domains/` + `usecases/` 增量扩展。

## 定位

- **不绑定业务**：仓库内没有具体业务模型。
- **开箱即用**：API、前端、worker、数据库、队列、对象存储、可观测性、CI/Docker 已接线。
- **可扩展**：新增领域只需在 `domains/`、`usecases/`、`apps/` 增量实现。

## 能力

| 分组       | 内容                                                                                    |
| ---------- | --------------------------------------------------------------------------------------- |
| 运行时     | pnpm workspace + Turborepo · Bun · ElysiaJS + TypeBox · Drizzle + postgres.js           |
| 认证与权限 | 邮箱密码 + 手机验证码 · Argon2id · RBAC（roles/permissions/user_roles）· 会话与限流     |
| 前端       | React 19 · TanStack Router · Tailwind 4 · shadcn/ui · Eden treaty                       |
| 后台       | 用户/角色/权限管理 · 运行时设置 · 媒体资源 · 审计日志 · 队列与 outbox 运维              |
| 异步与通知 | BullMQ worker · outbox 事件 · console/SMTP 邮件 · 短信 provider                         |
| 运维       | Prometheus/Grafana/Alertmanager · Sentry · 数据保留 sweep · 备份恢复 · 单机生产 compose |

## 快速开始

```bash
pnpm bootstrap   # 首次：依赖、.env、基础设施、bucket、迁移、seed 管理员
pnpm dev         # 日常启动全部服务
```

需要 Docker；无 Docker 或使用 R2/COS 见 [docs/onboarding.md](docs/onboarding.md)。

| 服务                     | 地址                                    |
| ------------------------ | --------------------------------------- |
| app-web                  | http://localhost:5173                   |
| admin-web                | http://localhost:5174                   |
| app-api / admin-api      | http://localhost:3000 / 3001（`/docs`） |
| worker 健康/指标         | http://localhost:3100                   |
| SeaweedFS S3（本地媒体） | http://localhost:8333                   |

本地管理员：`admin@example.com / admin123456`（`bootstrap` 自动 seed，可在 `.env` 修改）。

## 结构

```text
apps/       装配与 HTTP 映射（cookie/session、基础设施接线）
usecases/   跨域编排（外部副作用经端口接口注入）
domains/    单域业务（只读写本域表）
packages/   shared · database · http · queue · redis · session · storage
            mailer · sms · observability · i18n · i18n-web · eden-client · ui · testkit
```

依赖方向由 ESLint boundaries + 自研规则编译期强制，规范见 [CONTRIBUTE.md](CONTRIBUTE.md)。

## 文档

- [docs/README.md](docs/README.md) — 文档中心与阅读路径
- [CONTRIBUTE.md](CONTRIBUTE.md) — 分层规范与开发流程
- [AGENTS.md](AGENTS.md) — 编码 agent 契约

## License

[MIT](LICENSE)
