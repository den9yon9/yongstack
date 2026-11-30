# usecases

跨域编排层。每个用例固定三文件，新增用 `pnpm gen usecase <name>`：

```text
usecases/<name>/src/
  model.ts    用例输入/输出契约
  service.ts  编排多个 domain；需要原子性用 withTransaction
  index.ts    对外出口
```

硬约束：只有 usecase 能编排多个 domain；优先往已有包加函数，只有新业务边界才新建包；只直写 `schema/<usecase-name>/` 下的编排状态表；外部副作用只经本层端口接口，禁止 import 基础设施包（含 `import type`）。

路由层判定表见 [CONTRIBUTE.md](../CONTRIBUTE.md#请求路径决策方案-a)；分层细节见 [docs/extending.md](../docs/extending.md)。
