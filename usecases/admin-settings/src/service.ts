import { type RecordAuditInput, withAudit } from '@yongstack/audit'
import type { DbClient } from '@yongstack/database'
import { type SettingItem, type SettingsError, updateSettings } from '@yongstack/settings'

export type AuditMeta = Pick<RecordAuditInput, 'ip' | 'userAgent' | 'requestId'>

// 设置写 + 审计同事务; 控制器只做 HTTP 映射。
export async function updateSettingsWithAudit(
  values: Record<string, unknown>,
  actorId: string,
  client: DbClient,
  meta: AuditMeta = {},
): Promise<Awaited<ReturnType<typeof updateSettings>>> {
  return withAudit(
    client,
    {
      actorId,
      action: 'admin.settings.update',
      targetType: 'settings',
      diff: { patch: values },
      ...meta,
    },
    (tx) => updateSettings(values, tx, actorId),
  )
}

export type { SettingItem, SettingsError }
