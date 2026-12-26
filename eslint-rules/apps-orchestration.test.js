import plugin from './apps-orchestration.js'
import { createTester } from './test-utils.js'

const tester = createTester({ typescript: true })

const route = (app, file) => `/repo/apps/${app}/src/routes/${file}`

tester.run('apps-orchestration/no-cross-domain', plugin.rules['no-cross-domain'], {
  valid: [
    // 单 domain + usecase: 方案 A 允许
    {
      filename: route('app-api', 'file.ts'),
      code: `
        import { getFileForActor } from '@yongstack/file'
        import { uploadMedia } from '@yongstack/media'
        export const x = [getFileForActor, uploadMedia]
      `,
    },
    // 纯契约子路径(model)不算 domain 调用
    {
      filename: route('admin-api', 'outbox.ts'),
      code: `
        import * as OutboxModel from '@yongstack/outbox/model'
        import { replayOutboxEventWithAudit } from '@yongstack/admin-outbox'
        export const x = [OutboxModel, replayOutboxEventWithAudit]
      `,
    },
    // 同一 domain 的根导入 + model 子路径只算一次
    {
      filename: route('app-api', 'me.ts'),
      code: `
        import { getUserById } from '@yongstack/user'
        import * as UserModel from '@yongstack/user/model'
        export const x = [getUserById, UserModel]
      `,
    },
    // type-only 导入不参与编排判定
    {
      filename: route('admin-api', 'role.ts'),
      code: `
        import type { RoleWithPermissions } from '@yongstack/rbac'
        import type { User } from '@yongstack/user'
        import { createRoleWithAudit } from '@yongstack/admin-roles'
        export type X = RoleWithPermissions | User
        export const y = createRoleWithAudit
      `,
    },
    // 纯 infra 运维路由: audit 是唯一 domain(队列操作没有业务 usecase)
    {
      filename: route('admin-api', 'queue.ts'),
      code: `
        import { recordAudit } from '@yongstack/audit'
        import { getQueueJobCounts } from '@yongstack/queue'
        export const x = [recordAudit, getQueueJobCounts]
      `,
    },
    // 非 routes 文件(worker/registry)允许编排多个 domain
    {
      filename: '/repo/apps/worker/src/registry.ts',
      code: `
        import { claimOutboxEvents } from '@yongstack/outbox'
        import { pruneExpiredUserTokens } from '@yongstack/user'
        export const x = [claimOutboxEvents, pruneExpiredUserTokens]
      `,
    },
    // 测试文件不参与编排判定
    {
      filename: '/repo/apps/app-api/src/app.test.ts',
      code: `
        import { getUserById } from '@yongstack/user'
        import { getUserAccess } from '@yongstack/rbac'
        export const x = [getUserById, getUserAccess]
      `,
    },
  ],
  invalid: [
    // user + rbac: 老版 /auth/me 的形态
    {
      filename: route('app-api', 'user.ts'),
      code: `
        import { getUserById } from '@yongstack/user'
        import { getUserAccess } from '@yongstack/rbac'
        export const x = [getUserById, getUserAccess]
      `,
      errors: [
        {
          messageId: 'crossDomain',
          data: { domains: '@yongstack/user, @yongstack/rbac' },
        },
      ],
    },
    // 非 routes 的 apps helper 同样拦截, 防止把编排藏到 helper 里
    {
      filename: '/repo/apps/app-api/src/helpers/profile.ts',
      code: `
        import { getUserById } from '@yongstack/user'
        import { getUserAccess } from '@yongstack/rbac'
        export const x = [getUserById, getUserAccess]
      `,
      errors: [{ messageId: 'crossDomain' }],
    },
    // settings + audit: 写与审计都必须进 usecase
    {
      filename: route('admin-api', 'settings.ts'),
      code: `
        import { updateSettings } from '@yongstack/settings'
        import { withAudit } from '@yongstack/audit'
        export const x = [updateSettings, withAudit]
      `,
      errors: [{ messageId: 'crossDomain' }],
    },
    // 已经调用 usecase 时, audit 不应留在 controller
    {
      filename: route('admin-api', 'settings.ts'),
      code: `
        import { updateSettingsWithAudit } from '@yongstack/admin-settings'
        import { recordAudit } from '@yongstack/audit'
        export const x = [updateSettingsWithAudit, recordAudit]
      `,
      errors: [
        {
          messageId: 'auditWithUsecase',
          data: { usecase: '@yongstack/admin-settings' },
        },
      ],
    },
    // apps 路由禁止 withTransaction
    {
      filename: route('app-api', 'user.ts'),
      code: `
        import { withTransaction } from '@yongstack/database'
        withTransaction(db, fn)
      `,
      errors: [{ messageId: 'withTransaction' }],
    },
    // apps 路由禁止 withAudit
    {
      filename: route('admin-api', 'user.ts'),
      code: `
        import { withAudit } from '@yongstack/audit'
        withAudit(db, {}, fn)
      `,
      errors: [{ messageId: 'withAudit' }],
    },
    // apps 路由禁止 withIdempotency(幂等边界属于 usecase)
    {
      filename: route('app-api', 'user.ts'),
      code: `
        import { withIdempotency } from '@yongstack/idempotency'
        withIdempotency({ scope: 'x', key: 'k', requestHash: 'h' }, db, fn)
      `,
      errors: [{ messageId: 'withIdempotency' }],
    },
  ],
})
