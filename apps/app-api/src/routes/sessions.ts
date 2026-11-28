import { Type } from '@sinclair/typebox'
import { clearSessionCookie, sessionCookieFrom } from '@yongstack/session'
import { ErrorResponse } from '@yongstack/shared'
import { Elysia, status } from 'elysia'

import { type AppPlugins } from '../plugins'

const SessionItemSchema = Type.Object({
  id: Type.String(),
  createdAt: Type.String(),
  lastSeenAt: Type.String(),
  userAgent: Type.Union([Type.String(), Type.Null()]),
  ip: Type.Union([Type.String(), Type.Null()]),
  current: Type.Boolean(),
})

const SessionListResponseSchema = Type.Object({
  items: Type.Array(SessionItemSchema),
})

// 会话管理是纯基础设施能力: 只依赖 session store, 不触达任何业务域。
export function createSessionRoutes(plugins: AppPlugins) {
  const { sessionPlugin, isProduction, sessionCookieName } = plugins

  return new Elysia({ name: 'sessions-app', prefix: '/auth' })
    .use(sessionPlugin)
    .get(
      '/sessions',
      async ({ session, sessionStore, cookie }) => {
        const currentId = sessionCookieFrom(cookie, sessionCookieName)?.value
        const sessions = await sessionStore.listForUser(session.userId)
        return {
          items: sessions.map((item) => ({
            id: item.id,
            createdAt: item.createdAt,
            lastSeenAt: item.lastSeenAt,
            userAgent: item.userAgent,
            ip: item.ip,
            current: item.id === currentId,
          })),
        }
      },
      {
        isAuth: true,
        response: {
          200: SessionListResponseSchema,
          401: ErrorResponse,
        },
        detail: {
          tags: ['Auth/Sessions'],
          summary: '活跃会话列表',
          description: '列出当前用户的全部会话及元数据。\n\n- 需要登录',
        },
      },
    )
    .delete(
      '/sessions/:id',
      async ({ params, session, sessionStore, cookie }) => {
        const currentId = sessionCookieFrom(cookie, sessionCookieName)?.value
        const target = await sessionStore.read(params.id)
        if (target && target.userId === session.userId) {
          await sessionStore.destroy(params.id)
          if (params.id === currentId) {
            clearSessionCookie(sessionCookieFrom(cookie, sessionCookieName), isProduction)
          }
        }
        return status(204)
      },
      {
        isAuth: true,
        params: Type.Object({ id: Type.String({ format: 'uuid' }) }),
        detail: {
          tags: ['Auth/Sessions'],
          summary: '撤销指定会话',
          description: '只能撤销属于当前用户的会话。\n\n- 需要登录',
        },
      },
    )
    .delete(
      '/sessions',
      async ({ session, sessionStore, cookie }) => {
        const currentId = sessionCookieFrom(cookie, sessionCookieName)?.value
        if (typeof currentId === 'string' && currentId.length > 0) {
          await sessionStore.destroyOtherSessions(session.userId, currentId)
        }
        return status(204)
      },
      {
        isAuth: true,
        detail: {
          tags: ['Auth/Sessions'],
          summary: '撤销其他会话',
          description: '保留当前会话，撤销该用户其他所有会话。\n\n- 需要登录',
        },
      },
    )
}
