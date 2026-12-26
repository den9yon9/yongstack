# CONTRIBUTE.md

面向开发者的开发指南：分层 → 新增代码 → 质量门禁。发现文档与代码不一致时，以代码为准并修正本文档。

## 分层架构

目录即分层，依赖方向由外向内，由 `eslint-plugin-boundaries`（值导入）+ `type-boundaries/no-infra-type-import`（type 导入）强制单向无环：

```text
apps/       composition root + presentation  装配/HTTP 映射/cookie 与 session 签发；可依赖一切，不含业务编排
usecases/   编排层                          跨域用例；外部副作用只经本层端口接口
domains/    实体域                          单域业务；只读写本域表，纯决策放 rules.ts
packages/   shared / database / 基础设施（session|queue|redis|http|storage|mailer|sms|observability）与 UI
```

- **apps 是最外层（组装根）**：cookie 签发、限流、OpenAPI、监控装配都在 apps，内核不知道 HTTP/Redis 的存在。
- **domain 之间禁止互调**；**usecase 之间目前也禁止互相 import**（无环互调为 ADR 0001 的 Deferred 目标）。
- **端口（依赖倒置）**：usecase 需要队列、对象存储等能力时，在包内定义最小接口并由 apps 注入实现；禁止 import 基础设施包（含 `import type`）。例：`usecases/notifications` 的 `EmailJobQueue`。
- **事务例外**：`DbClient`（Drizzle）视为下层数据访问，domain/usecase 可直接使用——这是数据存储耦合与外部系统耦合的分界，也是本模板「事务脚本」风格的取舍。
- 新增/改名 domain 或 usecase 无需改 ESLint 配置（pattern 是目录通配）。

## 请求路径决策（方案 A）

控制器只做「一次应用操作 + 协议映射」。判断标准是这次请求出现了几个 domain：

| 场景                                       | 位置                | 例                                                     |
| ------------------------------------------ | ------------------- | ------------------------------------------------------ |
| 0 个 domain（纯 HTTP/基础设施）            | `apps`              | logout、会话列表、健康检查                             |
| 1 个 domain，单次调用，无审计/事务         | `apps` 可直接调     | `GET /admin/roles` → `listRoles(db)`；`GET /files/:id` |
| 1 个 domain + `withAudit` / `recordAudit`  | `usecases`          | `PUT /admin/settings`、`PATCH /admin/users/:id`        |
| ≥2 个 domain                               | `usecases`          | `/auth/me`（user + rbac）                              |
| 先查 A，再用 A 的结果查/写 B               | `usecases`          | 登录：user + rbac + outbox + audit                     |
| 多个 domain 的数据拼成响应（read model）   | `usecases`          | `getSelfProfile`、`getAdminProfile`                    |
| 外部副作用（短信/队列/存储）由业务决策触发 | `usecases` 定义端口 | `EmailJobQueue`、`MediaStorage`；apps 注入实现         |

- **审计算一个 domain**：`withAudit` 是「业务写 + audit 写」的同事务组合，必须放进 usecase。唯一例外是纯基础设施运维（如队列 job 重试/删除），可在 `apps/admin-api/src/routes/queue.ts` 调用 `recordAudit`，该例外不要扩散。
- **usecase 是函数，不是「一个接口一个包」**：优先往已有包加函数（`account`、`admin-users`、`admin-roles`）；只有新业务边界（新表归属、独立生命周期、会被复用）才新建包。
- **强制手段**：`eslint-rules/apps-orchestration.js` 会拦截 apps 路由中「同一文件 value-import ≥2 个 domain」「已调用 usecase 仍 import audit」「调用 `withAudit` / `withTransaction` / `withIdempotency`」。规则是文件级，因此路由要按资源拆分。

## 新增领域（domains/*）

固定三文件，职责严格分离：

| 文件       | 职责                             | 约束                                                                                                                    |
| ---------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| model.ts   | TypeBox schema，从 DB 派生白名单 | 字段约束集中在 `packages/database/src/model.ts`；响应/入参一律 `Type.Pick`/`Type.Object`，由 `model.test.ts` 锁字段集合 |
| service.ts | 纯业务函数                       | 不 import Elysia/session/http；依赖以参数注入（`client: DbClient`）；失败 `err('CODE')`，成功 `ok(data)`                |
| index.ts   | 对外出口，只导出函数与类型       | 不暴露内部实现                                                                                                          |

**表访问**（ESLint 强制）：只读写本域的表（写：`table-ownership`；读：`cross-domain-read`）。apps 层禁止引用任何表；跨域编排一律进 `usecases/`。

**失败的表达**（`invariant-throw/no-bare-throw` 强制，env.ts 豁免）：

