import { Elysia } from 'elysia'

export const securityHeaders = (isProduction = false) =>
  new Elysia({ name: 'security-headers' }).onRequest(({ set }) => {
    set.headers['X-Content-Type-Options'] = 'nosniff'
    set.headers['X-Frame-Options'] = 'DENY'
    set.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    // 与 nginx-web.template 保持一致（API 不返回 HTML, 但仍统一响应头）
    set.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
    if (isProduction) {
      set.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
      // API 响应均为 JSON(生产 /docs 关闭), 锁死到 none;
      // 开发态 /docs(openapi UI)需要脚本/样式, 不加 CSP。
      set.headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'"
    }
  })
