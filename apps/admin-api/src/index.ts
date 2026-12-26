import { cors } from '@elysiajs/cors'
import { openapi } from '@elysiajs/openapi'
import { Type } from '@sinclair/typebox'
import {
  createMetrics,
  healthCheck,
  httpMetricsPlugin,
  livenessCheck,
  metricPath,
  registerHttpMetrics,
  renderMetrics,
  requestLogger,
  securityHeaders,
  startServer,
} from '@yongstack/http'
import { createErrorReporter } from '@yongstack/observability'
import { getRequestId } from '@yongstack/shared'
import { Elysia } from 'elysia'

import { type AdminAppOptions, createAdminDeps } from './deps'
import { createEnv } from './env'
import { createPlugins } from './plugins'
import { createAuditRoutes } from './routes/audit'
import { createAuthRoutes } from './routes/auth'
import { createFileRoutes } from './routes/file'
import { createOutboxRoutes } from './routes/outbox'
import { createQueueRoutes } from './routes/queue'
import { createRoleRoutes } from './routes/role'
import { createSettingsRoutes } from './routes/settings'
import { createUserRoutes } from './routes/user'

const InfoResponse = Type.Object({
  service: Type.String(),
  version: Type.String(),
  runtime: Type.String(),
})

export function buildApp(options: AdminAppOptions) {
  const errorReporter = createErrorReporter({
    dsn: options.sentryDsn,
    environment: options.sentryEnvironment,
    release: options.sentryRelease,
    logger: options.logger,
  })
  const metrics = createMetrics()
  const httpMetrics = registerHttpMetrics(metrics)
  const plugins = createPlugins(options)
  const enableDocs = !options.isProduction
  return new Elysia({
    cookie: { secrets: options.sessionSecret, sign: [options.sessionCookieName] },
  })
    .use(httpMetricsPlugin(httpMetrics))
    .use(requestLogger(options.logger))
    .onError({ as: 'global' }, ({ error, request }) => {
      const path = new URL(request.url).pathname
      httpMetrics.httpErrors.inc({ method: request.method, path: metricPath(path) })
      errorReporter.captureException(error, {
        requestId: getRequestId(),
        path,
      })
    })
    .onStop(async () => {
      await errorReporter.flush()
      // session 连接由 redisPlugin 关闭; queue 连接由组装根收尾(测试中两者可能复用同一实例)
      if (plugins.queueRedis !== plugins.sessionRedis) await plugins.queueRedis.quit()
    })
    .use(securityHeaders(options.isProduction))
    .use(plugins.redisPlugin)
    .use(plugins.dbPlugin)
    .use(plugins.sessionPlugin)
    .use(plugins.localePlugin)
    .use(
      cors({
        origin: options.corsOrigin,
        credentials: true,
        exposeHeaders: ['x-request-id', 'retry-after'],
      }),
    )
    .use(
      enableDocs
        ? openapi({
            path: '/docs',
            documentation: {
              info: { title: 'Yongstack Admin API', version: '0.1.0' },
            },
          })
        : new Elysia(),
    )
    .use(createAuthRoutes(plugins))
    .use(createSettingsRoutes(plugins))
    .use(createUserRoutes(plugins))
    .use(createFileRoutes(plugins))
    .use(createAuditRoutes(plugins))
    .use(createOutboxRoutes(plugins))
    .use(createQueueRoutes(plugins))
    .use(createRoleRoutes(plugins))
    .get(
      '/info',
      () => ({
        service: 'yongstack-admin-api',
        version: '0.1.0',
        runtime: `bun ${Bun.version}`,
      }),
      {
        response: { 200: InfoResponse },
        detail: { tags: ['System'], summary: 'Service metadata' },
      },
    )
    .get('/health/live', () => livenessCheck())
    .get('/health/ready', ({ db, redis }) =>
      healthCheck({ db, redis: [redis, plugins.queueRedis] }),
    )
    .get('/health', ({ db, redis }) => healthCheck({ db, redis: [redis, plugins.queueRedis] }))
    .get(
      '/metrics',
      async () =>
        new Response(await renderMetrics(metrics), {
          headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' },
        }),
      {
        detail: {
          tags: ['System'],
          summary: 'Prometheus 指标端点(Bun/HTTP 计数, text/plain)',
          description: '供监控平台抓取, 无鉴权(通常由内网/监控白名单访问)。',
        },
      },
    )
}

if (import.meta.main) {
  const env = createEnv()
  const deps = createAdminDeps(env)
  startServer(buildApp(deps), {
    serviceName: 'admin',
    port: Number(env.ADMIN_PORT),
    logger: deps.logger,
    maxRequestBodySize: Number(env.MAX_BODY_BYTES),
  })
}

export type App = ReturnType<typeof buildApp>
