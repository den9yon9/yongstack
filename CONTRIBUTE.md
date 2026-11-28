# CONTRIBUTE.md

面向新开发者的上手文档：分层 → 开发模式 → 动手写。所有代码都应遵循下文模式；
如发现文档与代码不一致，以代码为准并修正本文档。

## 技术栈

pnpm + Turborepo Monorepo、Bun 运行时

- Web：ElysiaJS（类型安全、插件化）
- ORM：Drizzle + postgres.js；DB 与 API 契约单一来源（TypeBox / drizzle-typebox）
- 队列：BullMQ（Redis）；会话：Redis 会话 + 签名 Cookie；错误：neverthrow Result
- 工具：ESLint（含 eslint-plugin-boundaries 分层校验）、Prettier、lefthook、commitlint

## 分层架构

目录即分层，依赖方向为“由外向内”，由 eslint-plugin-boundaries（值导入）+ `type-boundaries/no-infra-type-import`（type 导入）双重强制（单向无环）：

```
apps/       composition root + presentation   最外层, 可依赖一切(装配/HTTP 映射/cookie 与 session 签发, 不含业务编排)
usecases/*  编排层        可依赖 domains/persistence/shared; 外部副作用只经本层定义的端口接口
domains/*   业务模块      按表归属划分, 事务脚本风格; 可依赖 persistence/shared, 纯决策放 rules.ts
packages/   shared / persistence( database/testkit ) / infrastructure
            (session|queue|redis|http|storage|mailer|sms|observability 属 infrastructure, 只有 apps 可引用)
```

- **apps 是最外层（组装根），usecase 不是**：依赖由 apps 单向流入内核；cookie 签发、限流、
  openapi、监控装配都在 apps, 内核不知道 HTTP/Redis 的存在
- **domain 之间禁止互调；usecase 之间也禁止互相 import**；只有被 apps 装配
- **端口（依赖倒置）**：usecase 需要投递队列、对象存储等外部能力时, 在 usecase 内定义
  最小端口接口并接收实现, 不 import 任何 `infrastructure` 包（含 `import type`）。
  例：`usecases/notifications` 的 `EmailJobQueue`, 由 apps/worker 传入 BullMQ Queue
- **务实例外**：`DbClient`(Drizzle) 视为下层数据访问, 允许 domain/usecase 直接使用——
  这是数据存储耦合与外部系统耦合的明确分界, 也是本模板“事务脚本”风格的取舍
- `eden-client` 提供两端共用的 treaty 类型工具
- 新增/改名 domain 或 usecase 无需改 eslint 配置（pattern 是目录通配）

## 快速上手

```bash
pnpm bootstrap   # 首次：装依赖、生成 .env、起基础设施、建 bucket、迁移
pnpm dev         # 自动迁移 + 全部服务 watch
```

- 需要 Docker；没有 Docker 或使用 R2/COS 时见 [docs/onboarding.md](docs/onboarding.md)
- 只检查环境：`pnpm bootstrap:check`

- 接口文档：http://localhost:3000/docs（app）、http://localhost:3001/docs（admin）
- `pnpm test` 需要本地 postgres + redis；测试库/Redis 配置在 `.env` 的 `TESTING_*`
- 常用命令：`bootstrap` / `bootstrap:check` / `typecheck` / `lint` / `format` / `check` / `build` / `clean` / `test`

## 开发模式

### 1. 新增领域（domains/*）

固定三文件结构，职责严格分离：

| 文件       | 职责                             | 约束                                                                                                                  |
| ---------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| model.ts   | TypeBox schema，从 DB 派生白名单 | 字段约束集中在 packages/database/src/model.ts；响应/入参一律 `Type.Pick`/`Type.Object`，由 `model.test.ts` 锁字段集合 |
| service.ts | 纯业务函数                       | 不 import Elysia/session/http；依赖以参数注入（client: DbClient）；失败 `err('CODE')`，成功 `ok(data)`                |
| index.ts   | 对外出口，只导出函数与类型       | 不暴露内部实现                                                                                                        |

**表访问**（ESLint 强制）：只许读写本域的表（写：`table-ownership`；读：`cross-domain-read`）。
apps 层禁止引用任何表；跨域编排一律进 `usecases/`（详见 §4.2）。

**错误码约定**：默认错误就是大写字符串 `err('CODE')`（字符串字面量推断不拓宽，零仪式）。
需要结构化 payload 时用对象 `err({ code: 'CODE', ...payload })`；需要 `instanceof`、
栈追踪或统一错误行为时，使用 `DomainError` 子类（`@yongstack/shared`）。

