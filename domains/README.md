# domains

单域业务层。每个域固定三文件，新增用 `pnpm gen domain <name>`：

```text
domains/<name>/src/
  model.ts    TypeBox schema（Type.Pick 白名单）
  service.ts  纯业务函数（neverthrow Result，DbClient 注入）
  index.ts    对外出口（只导出函数与类型）
```

硬约束：只读写本域表；域之间禁止互调；不 import Elysia/session/http/redis/storage；错误码 SCREAMING_SNAKE；跨 outbox/队列/进程边界只传普通数据。

详见 [CONTRIBUTE.md](../CONTRIBUTE.md#新增领域domains) 与 [docs/extending.md](../docs/extending.md)。
