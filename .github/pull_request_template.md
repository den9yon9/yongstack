## 变更说明

<!-- 做了什么、为什么 -->

## 架构自检

- [ ] `apps/*/src/routes/**` 中没有跨域编排（单文件 value-import ≤1 个 domain；`withAudit` 已在 usecase 内）
- [ ] 新增/修改的写操作与审计在同一个事务（`withAudit` / `withTransaction` 位于 usecase）
- [ ] 响应 schema 来自 domain model 白名单（`Type.Pick`），未在 controller 复制契约
- [ ] 用户可见文案使用 `i18n('英文源串')` 并执行过 `pnpm i18n:extract`
- [ ] 新增表放在 `packages/database/src/schema/<domain>/` 并生成迁移
- [ ] 涉及新域/新命令/新配置时已同步对应文档（见 `docs/README.md`）
- [ ] 已运行 `pnpm lint`、`pnpm typecheck`；涉及测试/迁移时已运行 `pnpm test`

## 备注

<!-- 已知例外、技术债、后续计划；跨域注释请写明理由 -->
