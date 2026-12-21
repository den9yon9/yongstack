# 测试分层与运行方式

目标：让「纯决策」跑得又快又稳，让真库测试只负责它擅长的 SQL/事务语义。

## 四层测试

| 层            | 依赖                             | 位置                                                              | 典型内容                                  |
| ------------- | -------------------------------- | ----------------------------------------------------------------- | ----------------------------------------- |
| 纯规则        | 无                               | `*/src/rules.test.ts`、`packages/*/src/*.test.ts`                 | 冷却/过期/限额、解绑条件、schemas、纯函数 |
| 领域/用例集成 | PostgreSQL（部分含 Redis）       | `domains/*/src/service.test.ts`、`usecases/*/src/service.test.ts` | SQL、事务、唯一约束、`SELECT FOR UPDATE`  |
| 路由契约      | PostgreSQL + Redis               | `apps/*-api/src/app.test.ts`                                      | 状态码、响应契约、权限、cookie            |
| e2e           | 全套（PG/Redis/对象存储/浏览器） | `apps/e2e/tests/*.spec.ts`                                        | 上传直传、登录流程、关键页面              |

**不要用 mock DB 替换第二/三层**：这些测试的价值就是验证真实 SQL 与事务语义。要提速，优先把「决策」抽到第一层（见 `domains/user/src/rules.ts`）。

## 运行

```bash
# 纯规则：不设置 TESTING_* 也能跑
cd domains/user && bun test src/rules.test.ts

# 全部测试：需要 postgres + redis（TESTING_* 见 .env.example）
pnpm test

# e2e：还需要对象存储与 Playwright
pnpm e2e
```

根命令 `pnpm test` 先跑自定义 ESLint 规则测试（`test:rules`），再执行 `turbo run test --concurrency=1`；每个包用 `bun --env-file=../../.env test --parallel=1`，所有包共享同一个 `TESTING_DATABASE_URL`（`beforeEach` 会 `TRUNCATE`）与 `TESTING_REDIS_URL`（`flushdb`）。

串行是刻意的：并行会互相清数据；当前全量测试在十几秒量级，串行更稳定、日志更可读。分片方案与触发条件见 [tech-debt.md](tech-debt.md)。

## 写新测试时怎么选层

- 有分支、有时间/计数边界、能纯函数化 → 第一层。
- 依赖 SQL/事务/约束 → 第二层，不 mock。
- 验证 HTTP 契约/权限/cookie → 第三层。
- 跨服务、浏览器行为 → e2e，只覆盖关键路径。

## 约定

- 纯规则文件命名 `rules.ts` / `rules.test.ts`，不得 import `@yongstack/database`、`@yongstack/redis`、`elysia`。
- 真库测试必须 `prepareTestDb` + `resetDb`，不要自己建表。
- 时间相关逻辑用固定 `now` 注入，不用 `setTimeout` 等待真实时间。

Eden treaty 返回判别联合，断言用收窄而非可选链：

```ts
const res = await api.orders.post({ items: [...] }, { fetch: { headers: { cookie } } })
if (res.error !== null) throw res.error
expect(res.data.totalAmount).toBe('15.00')
```

## 相关文档

- [CONTRIBUTE.md](../CONTRIBUTE.md)
- [onboarding.md](onboarding.md)
