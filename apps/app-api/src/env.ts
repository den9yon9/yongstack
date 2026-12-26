import { type StaticDecode, Type } from '@sinclair/typebox'
import { parseEnv } from '@yongstack/shared'
import { smsEnvSchema } from '@yongstack/sms'
import { storageEnvSchema } from '@yongstack/storage'

const corsOrigin = Type.Transform(Type.String({ default: 'http://localhost:5173' }))
  .Decode((raw: string) => {
    const s = raw.trim()
    if (s === '*') return true
    const list = s
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x.length > 0)
    if (list.length === 0) return true
    if (list.length === 1) return list[0] as string
    return list
  })
  .Encode((v) => (typeof v === 'boolean' ? '*' : Array.isArray(v) ? v.join(',') : v))

const trustProxy = Type.Transform(Type.String({ default: 'false' }))
  .Decode((raw: string) => raw.trim() === 'true')
  .Encode((v) => (v ? 'true' : 'false'))

const appEnvSchema = Type.Object({
  DATABASE_URL: Type.String({ format: 'uri' }),
  // session + 限流共用一个实例(只放带 TTL 的 key)
  REDIS_SESSION_URL: Type.String({ format: 'uri' }),
  SESSION_SECRET: Type.String({ minLength: 32 }),
  NODE_ENV: Type.Union(
    [Type.Literal('development'), Type.Literal('production'), Type.Literal('test')],
    {
      default: 'development',
    },
  ),
  LOG_LEVEL: Type.Union(
    [
      Type.Literal('debug'),
      Type.Literal('info'),
      Type.Literal('warn'),
      Type.Literal('error'),
      Type.Literal('silent'),
    ],
    { default: 'info' },
  ),
  CORS_ORIGIN: corsOrigin,
  TRUST_PROXY: trustProxy,
  APP_PORT: Type.String({ pattern: '^\\d+$' }),
  // 无请求语言线索时的回退语言(错误响应 message / 限流文案)
  DEFAULT_LOCALE: Type.Union([Type.Literal('en'), Type.Literal('zh-CN')], { default: 'en' }),
  // 认证接口限流(次/分钟): 注册/登录共用
  AUTH_RATE_LIMIT_PER_MINUTE: Type.String({ pattern: '^\\d+$', default: '20' }),
  // 通用业务接口限流(次/分钟): 文件上传等写接口使用, 按用户/IP 计数
  API_RATE_LIMIT_PER_MINUTE: Type.String({ pattern: '^\\d+$', default: '120' }),
  // 请求体上限(字节): Bun 流式接收阶段拒绝超限(413), 先于业务层缓冲进内存。
  // 默认等于 upload.maxBytes 设置的 schema 上限(100MB), 保证默认配置不被传输层拒绝;
  // 上传体积的业务规则仍由运行时设置控制。调低时须保证 > upload.maxBytes。
  MAX_BODY_BYTES: Type.String({ pattern: '^\\d+$', default: '104857600' }),
  // 验证码 HMAC 密钥; 未设置时回退 SESSION_SECRET
  PHONE_CODE_SECRET: Type.Optional(Type.String({ minLength: 32 })),
  // 仅开发/测试: 固定验证码, 便于 e2e; 生产禁止
  SMS_DEV_CODE: Type.Optional(Type.String({ pattern: '^\\d{6}$' })),
  // 错误上报(可选): 未配置 DSN 时 no-op, 不影响本地/CI
  SENTRY_DSN: Type.Optional(Type.String({ format: 'uri' })),
  SENTRY_ENVIRONMENT: Type.Optional(Type.String({ maxLength: 100 })),
  SENTRY_RELEASE: Type.Optional(Type.String({ maxLength: 100 })),
  ...smsEnvSchema.properties,
  ...storageEnvSchema.properties,
})

export type AppEnv = StaticDecode<typeof appEnvSchema>

export function createEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const env = parseEnv(appEnvSchema, source)
  // credentials: true 是无条件的, "*" 在语义上永远非法 (dev 反射任意 Origin 同样危险)
  if (env.CORS_ORIGIN === true) {
    throw new Error(
      '[ENV] CORS_ORIGIN cannot be "*" while credentials are enabled; set an explicit origin or comma-separated allowlist',
    )
  }
  if (env.NODE_ENV === 'production' && env.SMS_DEV_CODE !== undefined) {
    throw new Error('[ENV] SMS_DEV_CODE is forbidden in production')
  }
  return env
}
