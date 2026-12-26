import { Type } from '@sinclair/typebox'

export const RoleCodeSchema = Type.String({ pattern: '^[a-z][a-z0-9_-]{1,63}$' })

export const CreateRoleInputSchema = Type.Object({
  code: RoleCodeSchema,
  name: Type.String({ minLength: 1, maxLength: 100 }),
  description: Type.Optional(Type.String({ maxLength: 500 })),
  permissions: Type.Optional(Type.Array(Type.String({ maxLength: 100 }))),
})

export const UpdateRoleInputSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 100 })),
  description: Type.Optional(Type.Union([Type.String({ maxLength: 500 }), Type.Null()])),
})

export const SetRolePermissionsInputSchema = Type.Object({
  permissions: Type.Array(Type.String({ maxLength: 100 })),
})

// 响应白名单: RoleWithPermissions 是「角色行 + 权限码集合」的合成读模型,
// 不从 roles 表整行派生(合成字段 permissions 无法 Type.Pick)。
export const RoleResponseSchema = Type.Object({
  code: Type.String(),
  name: Type.String(),
  description: Type.Union([Type.String(), Type.Null()]),
  isSystem: Type.Boolean(),
  permissions: Type.Array(Type.String()),
})

export const RoleListResponseSchema = Type.Object({
  items: Type.Array(RoleResponseSchema),
})

export const PermissionListResponseSchema = Type.Object({
  items: Type.Array(
    Type.Object({
      code: Type.String(),
      description: Type.Union([Type.String(), Type.Null()]),
    }),
  ),
})