| 形态                                | 使用场景                              |
| ----------------------------------- | ------------------------------------- |
| `err('CODE')`                       | 无 payload 的普通业务失败             |
| `err({ code: 'CODE', ...payload })` | 需要结构化 payload，且只需判别 `code` |
| `DomainError` 子类                  | 需要 `instanceof` / 栈追踪 / 错误行为 |

`DomainError` 子类约定：

- 定义在所属 domain 的 `service.ts`，从 domain `index.ts` 导出；app 从 domain 包导入，禁止重复定义。
- 子类必须实现 `toJSON()`，把额外字段一起序列化（`withTransaction` abort 信息与日志依赖它）。
- 仅用于进程内 `Result` 流；跨 outbox / 队列 / 进程边界必须传普通数据（code + payload），
  不能依赖 `instanceof`。
- 控制器先用 `instanceof` 收窄，再对剩余字符串错误 `switch` 穷举。

每个域/用例在 service.ts 顶部定义自己的错误联合类型。控制器必须穷举映射（见 §3），
因此**新增错误码 = 编译错误**，强制在任何入口处补映射，杜绝静默漏处理。

**失败的三种表达**（ESLint `invariant-throw/no-bare-throw` 强制，env.ts 豁免）：

- 业务失败 → `return err('CODE')` / `err({ code, ...payload })` / `err(new DomainError(...))`：
  进错误契约，调用方穷举处理
- 不该发生的失败（数据不一致/程序 bug）→
  `throw new InvariantViolation(msg, { cause })`（`@yongstack/shared`）：触发回滚、
  落 500，name 可监控告警；与 `assertNever` 同族（编译期/运行时两种"不可能"）
- 环境配置错误 → env.ts 内 fail-fast `throw new Error`（启动即失败）

### 2. 新增用例（usecases/*）

跨域编排放这里，与 domain 同样的三文件结构（可用 `pnpm gen usecase <name>` 生成骨架）。
优先往已有用例加函数；只有新的业务边界才新建包。需要原子性时用
`withTransaction(client, fn)`（@yongstack/database）包住多个 domain 调用；
回调内 `return err('CODE')` 会自动回滚整个事务（helper 内部转抛 abort 再还原为 err），
DB 异常同理。域/用例内禁止直接调用 `.transaction(`（ESLint 强制）。

**幂等**：`withIdempotency`（@yongstack/idempotency）为单事务语义——占位、业务写、
结果回填同事务提交：

```ts
const result = await withIdempotency({ scope, key, requestHash }, db, async (tx) => {
  await requestPasswordReset(email, tx, { locale }) // 只写 DB, 外部副作用走 outbox
  return { statusCode: 202, body: {} }
})
```

- 崩溃即整体回滚, 重试是干净的重新执行; 重放返回缓存响应
- 并发请求在 `(scope, key)` 唯一索引上短暂阻塞后拿到缓存结果（不再 409 快速失败）
- handler 约束：只写 DB；业务校验尽量放在进入幂等区之前

### 3. 新增路由（apps/*/src/routes/）

控制器 = Elysia 实例，职责：HTTP 协议映射 + 校验 + 错误码→状态码。
每个路由文件导出工厂 `createXxxRoutes(plugins)`，接收插件实例按需 `.use()`：

```ts
export function createOrderRoutes(plugins: AppPlugins) {
  return new Elysia({ name: 'order-app' })
    .use(plugins.dbPlugin)
    .use(plugins.sessionPlugin)
    .post(
      '/orders',
      async ({ body, session, db }) => {
        const result = await checkout({ ...body, userId: session.userId }, db)
        return result.match(
          (order) => status(201, order),
          (e) => {
            switch (e) {
              case 'SKU_NOT_FOUND':
                return status(404, { error: e, message: 'SKU not found' })
              case 'INSUFFICIENT_STOCK':
                return status(409, { error: e, message: 'Insufficient stock' })
              default:
                return assertNever(e)
            }
          },
        )
      },
      {
        isAuth: true,
        body: CreateOrderInputSchema,
        response: { 200: OrderResponseSchema, 404: ErrorResponse },
        detail: { tags: ['Orders'] },
      },
    )
}
```

规范：

