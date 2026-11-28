import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const NAME_RE = /^[a-z][a-z0-9-]*$/

function fail(message: string): never {
  console.error(`[gen] ${message}`)
  process.exit(1)
}

function toPascal(name: string): string {
  return name
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
}

function renderFiles(name: string): Record<string, string> {
  const pascal = toPascal(name)
  return {
    'package.json': `${JSON.stringify(
      {
        name: `@yongstack/${name}`,
        private: true,
        type: 'module',
        main: './src/index.ts',
        types: './src/index.ts',
        exports: { '.': './src/index.ts' },
        scripts: {
          build: 'tsc --noEmit',
          typecheck: 'tsc --noEmit',
          test: 'bun --env-file=../../.env test --parallel=1',
        },
        dependencies: {
          '@yongstack/database': 'workspace:*',
          '@yongstack/shared': 'workspace:*',
          '@sinclair/typebox': '^0.34.0',
          'drizzle-orm': '^0.40.0',
        },
      },
      null,
      2,
    )}\n`,
    'tsconfig.json': `${JSON.stringify(
      {
        extends: '../../packages/tsconfig/base.json',
        compilerOptions: { outDir: './dist' },
        include: ['src'],
      },
      null,
      2,
    )}\n`,
    'src/model.ts': `import { Type } from '@sinclair/typebox'

// TODO: 从 packages/database 的 table.select 派生真实模型
export const ${pascal}ResponseSchema = Type.Object({
  id: Type.String({ format: 'uuid' }),
})
`,
    'src/service.ts': `import { ok, type Result } from '@yongstack/shared'

// TODO: 替换为真实业务实现
export async function ping${pascal}(): Promise<Result<{ ok: true }, never>> {
  return ok({ ok: true })
}
`,
    'src/index.ts': `export { ${pascal}ResponseSchema } from './model'
export { ping${pascal} } from './service'
`,
    'src/service.test.ts': `import { describe, expect, test } from 'bun:test'

import { ping${pascal} } from './service'

describe('${name}', () => {
  test('placeholder', async () => {
    const result = await ping${pascal}()
    expect(result.isOk()).toBe(true)
  })
})
`,
  }
}

function renderUsecaseFiles(name: string): Record<string, string> {
  const pascal = toPascal(name)
  return {
    'package.json': `${JSON.stringify(
      {
        name: `@yongstack/${name}`,
        private: true,
        type: 'module',
        main: './src/index.ts',
        types: './src/index.ts',
        exports: { '.': './src/index.ts' },
        scripts: {
          build: 'tsc --noEmit',
          typecheck: 'tsc --noEmit',
          test: 'bun --env-file=../../.env test --parallel=1',
        },
        dependencies: {
          '@yongstack/database': 'workspace:*',
          '@yongstack/shared': 'workspace:*',
          '@sinclair/typebox': '^0.34.0',
        },
      },
      null,
      2,
    )}\n`,
    'tsconfig.json': `${JSON.stringify(
      {
        extends: '../../packages/tsconfig/base.json',
        compilerOptions: { outDir: './dist' },
        include: ['src'],
      },
      null,
      2,
    )}\n`,
    'src/model.ts': `import { Type } from '@sinclair/typebox'

// 用例输入/输出契约(按需保留)
export const ${pascal}InputSchema = Type.Object({
  id: Type.String({ format: 'uuid' }),
})
`,
    'src/service.ts': `import type { Static } from '@sinclair/typebox'
import type { DbClient } from '@yongstack/database'
import { ok, type Result } from '@yongstack/shared'

import type { ${pascal}InputSchema } from './model'

// 跨域编排入口: 组合 domain 函数 / 事务 / 审计都在这里, 控制器只负责 HTTP 映射。
// 需要队列/存储等外部副作用时, 在本文件定义最小端口并由 apps 注入(见 usecases/notifications)。
export async function ${pascal.charAt(0).toLowerCase()}${pascal.slice(1)}(
  input: Static<typeof ${pascal}InputSchema>,
  client: DbClient,
): Promise<Result<{ id: string }, never>> {
  // TODO: 调用 domains/* 的 service; 跨表原子写用 withTransaction(client, fn)
  return ok({ id: input.id })
}
`,
    'src/index.ts': `export { ${pascal}InputSchema } from './model'
export { ${pascal.charAt(0).toLowerCase()}${pascal.slice(1)} } from './service'
`,
    'src/service.test.ts': `import { describe, expect, test } from 'bun:test'

describe('${name}', () => {
  test('placeholder', () => {
    expect(true).toBe(true)
  })
})
`,
  }
}

function createFiles(
  kind: 'domain' | 'usecase',
  name: string,
  files: Record<string, string>,
): void {
  const target = join(ROOT, kind === 'domain' ? 'domains' : 'usecases', name)
  if (existsSync(target))
    fail(`${kind === 'domain' ? 'domains' : 'usecases'}/${name} already exists`)

  mkdirSync(join(target, 'src'), { recursive: true })
  for (const [path, content] of Object.entries(files)) {
    writeFileSync(join(target, path), content, 'utf8')
  }

  console.log(
    `[gen] created ${kind === 'domain' ? 'domains' : 'usecases'}/${name} (${Object.keys(files).length} files)`,
  )
}

function main(): void {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const positional = args.filter((arg) => !arg.startsWith('--'))
  const kind = positional[0]

  if ((kind !== 'domain' && kind !== 'usecase') || positional.length !== 2) {
    fail('usage: pnpm gen <domain|usecase> <name> [--dry-run]')
  }

  const name = positional[1]
  if (!NAME_RE.test(name)) {
    fail('name must match ^[a-z][a-z0-9-]*$ (e.g. billing, user-profile)')
  }

  const files = kind === 'domain' ? renderFiles(name) : renderUsecaseFiles(name)
  const dir = kind === 'domain' ? 'domains' : 'usecases'

  if (dryRun) {
    for (const [path, content] of Object.entries(files)) {
      console.log(`\n--- ${dir}/${name}/${path} ---\n${content}`)
    }
    console.log(`\n[dry-run] would create ${Object.keys(files).length} files in ${dir}/${name}`)
    return
  }

  createFiles(kind, name, files)
  console.log(`
Next:
  pnpm install
  pnpm --filter @yongstack/${name} typecheck
${
  kind === 'domain'
    ? `  1. Add tables under packages/database/src/schema/${name}/
  2. Update packages/database/src/schema/index.ts and model.ts
  3. pnpm --filter @yongstack/database db:generate
  4. Replace placeholder model/service/tests with real logic`
    : `  1. Compose domains in src/service.ts (cross-domain composition belongs here)
  2. Keep controllers to one usecase call + Result mapping
  3. Add integration tests against TESTING_DATABASE_URL`
}
`)
}

main()
