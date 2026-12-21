# 扩展业务领域

从零新增一个业务域的步骤。分层约束与错误处理细节见 [CONTRIBUTE.md](../CONTRIBUTE.md)。

## 1. 生成骨架

```bash
pnpm gen domain billing            # 领域
pnpm gen usecase billing-checkout  # 跨域用例
pnpm gen domain billing --dry-run  # 预览不落盘
```

生成内容（domain 与 usecase 结构相同；domain 生成在 `domains/<name>/`，usecase 生成在 `usecases/<name>/`）：

```text
domains/billing/
  package.json
  tsconfig.json
  src/model.ts
  src/service.ts
  src/index.ts
  src/service.test.ts
```

```bash
pnpm install
pnpm --filter @yongstack/billing typecheck
```

然后替换 `model.ts` / `service.ts` 中的 placeholder，补真实业务逻辑与测试。

## 2. 数据库表与迁移

1. 在 `packages/database/src/schema/<领域>/` 添加表定义。
2. 在 `packages/database/src/schema/index.ts` 导出表。
3. 如需 API 契约，在 `packages/database/src/model.ts` 的 `table.select/insert/update` 中注册。
4. 生成并执行迁移：

```bash
pnpm --filter @yongstack/database db:generate
pnpm db:migrate
```

检查生成的 SQL 并提交到 `packages/database/src/migrations/`。

## 3. 测试工厂

`@yongstack/testkit` 提供通用测试数据：

```ts
import { createAdmin, createAuditLog, createFile, createUser } from '@yongstack/testkit'

const { user, password } = await createUser(db)
const { user: admin } = await createAdmin(db)
const file = await createFile(db, { ownerId: user.id })
const log = await createAuditLog(db, { actorId: admin.id })
```

`createUser` 默认密码 `password123`、默认角色 `member`；`createAdmin` 角色 `admin`。

## 4. 通用后台组件

`@yongstack/ui` 提供 `PageHeader`、`EmptyState` 布局组件，以及 `components/*` 下的 shadcn/ui 基础组件（`button`、`card`、`dialog`、`table` 等）：

```tsx
import { EmptyState, PageHeader } from '@yongstack/ui'
import { Button } from '@yongstack/ui/components/button'
```

Tailwind 已在 `packages/ui/src/styles/globals.css` 通过 `@source` 扫描 apps 与 UI 包源码。

## 5. 扩展检查清单

- [ ] `pnpm gen domain <name>` 生成骨架并补全实现
- [ ] 表定义 + 迁移生成并提交
- [ ] `service.ts` 返回 `Result`，错误码 SCREAMING_SNAKE
- [ ] 需要 payload 的错误用对象错误或 `DomainError` 子类；子类实现 `toJSON()`
- [ ] 路由错误映射穷举 + `assertNever`（`DomainError` 子类用 `instanceof` 收窄）
- [ ] 响应/入参 schema 使用 `Type.Pick` / `Type.Object` 白名单
- [ ] 用户可见文案使用 `i18n(...)`，执行 `pnpm i18n:extract` 并补 `zh-CN.json`
- [ ] 写域测试与接口测试（分层见 [testing.md](testing.md)）
- [ ] 新增管理端权限码时更新 `domains/rbac/src/defaults.ts`，部署时执行 `db:rbac-sync`
- [ ] 涉及管理端操作时记录审计日志
- [ ] 涉及重复提交的写接口考虑 `withIdempotency`
- [ ] 通过质量门禁（命令见 [CONTRIBUTE.md](../CONTRIBUTE.md#质量门禁)）

## 相关文档

- [CONTRIBUTE.md](../CONTRIBUTE.md)
- [testing.md](testing.md)
- [i18n.md](i18n.md)
