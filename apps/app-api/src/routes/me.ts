import { getSelfProfile, updateSelfProfile } from '@yongstack/account'
import { sessionCookieFrom } from '@yongstack/session'
import { assertNever, ErrorResponse } from '@yongstack/shared'
import * as UserModel from '@yongstack/user/model'
import { Elysia, status } from 'elysia'

import { type AppPlugins } from '../plugins'

// 自助资料只做 HTTP 映射: user + rbac 的拼装在 usecases/account,
// 控制器仅保留 session 快照刷新(基础设施副作用)。
export function createMeRoutes(plugins: AppPlugins) {
  const { dbPlugin, sessionPlugin, sessionCookieName } = plugins

  return new Elysia({ name: 'me-app', prefix: '/auth' })
    .use(plugins.localePlugin)
    .use(dbPlugin)
    .use(sessionPlugin)
    .get(
      '/me',
      async ({ session, db, cookie, sessionStore, i18n }) => {
        const result = await getSelfProfile(session.userId, db)
        if (result.isErr()) {
          switch (result.error) {
            case 'USER_NOT_FOUND':
              return status(404, { error: result.error, message: i18n('User not found') })
            default:
              return assertNever(result.error)
          }
        }
        const profile = result.value
        if (!profile.isActive) {
          return status(403, { error: 'ACCOUNT_DISABLED', message: i18n('Account is disabled') })
        }

        const sessionId = sessionCookieFrom(cookie, sessionCookieName)?.value
        if (typeof sessionId === 'string' && sessionId.length > 0) {
          const changed =
            session.roles.join('\0') !== profile.roles.join('\0') ||
            session.permissions.join('\0') !== profile.permissions.join('\0')
          if (changed) {
            await sessionStore.updateAccess(sessionId, {
              roles: profile.roles,
              permissions: profile.permissions,
            })
          }
        }
        return profile
      },
      {
        isAuth: true,
        response: {
          200: UserModel.AuthUserResponseSchema,
          401: ErrorResponse,
          403: ErrorResponse,
          404: ErrorResponse,
        },
        detail: {
          tags: ['Auth'],
          summary: '当前用户信息',
          description: '获取当前登录用户的信息与 roles/permissions。\n\n- 需要登录',
        },
      },
    )
    .patch(
      '/me',
      async ({ body, session, db, i18n }) => {
        const result = await updateSelfProfile(session.userId, body, db)
        if (result.isErr()) {
          switch (result.error) {
            case 'USER_NOT_FOUND':
              return status(404, { error: result.error, message: i18n('User not found') })
            default:
              return assertNever(result.error)
          }
        }
        return result.value
      },
      {
        isAuth: true,
        body: UserModel.UpdateProfileInputSchema,
        response: {
          200: UserModel.AuthUserResponseSchema,
          401: ErrorResponse,
          404: ErrorResponse,
        },
        detail: {
          tags: ['Auth'],
          summary: '更新个人资料',
          description: '更新当前登录用户的姓名、头像。\n\n- 需要登录',
        },
      },
    )
}