- 用 `result.match()` 消费 Result；错误分支 switch 穷举 + `default: assertNever(e)`
- 自定义 `DomainError` 子类用 `instanceof` 收窄，剩余字符串错误继续 `switch` + `assertNever`：

  ```ts
  if (result.error instanceof CodeRequestedTooSoonError) {
    set.headers['retry-after'] = String(result.error.retryAfterSeconds)
    return status(429, {
      error: result.error.code,
      message: i18n('Please wait {seconds} seconds before requesting another code', {
        seconds: String(result.error.retryAfterSeconds),
      }),
      retryAfterSeconds: result.error.retryAfterSeconds,
    })
  }
  switch (result.error) {
    case 'CODE_RATE_LIMITED':
      return status(429, { error: result.error, message: i18n('Too many requests') })
    default:
      return assertNever(result.error)
  }
  ```

- 429 需要等待时间时，响应体带 `retryAfterSeconds`，并设置 `Retry-After` 响应头；
  对应响应 schema 使用 `RateLimitErrorResponse`。
- 错误码格式为 SCREAMING_SNAKE（`^[A-Z][A-Z0-9_]*$`），ESLint 强制
  （`error-code/screaming-snake`，作用于 domains/usecases）
- 响应 schema 必须显式声明（`response: {...}`）且默认白名单：
  `Type.Pick(table.select.x, [...])` 显式列出可暴露字段。禁止整行派生
  （`= table.select.x`）与 `Type.Omit(...)` 黑名单。Elysia 按 response schema 序列化，
  schema 就是线上契约：没列出的字段不会出现在 JSON 里；新增表字段默认不可见，
  要暴露必须改 schema 并同步 `model.test.ts`。
- 入参同理：显式 `Type.Object({...})`，不从 `table.insert.*` 派生/排除；共享 transform
  （`emailSchema`/`phoneSchema`）必须复用，手写 `Type.String({ format: 'email' })`
  会丢掉 `toLowerCase`/`trim` 的 Decode 变换。
- 同一张表按“信任边界 + 消费场景”拆 schema（self vs admin、list vs detail），不要让一个
  schema 同时服务两类调用方。任意形状的 jsonb（`diff`/`payload`/`metadata`）默认不进列表契约。
- 会话签发经 `startSession`（@yongstack/session, 基础设施）；登录/注册的 DB 编排
  （校验/验证策略/角色权限/最近登录/审计）在 `usecases/auth`, 控制器只做映射
- 认证用 `isAuth` / `isAdmin` macro（packages/session 提供）
- 授权只查**权限码**（`hasPermission`），不查角色码；角色只是权限的集合。
  - 权限码带 `:any` = 跨用户作用域（如 `files:read:any`）；不带 = 自有资源，
    由 owner **隐式**授权，不需要权限码。
  - `admin:access` 只代表"能进后台"，**不是**数据面授权；不要再写按角色码的旁路。
  - `packages/session` 只导出 `hasPermission`，不提供角色判定函数。
- 前置守卫（不消费 ok 值的 isErr 检查）可保留 `if (x.isErr()) return status(...)` 形式

### 4. 装配与 DI

依赖单向流入，测试可注入：

```
createEnv() → createDeps(env) → buildApp(options) → createPlugins(options) → routes
```

- app 不读 `process.env`：env.ts 集中校验；deps/plugins 只消费注入值，无全局常量
- `buildApp(options)` 与 `import.meta.main` 分离：生产入口构造 deps，
  测试直接注入 test 依赖（db/redis/secret），测试文件零 env 依赖
- 路由工厂的插件参数类型：`Omit<AppOptions, 'corsOrigin'>`

### 4.1 后台准入与自定义角色

- 后台登录与 `isAdmin` 守卫看 **`admin:access` 权限**，不看角色码；拥有该权限的自定义角色也能登录管理端。
- `admin` / `member` 是系统角色：不可删除、不可改 code、不可直接编辑；需要调整时在角色页「复制为自定义角色」，再勾选 `admin:access` + 细粒度权限。
- 新增默认权限码：改 `domains/rbac/src/defaults.ts`，部署时执行 `pnpm db:rbac-sync`（生产 `migrate` 服务会自动执行）。
- `ensureRbacDefaults` 是非破坏性同步：只补缺失权限，不删除自定义添加的权限；默认角色权限视为“最低集合”。

### 4.2 路由层：单域直调 vs usecase（方案 A）

控制器只做“一次应用操作 + 协议映射”。判断标准是**这次请求里出现了几个 domain**：

