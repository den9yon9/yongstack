import { listAuditLogs } from '@yongstack/audit'
import { closeDb, type Db, schema } from '@yongstack/database'
import { prepareTestDb, resetDb } from '@yongstack/database/testing'
import { recordOutboxEvent } from '@yongstack/outbox'
import { createUser } from '@yongstack/testkit'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'

import { replayFailedOutboxEventsWithAudit, replayOutboxEventWithAudit } from './service'

let db: Db

beforeAll(async () => {
  db = await prepareTestDb()
})

afterAll(async () => {
  if (db) await closeDb(db)
})

beforeEach(async () => {
  await resetDb(db)
})

async function seedFailedEvent() {
  await recordOutboxEvent(db, {
    type: 'user.registered',
    payload: { userId: crypto.randomUUID(), email: 'user@example.com', name: 'User', locale: 'en' },
  })
  const [event] = await db.select().from(schema.outboxEvents).limit(1)
  await db
    .update(schema.outboxEvents)
    .set({ status: 'failed', attempts: 5 })
    .where(eq(schema.outboxEvents.id, event.id))
  return event
}

async function seedActor() {
  const { user } = await createUser(db, { name: 'Admin', email: 'admin@example.com' })
  return user
}

describe('admin outbox', () => {
  test('replays one failed event and writes audit', async () => {
    const actor = await seedActor()
    const event = await seedFailedEvent()

    const result = await replayOutboxEventWithAudit(event.id, actor.id, db)
    if (result.isErr()) throw result.error
    expect(result.value.status).toBe('pending')
    expect(result.value.attempts).toBe(0)

    const audits = await listAuditLogs({ page: 1, pageSize: 20 }, db)
    expect(audits.items.map((row) => row.action)).toContain('admin.outbox.replay')
  })

  test('bulk replay resets failed events and writes one audit entry', async () => {
    const actor = await seedActor()
    await seedFailedEvent()

    const result = await replayFailedOutboxEventsWithAudit(10, actor.id, db)
    if (result.isErr()) throw result.error
    expect(result.value).toBe(1)

    const [event] = await db.select().from(schema.outboxEvents).limit(1)
    expect(event.status).toBe('pending')

    const audits = await listAuditLogs({ page: 1, pageSize: 20 }, db)
    const entries = audits.items.filter((row) => row.action === 'admin.outbox.bulk_replay')
    expect(entries).toHaveLength(1)
  })
})
