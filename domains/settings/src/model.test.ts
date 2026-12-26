import { Value } from '@sinclair/typebox/value'
import { describe, expect, test } from 'bun:test'

import { SettingItemSchema, UpdateSettingsInputSchema } from './model'

describe('SettingItemSchema', () => {
  test('列表暴露定义与审计字段', () => {
    const keys = Object.keys(SettingItemSchema.properties).sort()
    expect(keys).toEqual(['description', 'key', 'updatedAt', 'updatedBy', 'value', 'version'])
  })

  test('value 接受任意 JSON 形状: 形状随设置定义变化', () => {
    const item = {
      key: 'upload.allowedTypes',
      value: ['image/png', { nested: true }],
      description: 'd',
      updatedBy: null,
      version: 3,
      updatedAt: null,
    }
    expect(Value.Check(SettingItemSchema, item)).toBe(true)
  })
})

describe('UpdateSettingsInputSchema', () => {
  test('入参是 key → value 的批量记录', () => {
    expect(Object.keys(UpdateSettingsInputSchema.properties)).toEqual(['values'])
  })
})