| 场景                                       | 放哪                | 例                                                         |
| ------------------------------------------ | ------------------- | ---------------------------------------------------------- |
| 0 个 domain（纯 HTTP/基础设施）            | `apps`              | logout、会话列表、健康检查                                 |
| 1 个 domain，单次调用，无审计/事务         | `apps` 可直接调     | `GET /admin/roles` → `listRoles(db)`；`GET /files/:id`     |
| 1 个 domain + `withAudit` / `recordAudit`  | `usecases`          | `PUT /admin/settings`、`PATCH /admin/users/:id`            |
| ≥2 个 domain                               | `usecases`          | `/auth/me`（user + rbac）、`/auth/me` admin（user + rbac） |
| 先查 A，再用 A 的结果查/写 B               | `usecases`          | 登录：user + rbac + outbox + audit                         |
| 多个 domain 的数据拼成响应（read model）   | `usecases`          | `getSelfProfile`、`getAdminProfile`                        |
| 外部副作用（短信/队列/存储）由业务决策触发 | `usecases` 定义端口 | `EmailJobQueue`、`MediaStorage`；apps 注入实现             |

**审计算一个 domain**：`withAudit` 是“业务写 + audit 写”的同事务组合，必须放进 usecase。
只有纯基础设施运维（如队列 job 重试/删除）允许在 `apps/admin-api/src/routes/queue.ts` 里
调用 `recordAudit`，因为它没有业务 domain 参与；该例外不要扩散到业务路由。

**usecase 是函数，不是“一个接口一个包”**：优先往已有包加函数（`account`、`admin-users`、`admin-roles`）；
只有新的业务边界（新表归属、独立生命周期、会被其它 usecase 复用）才新建 `usecases/<name>`。

改造示例：

```ts
// 错误: controller 里拼 user + rbac
const user = await getUserById(session.userId, db)
const access = await getUserAccess(session.userId, db)
return { ...user, ...access }

// 正确: usecases/account/src/service.ts
export async function getSelfProfile(userId: string, client: DbClient) {
  const user = await getUserById(userId, client)
  if (user.isErr()) return err(user.error)
  const access = await getUserAccess(userId, client)
  return ok({ ...user.value, ...access })
}

// 正确: controller 只映射
const result = await getSelfProfile(session.userId, db)
if (result.isErr()) return mapError(result.error, i18n)
return result.value
```

**强制手段**：`eslint-rules/apps-orchestration.js` 会在 `apps/*/src/**`（worker 除外）中拦截：

- 同一文件 value-import ≥2 个 domain 包（`@yongstack/audit` 也算）；
- 路由已调用 usecase 时仍 import `@yongstack/audit`；
- 调用 `withAudit` / `withTransaction`。

这是**文件级**规则，因此路由文件要按资源拆分（`auth.ts` / `me.ts` / `sessions.ts` / `password.ts`）。
已知绕过路径（动态 import、re-export、单文件多资源）见 `docs/architecture-constraints.md`。

### 5. 队列

- 队列名 / job 名 / payload 类型定义在领域内 `jobs.ts`（纯契约，零依赖）
- handler 只消费纯数据 `(data, logger)`，放在领域内
- BullMQ 适配（createWorker/createDispatcher/Redis 连接）在 apps/worker；
  消费者在 `registry.ts` 注册；生产方在 app 侧 `createQueue`
- 跨域副作用优先写 outbox 事件（与业务写入同事务），由 worker 异步投递；
  事件 → 通知渠道的映射放 `usecases/notifications`，模板与发送放 `apps/worker`
- 事件投递语义为 at-least-once：下游需幂等（邮件用确定性 jobId 去重）

### 5.1 限流

- 认证接口用 `plugins.authRateLimit`（按 IP），业务写接口用 `plugins.apiRateLimit`
  （登录用户按 `userId`，未登录回退 IP）
- 只允许**路由级** `rateLimit` 宏，不要配置 nazli 顶层 `limit/window`：
  顶层规则会生成全局 onRequest 计数，可能误伤所有接口
- 用法：

  ```ts
  return new Elysia({ name: 'x' })
    .use(plugins.sessionPlugin)
    .use(plugins.apiRateLimit)
    .post('/x', handler, {
      isAuth: true,
      rateLimit: { limit: plugins.apiRateLimitPerMinute, window: '60s' },
    })
  ```

- 限流必须 `.use()` 在 session 插件之后，才能按 `userId` 计数
- 上限来自 env `AUTH_RATE_LIMIT_PER_MINUTE` / `API_RATE_LIMIT_PER_MINUTE`

### 6. 数据库变更

1. 修改 `packages/database/src/schema/*.ts`
2. `pnpm --filter @yongstack/database db:generate`
3. 检查生成的 SQL 并提交到 `packages/database/src/migrations/`（CI 会在真实 PG 重放）

