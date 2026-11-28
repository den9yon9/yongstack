import { type RecordAuditInput, withAudit } from '@yongstack/audit'
import type { DbClient } from '@yongstack/database'
import { replayFailedOutboxEvents, replayOutboxEvent } from '@yongstack/outbox'
import { ok, type Result } from '@yongstack/shared'

export type AuditMeta = Pick<RecordAuditInput, 'ip' | 'userAgent' | 'requestId'>

// 重放 + 审计同事务: 审计失败时重放一起回滚, 不出现"已重放但无留痕"。
export async function replayOutboxEventWithAudit(
  id: string,
  actorId: string,
  client: DbClient,
  meta: AuditMeta = {},
): Promise<Awaited<ReturnType<typeof replayOutboxEvent>>> {
  return withAudit(
    client,
    (event: { type: string }) => ({
      actorId,
      action: 'admin.outbox.replay',
      targetType: 'outbox_event',
      targetId: id,
      diff: { type: event.type },
      ...meta,
    }),
    (tx) => replayOutboxEvent(id, tx),
  )
}

export async function replayFailedOutboxEventsWithAudit(
  limit: number,
  actorId: string,
  client: DbClient,
  meta: AuditMeta = {},
): Promise<Result<number, never>> {
  return withAudit(
    client,
    (replayed: number) => ({
      actorId,
      action: 'admin.outbox.bulk_replay',
      targetType: 'outbox_event',
      diff: { replayed, limit },
      ...meta,
    }),
    async (tx) => ok(await replayFailedOutboxEvents(tx, limit)),
  )
}