| 形态                                | 场景                                  |
| ----------------------------------- | ------------------------------------- |
| `err('CODE')`                       | 无 payload 的普通业务失败             |
| `err({ code: 'CODE', ...payload })` | 需要结构化 payload，且只需判别 `code` |
| `DomainError` 子类                  | 需要 `instanceof` / 栈追踪 / 错误行为 |
| `throw new InvariantViolation(...)` | 数据不一致/程序 bug：回滚、落 500     |
| env.ts 内 `throw new Error`         | 环境配置错误：启动即失败              |

`DomainError` 子类约定：

- 定义在所属 domain 的 `service.ts`，从 `index.ts` 导出；app 从 domain 包导入，禁止重复定义。
- 必须实现 `toJSON()`，把额外字段一起序列化（`withTransaction` abort 信息与日志依赖它）。
- 仅用于进程内 `Result` 流；跨 outbox/队列/进程边界必须传普通数据（code + payload），不能依赖 `instanceof`。
- 控制器先用 `instanceof` 收窄，再对剩余字符串错误 `switch` 穷举。

错误码格式为 SCREAMING_SNAKE（`^[A-Z][A-Z0-9_]*$`，`error-code/screaming-snake`）。每个域/用例在 `service.ts` 顶部定义错误联合类型，控制器必须穷举映射，因此**新增错误码 = 编译错误**。

## 新增用例（usecases/*）

跨域编排放这里，与 domain 相同的三文件结构（`pnpm gen usecase <name>` 生成骨架）。需要原子性时用 `withTransaction(client, fn)`（`@yongstack/database`）包住多个 domain 调用；回调内 `return err('CODE')` 会自动回滚整个事务（helper 内部转抛 abort 再还原为 err），DB 异常同理。域/用例内禁止直接调用 `.transaction(`（ESLint 强制）。

**幂等**：`withIdempotency`（`@yongstack/idempotency`）为单事务语义——占位、业务写、结果回填同事务提交。幂等边界属于 usecase（apps 内调用会被 lint 拦截），控制器只透传 `Idempotency-Key` 头：

```ts
// usecases/account：幂等包装与业务编排在一起, 无 key 时退化为普通请求
export async function requestPasswordResetWithIdempotency(
  email: string,
  client: DbClient,
  opts: { locale?: string; idempotencyKey?: string } = {},
): Promise<Result<void, ForgotPasswordError>> {
  if (opts.idempotencyKey === undefined || opts.idempotencyKey.length === 0) {
    await requestPasswordReset(email, client, { locale: opts.locale })
    return ok(undefined)
  }
  const result = await withIdempotency(
    {
      scope: 'auth.forgot-password',
      key: opts.idempotencyKey,
      requestHash: hashIdempotencyRequest({ email }),
    },
    client,
    async (tx) => {
      await requestPasswordReset(email, tx, { locale: opts.locale }) // 只写 DB，外部副作用走 outbox
      return { statusCode: 202, body: {} }
    },
  )
  if (result.isErr()) return err(result.error)
  return ok(undefined)
}
```

```ts
// apps/app-api/src/routes/user.ts：控制器只透传 key 头
const result = await requestPasswordResetWithIdempotency(body.email, db, {
  locale,
  ...(headers['idempotency-key'] === undefined
    ? {}
    : { idempotencyKey: headers['idempotency-key'] }),
})
```

- 崩溃即整体回滚，重试是干净的重新执行；重放返回缓存响应。
- 并发请求在 `(scope, key)` 唯一索引上短暂阻塞后拿到缓存结果。
- handler 约束：只写 DB；业务校验尽量放在进入幂等区之前。
- TTL 说明：记录写入时带 24h `expiresAt`，但当前冲突查询不按 `expiresAt` 拒绝；物理清理按 `RETENTION_IDEMPOTENCY_DAYS`（默认 7 天）删除已过期记录。也就是说同一 `(scope, key)` 的实际幂等窗口约为 TTL + 保留期；当前仅 `forgot-password` 使用，重放返回 202 无副作用，若未来需要严格 TTL 过期语义再改 helper。

## 新增路由（apps/*/src/routes/）

控制器 = Elysia 实例，职责是 HTTP 协议映射 + 校验 + 错误码→状态码。每个路由文件导出工厂 `createXxxRoutes(plugins)`，按需 `.use()` 插件：

```ts
export function createRoleRoutes(plugins: AdminPlugins) {
  return new Elysia({ name: 'role-admin', prefix: '/admin' })
    .use(plugins.dbPlugin)
    .use(plugins.sessionPlugin)
    .get('/', ({ db }) => listRoles(db), { isAdmin: true })
}
```

规范：

