import { describe, expect, test } from 'bun:test'

import { redactQueueValue } from './queue'

describe('queue detail redaction', () => {
  test('masks sensitive keys and token query parameters recursively', () => {
    const redacted = redactQueueValue({
      to: 'user@example.com',
      vars: {
        url: 'https://app.example.com/reset-password?token=secret-token&lang=en',
        password: 'pw',
      },
      token: 'raw',
      nested: [{ code: '123456', ok: true }],
    })

    expect(redacted).toEqual({
      to: 'user@example.com',
      vars: {
        url: 'https://app.example.com/reset-password?token=[REDACTED]&lang=en',
        password: '[REDACTED]',
      },
      token: '[REDACTED]',
      nested: [{ code: '[REDACTED]', ok: true }],
    })
  })

  test('caps recursion depth', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } } }
    expect(JSON.stringify(redactQueueValue(deep))).toContain('[TRUNCATED]')
  })
})
