# AGENTS.md

本文件是给编码 agent 的**不可协商**架构契约。改代码前先读这里；人类开发指南见 `docs/README.md`，细节见 `CONTRIBUTE.md` 与 `docs/architecture-constraints.md`。

## 分层与依赖方向

```
apps/       装配 + HTTP 映射 + cookie/session 等基础设施副作用（不含领域编排）
usecases/   跨域编排；外部副作用只经本层端口接口
domains/    单域业务；只读写本域的表
packages/   shared / persistence / infrastructure
```

- `domains/*` 只能依赖 `@yongstack/database`、`@yongstack/shared`、`@yongstack/testkit`。
- `usecases/*` 不能 import `@yongstack/{session,queue,redis,http,storage,mailer,sms,observability}`（含 `import type`）。
- usecase 之间目前禁止互相 import；无环 `usecase → usecase` 是 ADR 0001 的 Deferred 目标。
- 只有 `apps/*` 能做基础设施接线（cookie、Redis、BullMQ、S3）。

## 路由层的编排规则（方案 A）

`apps/*/src/**`（worker 除外）是表现层。**一个 handler / 一个文件最多调用一个 domain 模块**。

出现以下任一情况，必须写 usecase：

1. 引用 **2 个及以上** domain 包（`@yongstack/audit` 也算一个 domain）。
2. 使用 `withAudit` / `recordAudit`（审计 + 业务写必须在同一个 usecase 事务里）。
3. 使用 `withTransaction`。
4. 需要“先查 A，再用 A 的结果查/写 B”。
5. 需要把多个 domain 的数据拼成响应（read model）。

允许留在 controller 的：

- 鉴权（`isAuth` / `isAdmin` / 权限码检查）。
- 参数校验、`Result` → HTTP 状态码、`assertNever`。
- cookie / session 签发与撤销（session 是 infra，不是 domain）。
- 单 domain 单次调用，例如 `GET /admin/roles` → `listRoles(db)`。

### 不要新建 usecase 包来包一个 endpoint

优先往已有的 `usecases/<name>` 加函数（如 `account`、`admin-users`）。
只有出现**新的业务边界**（新表归属、独立生命周期、会被其它 usecase 复用）才新建包。

### 参考实现

- 跨域读模型：`usecases/admin-users/src/service.ts` 的 `getAdminProfile` / `getUserWithRoles`。
- 业务写 + 审计：`usecases/admin-users/src/service.ts` 的 `updateUserAccessWithAudit`。
- 跨域审计 + 运维动作：`usecases/admin-outbox/src/service.ts`。
- 薄 controller：`apps/admin-api/src/routes/role.ts`、`apps/app-api/src/routes/me.ts`。

## 关键禁令

- 不要在 `apps/*/src/**`（worker 除外）里 import 两个 domain（lint 会报 `apps-orchestration/no-cross-domain`）。
- 不要在路由里直接引用数据表（`schema.*`）；写表只能经 domain/usecase。
- 不要在 domain/usecase 里直接调用 `.transaction(`；用 `withTransaction`。
- 用户可见的服务端文案必须走 `i18n('英文源串')`，然后执行 `pnpm i18n:extract`。
- 响应 schema 必须显式白名单（`Type.Pick`），新增字段要同步 `model.test.ts`。
- 业务失败用 `err('CODE')`；程序 bug 用 `InvariantViolation`；不要裸 `throw`。

## 改动后的必跑命令

```bash
pnpm verify         # 无服务依赖的全部门禁（lint/format/规则测试/typecheck/build/i18n/knip/config）
pnpm test           # 需要本地 postgres + redis
# 按改动范围也可单独运行：pnpm lint / pnpm typecheck / pnpm test:rules / pnpm i18n:check / pnpm knip
```

CI 会执行以上门禁。lint 报错信息里已经写明修复位置，按提示改，不要用注释绕过。
已知规则绕过路径与人工检查点见 `docs/architecture-constraints.md`。

## 遇到不确定的边界

按“**谁拥有数据，谁做决策**”判断：

- 单域决策 → domain。
- 跨域决策/顺序/事务 → usecase。
- HTTP、cookie、连接、队列句柄 → apps。

不要为了“少建文件”把跨域逻辑塞回 controller；也不要为了“分层好看”给纯读接口套空 usecase。