- 用 `result.match()` 消费 `Result`；错误分支 `switch` 穷举 + `default: assertNever(e)`。
- 自定义 `DomainError` 子类用 `instanceof` 收窄，剩余字符串错误继续 `switch` + `assertNever`（参考 `apps/admin-api/src/routes/role.ts` 的 `mapError`）。
- 429 需要等待时间时，响应体带 `retryAfterSeconds` 并设置 `Retry-After` 头，schema 用 `RateLimitErrorResponse`。
- 响应 schema 必须显式声明且默认白名单：`Type.Pick(table.select.x, [...])` 列出可暴露字段。禁止整行派生（`= table.select.x`）与 `Type.Omit(...)` 黑名单。Elysia 按 response schema 序列化，未列出的字段不会出现在 JSON；新增表字段默认不可见，要暴露必须改 schema 并同步 `model.test.ts`。
- 入参同样显式 `Type.Object({...})`，不从 `table.insert.*` 派生/排除；复用 `emailSchema`/`phoneSchema` 等 transform，手写 `Type.String({ format: 'email' })` 会丢掉 `toLowerCase`/`trim`。
- 同一张表按「信任边界 + 消费场景」拆 schema（self vs admin、list vs detail）；任意形状的 jsonb（`diff`/`payload`/`metadata`）默认不进列表契约。
- 会话签发经 `startSession`（`@yongstack/session`，基础设施）；登录/注册的 DB 编排在 `usecases/auth`，控制器只做映射。cookie 按应用隔离：app 为 `yongstack_session`，admin 为 `yongstack_admin_session`。
- 认证用 `isAuth` / `isAdmin` macro；授权只查**权限码**（`hasPermission`），不查角色码。`admin:access` 只代表「能进后台」，不是数据面授权。权限码带 `:any` = 跨用户作用域；不带 = 自有资源，由 owner 隐式授权。`packages/session` 只导出 `hasPermission`。
- 前置守卫（不消费 ok 值的 isErr 检查）可保留 `if (x.isErr()) return status(...)`。

## 装配与 DI

依赖单向流入，测试可注入：

```text
createEnv() → createDeps(env) → buildApp(options) → createPlugins(options) → routes
```

- app 不读 `process.env`：env.ts 集中校验；deps/plugins 只消费注入值。
- `buildApp(options)` 与 `import.meta.main` 分离：生产入口构造 deps，测试直接注入 test 依赖（db/redis/secret），测试文件零 env 依赖。
- 路由工厂的插件参数类型：`Omit<AppOptions, 'corsOrigin'>`。

### 会话权限快照

- 会话在 Redis 中保存 `roles` / `permissions` 快照，TTL 24h；`isAdmin` / `hasPermission` 只读这份快照。
- Redis 不可用时 session 读取失败按未登录处理（fail-closed），不会放行旧权限。
- 角色/权限/用户状态/密码变更在 DB 提交后由 apps 撤销相关会话；这是提交后的外部副作用，失败时由接口报错并允许重试。极端情况下（提交后恰好 Redis 故障或进程崩溃），旧会话可能存活到 TTL 过期或用户访问 `/auth/me` 刷新权限快照。
- 单机单副本模板接受这一取舍：不维护额外的权限版本号/每请求校验。若将来多副本部署或安全要求提高，再引入版本化权限缓存作为触发条件。

## 后台准入与自定义角色

- 后台登录与 `isAdmin` 守卫看 **`admin:access` 权限**，不看角色码；拥有该权限的自定义角色也能登录管理端。
- `admin` / `member` 是系统角色：不可删除、不可改 code、不可直接编辑；需要调整时在角色页「复制为自定义角色」，再勾选 `admin:access` + 细粒度权限。
- 新增默认权限码：改 `domains/rbac/src/defaults.ts`，部署时执行 `pnpm db:rbac-sync`（生产 `migrate` 服务自动执行）。
- `ensureRbacDefaults` 是非破坏性同步：只补缺失权限，不删除自定义添加的权限；默认角色权限视为「最低集合」。

## 队列

- 队列名 / job 名 / payload 类型定义在领域内 `jobs.ts`（纯契约，零依赖）。
- handler 只消费纯数据 `(data, logger)`，放在领域内。
- BullMQ 适配（createWorker/createDispatcher/Redis 连接）在 `apps/worker`；消费者在 `registry.ts` 注册；生产方在 app 侧 `createQueue`。
- 跨域副作用优先写 outbox 事件（与业务写入同事务），由 worker 异步投递；事件→通知渠道的映射放 `usecases/notifications`，模板与发送放 `apps/worker`。
- outbox 的 `delivered` 表示事件已成功转交给 BullMQ（入队），不等价于最终发送成功：后续重试由队列负责，失败任务可在管理端队列页查看。`resetStaleProcessing` 复位遗留 `processing` 事件时会递增 `attempts`，达到上限转 `failed`；Redis 持久化与失败队列监控是投递保证的一部分，需要端到端确认时再扩展 consumer ack/对账。
- 事件语义为 at-least-once：下游需幂等（邮件用确定性 jobId 去重）。
- 管理端队列详情会对 `data` / `opts` / `returnvalue` 中的敏感键与 URL token 做脱敏；`queues:read` / `queues:write` 仍是高信任运维权限，不应对不可信角色开放。

