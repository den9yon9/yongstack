import { Type } from '@sinclair/typebox'

// SettingItem 是「定义 + 行」的合成读模型: 未写入 DB 的 key 也会带默认值出现在列表里,
// 因此不从表行整行派生, 而是显式白名单。value 由各 key 的 definition.schema 校验,
// 形状随定义变化, 契约保持 unknown; updatedAt 服务端维护, 客户端不消费。
export const SettingItemSchema = Type.Object({
  key: Type.String(),
  value: Type.Unknown(),
  description: Type.String(),
  updatedBy: Type.Union([Type.String(), Type.Null()]),
  version: Type.Number(),
  updatedAt: Type.Unknown(),
})

export const SettingsResponseSchema = Type.Object({
  items: Type.Array(SettingItemSchema),
})

export const UpdateSettingsInputSchema = Type.Object({
  values: Type.Record(Type.String(), Type.Unknown()),
})
