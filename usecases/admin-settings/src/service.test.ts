import { listAuditLogs } from '@yongstack/audit'
import { closeDb, type Db } from '@yongstack/database'
import { prepareTestDb, resetDb } from '@yongstack/database/testing'
import { getSetting } from '@yongstack/settings'
import { createUser } from '@yongstack/testkit'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'

import { updateSettingsWithAudit } from './service'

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

async function seedActor() {
  const { user } = await createUser(db, { name: 'Admin', email: 'admin@example.com' })
  return user
}

describe('admin settings', () => {
  test('writes settings and audit in one transaction', async () => {
    const actor = await seedActor()

    const result = await updateSettingsWithAudit({ 'app.name': 'Yongstack Test' }, actor.id, db)
    if (result.isErr()) throw result.error

    expect(await getSetting('app.name', db)).toBe('Yongstack Test')

    const audits = await listAuditLogs({ page: 1, pageSize: 20 }, db)
    expect(audits.items.map((row) => row.action)).toContain('admin.settings.update')
  })

  test('rolls back and writes no audit on invalid settings', async () => {
    const actor = await seedActor()

    const result = await updateSettingsWithAudit(
      { 'app.name': 'changed', unknown: 1 },
      actor.id,
      db,
    )
    expect(result.isErr()).toBe(true)
    if (result.isErr()) expect(result.error.code).toBe('SETTING_UNKNOWN')

    // 事务回滚: 同批次的合法设置也不应落库, 审计不应出现
    expect(await getSetting('app.name', db)).toBe('Yongstack')
    const audits = await listAuditLogs({ page: 1, pageSize: 20 }, db)
    expect(audits.items).toHaveLength(0)
  })
})