### 7. 用户可见文案 i18n

**口径**：只翻译**终端用户可见**的服务端文案（API 错误 `message` / 限流 429 / 会话守卫 / 通知邮件）。
面向开发者的一律不译：OpenAPI `summary`/`description`、Elysia 校验错误、日志。

**模型：标记 + 提取（gettext 式）**。用户可见文案必须用标记函数包裹：

- **标记**：`i18n('英文源串', params?)`。controller 经 `localePlugin` 的 `derive` 每请求注入
- **基础设施边界**（session 守卫、限流 429）用显式 `translate(locale, '源串')`
- **语言协商**：`X-Locale` / `?lang=` → `Accept-Language`（q 值）→ env `DEFAULT_LOCALE`
- **i18n 是呈现层职责**：domain/usecase 禁止 import `@yongstack/i18n`（eslint `i18n/no-core-import`）

catalog 自动生成/校验（`packages/i18n/src/catalog/{en,zh-CN}.json`，勿手改 en）：

```bash
pnpm i18n:extract   # 扫描标记, 生成 en.json + 合并 zh-CN.json(保留既有译文)
pnpm i18n:check     # 漏译/陈旧则退出 1 (pre-commit + CI 门禁)
```

新增/修改文案的流程：写标记（英文源串）→ `pnpm i18n:extract` → 在 `zh-CN.json` 补译文。

## 测试

测试分四层，边界与运行方式见 [docs/testing.md](docs/testing.md)：

- **纯规则**（`domains/*/src/rules.test.ts`、`packages/*/src/*.test.ts`）：零 DB/Redis，
  不设 `TESTING_*` 也能跑；时间/计数边界用固定 `now` 注入
- **domain/usecase 集成**：直连 `TESTING_DATABASE_URL` 测试库（prepareTestDb / resetDb / flushTestRedis）
- **app 路由级**（`apps/*/src/app.test.ts`）：`buildApp(createTestDeps(...))` 注入 test 依赖，Eden treaty 调接口
- **e2e**（`apps/e2e`）：Postgres + Redis + 对象存储 + 浏览器，只覆盖关键流程

不要用 mock DB 替换集成测试：SQL/事务/约束语义必须真库验证；要提速优先把决策抽到纯规则层。

Eden treaty 返回判别联合，断言用收窄而非可选链：

```ts
const res = await api.orders.post({ items: [...] }, { fetch: { headers: { cookie } } })
if (res.error !== null) throw res.error
expect(res.data.totalAmount).toBe('15.00')
```

## 质量与工具

- pre-commit 自动执行 Prettier + ESLint；commit-msg 校验 Conventional Commits
- 自定义 ESLint 规则在 `eslint-rules/`，新增/修改必须配 RuleTester 测试
  （`eslint-rules/*.test.js`）；本地与 CI 用 `pnpm test:rules` 跑
- `ponytail:` 开头的注释 = 已知技术债（含背景与解决方向），新债沿用该标记并登记 docs/tech-debt.md
- lint 是护栏不是保证：已知绕过路径与人工检查点见 [docs/architecture-constraints.md](docs/architecture-constraints.md)
- 编辑器：Zed 配置在 `.zed/settings.json`（Prettier 保存格式化；ESLint 扩展获得诊断）

## 上游依赖待验证（elysia 2.0 发布后）

elysia 2.0 已进入 beta（2026-08 时点 beta.4），eden 配套 2.x 未发版。
升级后逐项实测以下已知问题，确认修复后移除对应 workaround：

- **eden treaty PATCH body 坍缩为 never**：涉及动态段 `:id` 子路由 + PATCH 时可能需要 `as never`
- **exact-mirror Union 警告**：`warn: [exact-mirror] TypeBox's TypeCompiler is required to use Union`，
  属降级路径警告，不影响正确性

## CI / Docker

- GitHub Actions：ESLint + Prettier + i18n → typecheck → build → commitlint → 真实 Postgres 迁移重放 → e2e（含 SeaweedFS）→ Docker 镜像构建验证
- 镜像：根目录 Dockerfile，`--build-arg APP=<app 名>` 选择服务；docker compose 含 migrate 前置服务
- compose 容器内网互访用 `postgres:5432` / `redis-session:6379` / `redis-queue:6379`；若本地用非 compose 方式跑 PG，
  端口以 `.env` 的 `DATABASE_URL` 为准——两套环境不能共用同一份 `.env` 端口配置
