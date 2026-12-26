import { describe, expect, test } from 'bun:test'

import { PermissionListResponseSchema, RoleResponseSchema } from './model'

const ROLE_FIELDS = ['code', 'description', 'isSystem', 'name', 'permissions'].sort()

describe('RoleResponseSchema', () => {
  test('暴露角色的展示字段与权限集合', () => {
    expect(Object.keys(RoleResponseSchema.properties).sort()).toEqual(ROLE_FIELDS)
  })
})

describe('PermissionListResponseSchema', () => {
  test('只暴露权限码与描述', () => {
    const item = PermissionListResponseSchema.properties.items.items
    expect(Object.keys(item.properties).sort()).toEqual(['code', 'description'])
  })
})
