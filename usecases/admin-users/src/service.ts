import type { Static } from '@sinclair/typebox'
import { recordAudit, type RecordAuditInput, withAudit } from '@yongstack/audit'
import { type DbClient, withTransaction } from '@yongstack/database'
import {
  ADMIN_ACCESS_PERMISSION,
  assignRoles,
  getRolesForUserIds,
  getUserAccess,
  type UserAccess,
} from '@yongstack/rbac'
import { err, ok, type Result } from '@yongstack/shared'
import { getUserById, listUsers, updateUserStatus, type UserError } from '@yongstack/user'
import type { UpdateUserAccessInputSchema, UserListQuerySchema } from '@yongstack/user/model'

export type AdminUserError = 'SELF_OPERATION' | 'ROLE_NOT_FOUND' | UserError
export type AdminProfileError = UserError | 'ACCOUNT_DISABLED' | 'FORBIDDEN'

// 审计上下文由 apps 层从 requestMeta 注入(IP/UA/requestId)
export type AuditMeta = Pick<RecordAuditInput, 'ip' | 'userAgent' | 'requestId'>

export interface AdminUser extends UserAccess {
  id: string
  name: string | null
  email: string | null
  phone: string | null
  avatar: string | null
  locale: string
  emailVerifiedAt: Date | null
  phoneVerifiedAt: Date | null
  lastLoginAt: Date | null
  isActive: boolean
  createdAt: Date
}

export async function listUsersWithRoles(
  query: Static<typeof UserListQuerySchema>,
  client: DbClient,
) {
  const page = await listUsers(query, client)
  const rolesByUser = await getRolesForUserIds(
    page.items.map((user) => user.id),
    client,
  )
  return {
    ...page,
    items: page.items.map((user) => ({
      ...user,
      roles: rolesByUser.get(user.id) ?? [],
    })),
  }
}

export async function getUserWithRoles(
  id: string,
  client: DbClient,
): Promise<Result<AdminUser, UserError>> {
  const found = await getUserById(id, client)
  if (found.isErr()) return err(found.error)
  const access = await getUserAccess(id, client)
  return ok({ ...found.value, ...access })
}

// 后台 /auth/me 的读模型: 用户 + 权限 + 后台准入判断都在用例内完成,
// 控制器不再拼装 user/rbac 两个域。
export async function getAdminProfile(
  id: string,
  client: DbClient,
): Promise<Result<AdminUser, AdminProfileError>> {
  const profile = await getUserWithRoles(id, client)
  if (profile.isErr()) return err(profile.error)
  if (!profile.value.isActive) return err('ACCOUNT_DISABLED')
  if (!profile.value.permissions.includes(ADMIN_ACCESS_PERMISSION)) return err('FORBIDDEN')
  return ok(profile.value)
}

// 审计与业务写在同一个事务里: 控制器只负责会话撤销(基础设施副作用)。
export async function updateUserAccessWithAudit(
  id: string,
  input: Static<typeof UpdateUserAccessInputSchema>,
  actorId: string,
  client: DbClient,
  meta: AuditMeta = {},
): Promise<Result<AdminUser, AdminUserError>> {
  return withAudit(
    client,
    {
      actorId,
      action: 'admin.user.update',
      targetType: 'user',
      targetId: id,
      diff: { patch: input },
      ...meta,
    },
    (tx) => updateUserAccess(id, input, actorId, tx),
  )
}

export async function recordUserSessionsRevokedAudit(
  id: string,
  actorId: string,
  client: DbClient,
  meta: AuditMeta = {},
): Promise<void> {
  await recordAudit(
    {
      actorId,
      action: 'admin.user.sessions_revoked',
      targetType: 'user',
      targetId: id,
      ...meta,
    },
    client,
  )
}

export async function updateUserAccess(
  id: string,
  input: Static<typeof UpdateUserAccessInputSchema>,
  actorId: string,
  client: DbClient,
): Promise<Result<AdminUser, AdminUserError>> {
  if (id === actorId) return err('SELF_OPERATION')

  return withTransaction(client, async (tx) => {
    if (input.roles !== undefined) {
      const assigned = await assignRoles(id, input.roles, tx)
      if (assigned.isErr()) return err(assigned.error)
    }

    if (input.isActive !== undefined) {
      const status = await updateUserStatus(id, { isActive: input.isActive }, tx)
      if (status.isErr()) return err(status.error)
    }

    const found = await getUserById(id, tx)
    if (found.isErr()) return err(found.error)
    const access = await getUserAccess(id, tx)
    return ok({ ...found.value, ...access })
  })
}