## 限流

- 认证接口用 `plugins.authRateLimit`（按 IP），业务写接口用 `plugins.apiRateLimit`（登录用户按 `userId`，未登录回退 IP）。强制要求覆盖认证、昂贵或敏感写接口；低风险自助写接口（如改资料、会话管理）按需配置，不要求所有写路由都加限流。
- 只允许**路由级** `rateLimit` 宏，不要配置 nazli 顶层 `limit/window`：顶层规则会生成全局 onRequest 计数，可能误伤所有接口。
- 限流必须 `.use()` 在 session 插件之后，才能按 `userId` 计数。
- 上限来自 env `AUTH_RATE_LIMIT_PER_MINUTE` / `API_RATE_LIMIT_PER_MINUTE`。

```ts
return new Elysia({ name: 'x' })
  .use(plugins.sessionPlugin)
  .use(plugins.apiRateLimit)
  .post('/x', handler, {
    isAuth: true,
    rateLimit: { limit: plugins.apiRateLimitPerMinute, window: '60s' },
  })
```

## 数据库变更

1. 修改 `packages/database/src/schema/*.ts`。
2. `pnpm --filter @yongstack/database db:generate`。
3. 检查生成的 SQL 并提交到 `packages/database/src/migrations/`（CI 会在真实 PG 重放）。

## 常用命令

```bash
pnpm dev                        # 全部服务 watch（自动迁移）
pnpm routes                     # 生成 web 路由树（未提交，随后续任务自动生成）
pnpm build                      # 构建 web 产物（TS 包直接以源码运行）
pnpm format                     # Prettier 写入
pnpm clean                      # 清理 dist / .turbo / 覆盖率与测试报告等生成物
pnpm gen domain|usecase <name>  # 生成骨架
pnpm e2e                        # Playwright 关键流程
pnpm db:migrate                 # 执行数据库迁移（源码运行时迁移器）
pnpm db:seed                    # 同步管理员与 RBAC 默认值
pnpm db:rbac-sync               # 只同步默认角色/权限
```

## 质量门禁

| 命令                | 作用                                              | 依赖             |
| ------------------- | ------------------------------------------------- | ---------------- |
| `pnpm lint`         | ESLint（含分层与架构规则）                        | 无               |
| `pnpm format:check` | Prettier 校验                                     | 无               |
| `pnpm typecheck`    | 全仓类型检查 + scripts                            | 无               |
| `pnpm test:rules`   | ESLint 自定义规则 RuleTester                      | 无               |
| `pnpm test`         | 自定义 ESLint 规则 + 纯规则 + 集成 + 路由契约测试 | PostgreSQL/Redis |
| `pnpm i18n:check`   | 漏译 / 陈旧 key                                   | 无               |
| `pnpm knip`         | 未使用依赖/导出                                   | 无               |
| `pnpm config:check` | 生产部署配置不变量                                | 无               |
| `pnpm verify`       | 以上全部无服务依赖门禁 + `pnpm build`             | 无               |

- pre-commit 对暂存文件执行 Prettier + ESLint，并执行 `i18n:check`；pre-push 执行 `typecheck` + `test:rules`；commit-msg 校验 Conventional Commits。
- 自定义 ESLint 规则在 `eslint-rules/`，新增/修改必须配 RuleTester 测试（`eslint-rules/*.test.js`）。
- `ponytail:` 开头的注释 = 已知技术债（含背景与解决方向），新债沿用该标记并登记 `docs/tech-debt.md`。
- lint 是护栏不是保证：已知绕过路径与人工检查点见 `docs/architecture-constraints.md`。
- 编辑器：Zed 配置在 `.zed/settings.json`（Prettier 保存格式化；ESLint 扩展获得诊断）。
- CI 执行上述门禁 + 真实 Postgres 迁移重放 + e2e + Docker 镜像构建；部署见 `docs/deploy.md`。

## 相关文档

- [文档中心](docs/README.md)
- [测试分层](docs/testing.md)
- [用户可见文案 i18n](docs/i18n.md)
- [架构约束与绕过路径](docs/architecture-constraints.md)
- [新增业务域教程](docs/extending.md)
