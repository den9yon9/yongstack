# 技术债索引

已知技术债，按偿还优先级排列。代码内债项用 `ponytail:` 注释标注并在此登记；偿还后删除对应行。

| #   | 位置                                                                           | 债                                                                                                            | 触发条件 / 偿还时机                                             |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 1   | `packages/session/src/rateLimit.ts`                                            | nazli 顶层规则会全局 onRequest 计数；限流只走路由级宏                                                         | 换库或修复 nazli 后移除 workaround 说明                         |
| 2   | `packages/http/src/serverFactory.ts`                                           | 只认 `x-request-id` 请求头                                                                                    | 网关若用 `x-correlation-id` 等需加进数组                        |
| 3   | `apps/app-web/src/libs/api/client.ts`、`apps/admin-web/src/libs/api/client.ts` | treaty base 必须完整 URL，`''` 会补 https:// 前缀                                                             | eden 修复 base 解析                                             |
| 4   | `apps/app-web/vite.config.ts`、`apps/admin-web/vite.config.ts`                 | 全量代理到 API，HttpOnly cookie 同源透传                                                                      | 生产走 nginx，本地 dev 简化方案                                 |
| 5   | `packages/shared/src/env.ts`                                                   | 非 elysia 消费者需手动补 `uri`/`uuid`/`email` format 注册                                                     | 随 elysia 2.0 schema 内核替换确认是否消失                       |
| 6   | `packages/database/src/transaction.ts`                                         | `isResult` 鸭子探测（框架无 Result 语义）                                                                     | 框架提供 Result 语义后替换                                      |
| 7   | `apps/e2e/playwright.config.ts`                                                | 只安装 chromium，未覆盖 webkit/firefox                                                                        | 需要跨浏览器验证时补充                                          |
| 8   | `apps/app-api/src/routes/phone.ts`、`apps/admin-api/src/routes/auth.ts`        | `sms.send` 在请求路径同步 await，真实厂商慢时会拉高登录延迟                                                   | 接入真实厂商后改走队列/outbox 异步发送                          |
| 9   | `apps/app-api/src/routes/file.ts`                                              | 服务端直传仍用 arrayBuffer 全量进内存（大文件走 `/files/presign`）                                            | 需要服务端流式处理时改为流式上传                                |
| 10  | `packages/i18n-web/src/index.tsx`                                              | 前端 i18n 只覆盖导航/壳层文案，页面内中文仍硬编码                                                             | 逐个页面迁移到 `useI18n`                                        |
| 11  | `apps/*/src/main.tsx`                                                          | 浏览器端 ErrorBoundary 只写 console，未接入 Sentry 浏览器 SDK                                                 | 需要前端异常聚合时接入 `@sentry/react`                          |
| 12  | `docker/backup/entrypoint.sh`                                                  | 备份仅落本地卷，无异地/对象存储同步                                                                           | 需要异地容灾时接 rclone 或 S3 上传                              |
| 13  | `monitoring/alertmanager.yml`                                                  | 通知渠道为占位配置，需按环境手动填写                                                                          | 首次生产部署时配置 email/webhook                                |
| 14  | `apps/worker/src/maintenance/scheduler.ts`                                     | 定时任务按单副本设计；多副本时依赖 BullMQ scheduler 去重，未加 PG advisory lock                               | 需要横向扩展 worker 时补分布式锁                                |
| 15  | `monitoring/alerts.yml`                                                        | 告警阈值按模板默认值设定                                                                                      | 上线后按真实流量与 SLO 调整                                     |
| 16  | eden treaty（elysia 2.0 升级后）                                               | 动态 `:id` 子路由 + PATCH 时 body 可能坍缩为 never，需要 `as never`                                           | eden 2.x 发布后实测，修复则移除 workaround                      |
| 17  | exact-mirror（elysia 2.0 升级后）                                              | `TypeCompiler is required to use Union` 降级警告，不影响正确性                                                | eden 2.x 发布后确认                                             |
| 18  | 根 `pnpm test`                                                                 | 全量串行：共享一个测试库，`beforeEach` 会 TRUNCATE；暂不并行                                                  | 单轮 > 3 分钟 / 包 > 25 个 / 单包 > 60 秒                       |
| 19  | `packages/session/src/sessionPlugin.ts`、`apps/*/src/routes`                   | 会话保存权限快照，DB 提交后再撤销 Redis 会话；极端 Redis 故障/进程崩溃可能残留旧会话到 TTL 或 `/auth/me` 刷新 | 多副本部署或更高安全要求时引入 authVersion/版本化权限缓存       |
| 20  | `apps/worker/src/outboxWorker.ts`、`domains/outbox/src/service.ts`             | outbox `delivered` 表示已入 BullMQ 队列而非最终送达；Redis 丢失/队列终态失败需人工对账                        | 需要跨 Redis 故障保证最终送达时引入 consumer ack / inbox / 对账 |
| 21  | `domains/idempotency/src/service.ts`                                           | 冲突查询不按 `expiresAt` 拒绝，实际去重窗口约为 TTL + 保留期；当前仅 forgot-password 使用                     | 复用到更多接口或需要严格 TTL 语义时收紧                         |

测试并行化的推荐路径（触发后按包分片，不做 worker 级分片）：测试库按包派生并复用 template DB；Redis 按包哈希到 DB 1~15；`turbo test` 并发调到 4；用 `time pnpm test` 对比收益，< 30% 则回退。

## 相关文档

- [CONTRIBUTE.md](../CONTRIBUTE.md)
- [testing.md](testing.md)
- [deploy.md](deploy.md)
