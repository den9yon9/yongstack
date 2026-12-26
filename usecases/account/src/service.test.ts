import { closeDb, type Db, schema } from '@yongstack/database'
import { prepareTestDb, resetDb } from '@yongstack/database/testing'
import { assignDefaultRole, ensureRbacDefaults } from '@yongstack/rbac'
import { registerUser } from '@yongstack/user'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'

import {
  PASSWORD_RESET_REQUESTED_EVENT,
  requestEmailVerification,
  requestPasswordReset,
  requestPasswordResetWithIdempotency,
  resetPassword,
  verifyEmail,
} from './service'

let db: Db

beforeAll(async () => {
  db = await prepareTestDb()
})

afterAll(async () => {
  if (db) await closeDb(db)
})

beforeEach(async () => {
  await resetDb(db)
  await ensureRbacDefaults(db)
})

// 测试夹具: 建号 + 赋予默认角色(注册编排的完整流程在 usecases/auth 测试覆盖)
async function seedUser(email: string, locale?: string) {
  const result = await registerUser(
    { name: 'Alice', email, password: 'password123' },
    db,
    locale === undefined ? {} : { locale },
  )
  if (result.isErr()) throw result.error
  await assignDefaultRole(result.value.id, db)
  return result.value
}

describe('verification and reset flows', () => {
  test('verifies email using the outbox token', async () => {
    const user = await seedUser('verify@example.com')

    const requested = await requestEmailVerification(user.id, db)
    if (requested.isErr() || requested.value === null) throw new Error('expected token')
    const verified = await verifyEmail({ token: requested.value.token }, db)
    expect(verified._unsafeUnwrap()).toEqual({ userId: user.id })
  })

  test('resends verification only for unverified users', async () => {
    const user = await seedUser('resend@example.com')

    const reset = await requestPasswordReset('resend@example.com', db)
    expect(reset.isOk()).toBe(true)

    const verification = await requestEmailVerification(user.id, db)
    expect(verification.isOk()).toBe(true)
  })

  test('issues reset token only for existing users', async () => {
    const missing = await requestPasswordReset('ghost@example.com', db)
    expect(missing.isOk() && missing.value === null).toBe(true)

    await seedUser('reset@example.com')
    const created = await requestPasswordReset('reset@example.com', db)
    if (created.isErr() || created.value === null) throw new Error('expected token')

    const events = await db.select().from(schema.outboxEvents)
    expect(events.some((event) => event.type === PASSWORD_RESET_REQUESTED_EVENT)).toBe(true)

    const resetResult = await resetPassword(
      { token: created.value.token, password: 'new-password-2' },
      db,
    )
    expect(resetResult.isOk()).toBe(true)
  })
})

describe('idempotent forgot-password', () => {
  test('falls back to a plain request without a key', async () => {
    await seedUser('nokey@example.com')

    const result = await requestPasswordResetWithIdempotency('nokey@example.com', db)
    expect(result.isOk()).toBe(true)

    const records = await db.select().from(schema.idempotencyKeys)
    expect(records).toEqual([])

    const events = await db.select().from(schema.outboxEvents)
    const resetEvents = events.filter((event) => event.type === PASSWORD_RESET_REQUESTED_EVENT)
    expect(resetEvents).toHaveLength(1)
  })

  test('replays the cached response for the same key', async () => {
    await seedUser('idem@example.com')
    const key = 'idem-key-1'

    const first = await requestPasswordResetWithIdempotency('idem@example.com', db, {
      idempotencyKey: key,
    })
    expect(first.isOk()).toBe(true)

    const second = await requestPasswordResetWithIdempotency('idem@example.com', db, {
      idempotencyKey: key,
    })
    expect(second.isOk()).toBe(true)

    const records = await db.select().from(schema.idempotencyKeys)
    expect(records).toHaveLength(1)
    expect(records[0]?.scope).toBe('auth.forgot-password')
    expect(records[0]?.status).toBe('completed')
    expect(records[0]?.statusCode).toBe(202)

    // 重放是缓存命中: 不产生第二个重置令牌/事件
    const events = await db.select().from(schema.outboxEvents)
    const resetEvents = events.filter((event) => event.type === PASSWORD_RESET_REQUESTED_EVENT)
    expect(resetEvents).toHaveLength(1)
  })

  test('rejects the same key with a different request body', async () => {
    await seedUser('mismatch@example.com')
    const key = 'idem-key-2'

    const first = await requestPasswordResetWithIdempotency('mismatch@example.com', db, {
      idempotencyKey: key,
    })
    expect(first.isOk()).toBe(true)

    const mismatch = await requestPasswordResetWithIdempotency('other@example.com', db, {
      idempotencyKey: key,
    })
    if (!mismatch.isErr()) throw new Error('expected error')
    expect(mismatch.error).toBe('IDEMPOTENCY_MISMATCH')
  })

  test('unknown emails still resolve without leaking registration state', async () => {
    const result = await requestPasswordResetWithIdempotency('ghost@example.com', db, {
      idempotencyKey: 'ghost-key',
    })
    expect(result.isOk()).toBe(true)

    const records = await db.select().from(schema.idempotencyKeys)
    expect(records).toHaveLength(1)

    const events = await db.select().from(schema.outboxEvents)
    const resetEvents = events.filter((event) => event.type === PASSWORD_RESET_REQUESTED_EVENT)
    expect(resetEvents).toHaveLength(0)
  })
})
