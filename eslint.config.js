import js from '@eslint/js'
import tseslint from '@typescript-eslint/eslint-plugin'
import eslintConfigPrettier from 'eslint-config-prettier'
import boundaries from 'eslint-plugin-boundaries'
import reactHooks from 'eslint-plugin-react-hooks'
import simpleImportSort from 'eslint-plugin-simple-import-sort'

import appsOrchestration from './eslint-rules/apps-orchestration.js'
import crossDomainRead from './eslint-rules/cross-domain-read.js'
import errorCodeRule from './eslint-rules/error-code.js'
import i18nRules from './eslint-rules/i18n.js'
import invariantThrow from './eslint-rules/invariant-throw.js'
import responseSchemaRule from './eslint-rules/response-schema.js'
import tableOwnership from './eslint-rules/table-ownership.js'
import transactionRule from './eslint-rules/transaction.js'
import typeBoundaries from './eslint-rules/type-boundaries.js'

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.turbo/**',
      '.agents/**',
      'packages/database/src/migrations/meta/**',
      '**/routeTree.gen.ts',
      'repomix-output.xml',
      'skills-lock.json',
      'pnpm-lock.yaml',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs['flat/recommended'],
  {
    files: ['**/*.{js,mjs,cjs,ts,mts,cts}'],
    plugins: {
      boundaries,
      'simple-import-sort': simpleImportSort,
    },
    settings: {
      'boundaries/elements': [
        { type: 'shared', pattern: 'packages/shared' },
        { type: 'shared', pattern: 'packages/i18n' },
        { type: 'shared', pattern: 'packages/eden-client' },
        { type: 'shared', pattern: 'packages/ui' },
        { type: 'shared', pattern: 'packages/i18n-web' },
        { type: 'persistence', pattern: 'packages/(database|testkit)' },
        // 设计约束: 领域层只允许依赖 persistence/shared(纯逻辑), 一切基础设施接线归 presentation;
        // queue/http/session/redis/mailer 均属 infrastructure, 域内禁用
        {
          type: 'infrastructure',
          pattern: 'packages/(session|queue|redis|http|storage|mailer|sms|observability)',
        },
        // 目录即分层: domains/* = entity 域, usecases/* = 编排层; 新增/改名无需改动此处
        { type: 'domain', pattern: 'domains/*' },
        { type: 'usecase', pattern: 'usecases/*' },
        { type: 'presentation', pattern: 'apps/*' },
      ],
    },
    rules: {
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'persistence' } },
              allow: [
                { to: { element: { type: 'shared' } } },
                { to: { element: { type: 'persistence' } } },
              ],
            },
            {
              from: { element: { type: 'shared' } },
              allow: [{ to: { element: { type: 'shared' } } }],
            },
            {
              from: { element: { type: 'infrastructure' } },
              allow: [
                { to: { element: { type: 'shared' } } },
                { to: { element: { type: 'infrastructure' } } },
                { to: { element: { type: 'persistence' } } },
              ],
            },
            {
              from: { element: { type: 'domain' } },
              allow: [
                { to: { element: { type: 'persistence' } } },
                { to: { element: { type: 'shared' } } },
              ],
            },
            {
              from: { element: { type: 'usecase' } },
              allow: [
                { to: { element: { type: 'persistence' } } },
                { to: { element: { type: 'shared' } } },
                { to: { element: { type: 'domain' } } },
              ],
            },
            {
              from: { element: { type: 'presentation' } },
              allow: [
                { to: { element: { type: 'persistence' } } },
                { to: { element: { type: 'shared' } } },
                { to: { element: { type: 'infrastructure' } } },
                { to: { element: { type: 'domain' } } },
                { to: { element: { type: 'usecase' } } },
              ],
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'apps/*-api/src/**/*.ts',
      'apps/worker/src/**/*.ts',
      'domains/**/*.ts',
      'usecases/**/*.ts',
      'packages/*/src/**/*.ts',
    ],
    ignores: ['**/*.test.ts', '**/*.spec.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
    },
  },
  {
    files: ['apps/app-web/src/**/*.{ts,tsx}', 'apps/admin-web/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['apps/**/*.{ts,tsx}', 'domains/**/*.ts', 'usecases/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/e2e/**'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          property: '_unsafeUnwrap',
          message:
            'Forbidden in production code. Use .match(), or result.value after isOk()/isErr() narrowing instead.',
        },
        {
          property: '_unsafeUnwrapErr',
          message:
            'Forbidden in production code. Use .match(), or result.error after isErr() narrowing instead.',
        },
      ],
    },
  },
  {
    plugins: { 'table-ownership': tableOwnership },
    files: ['domains/**/*.ts', 'apps/**/*.ts', 'usecases/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'table-ownership/no-cross-domain-tables': 'error',
    },
  },
  {
    plugins: { 'invariant-throw': invariantThrow },
    files: ['domains/**/*.ts', 'usecases/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**', '**/env.ts'],
    rules: {
      'invariant-throw/no-bare-throw': 'error',
    },
  },
  {
    plugins: { 'cross-domain-read': crossDomainRead },
    files: ['domains/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'cross-domain-read/no-cross-domain-refs': 'error',
    },
  },
  {
    plugins: { 'cross-domain-read': crossDomainRead },
    files: ['apps/**/*.{ts,tsx}'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'cross-domain-read/no-cross-domain-refs': 'error',
    },
  },
  {
    plugins: { transaction: transactionRule },
    files: ['domains/**/*.ts', 'usecases/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'transaction/use-with-transaction': 'error',
    },
  },
  {
    plugins: { 'error-code': errorCodeRule },
    files: ['domains/**/*.ts', 'usecases/**/*.ts'],
    rules: {
      'error-code/screaming-snake': 'error',
    },
  },
  {
    // 表现层编排边界: 单 domain 直调允许; 跨域/审计/事务必须进 usecases。
    // 文件级规则, 前提是文件按资源拆分(见 CONTRIBUTE.md §4.2)。
    // worker 是 outbox/维护任务的组合根, 允许跨域消费, 由规则内部排除。
    plugins: { 'apps-orchestration': appsOrchestration },
    files: ['apps/*/src/**/*.ts'],
    ignores: ['apps/worker/**', '**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'apps-orchestration/no-cross-domain': 'error',
    },
  },
  {
    // boundaries 只拦值导入; type-only 导入是内核反向依赖 infra 的盲区, 由本规则封死
    plugins: { 'type-boundaries': typeBoundaries },
    files: ['domains/**/*.ts', 'usecases/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'type-boundaries/no-infra-type-import': 'error',
    },
  },
  {
    plugins: { i18n: i18nRules },
    // 用户可见面: 标记必须字面量 + 禁裸中文(OpenAPI detail 除外)
    files: [
      'apps/app-api/src/**/*.ts',
      'apps/admin-api/src/**/*.ts',
      'apps/worker/src/**/*.ts',
      'packages/session/src/**/*.ts',
    ],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'i18n/marker-literal': 'error',
      'i18n/no-cjk-literal': 'error',
    },
  },
  {
    plugins: { i18n: i18nRules },
    // 文案是呈现层职责: 核心域/用例禁止 import i18n
    files: ['domains/**/*.ts', 'usecases/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts', '**/dist/**'],
    rules: {
      'i18n/no-core-import': 'error',
    },
  },
  {
    // 响应/入参 DTO 一律白名单: 新增列默认不可见
    plugins: { 'response-schema': responseSchemaRule },
    files: ['domains/*/src/model.ts'],
    rules: {
      'response-schema/allowlist': 'error',
    },
  },
  eslintConfigPrettier,
]
