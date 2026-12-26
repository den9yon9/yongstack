// ESLint 本地插件: apps 路由层禁止跨域编排(方案 A)
//
// 口径(见 CONTRIBUTE.md §4.2):
// - apps 表现层(worker 除外)可以直调"单个 domain"的读/写;
// - 出现 2 个及以上 domain(含 audit)必须进 usecases/;
// - 已经调用 usecase 时, withAudit/recordAudit 应留在 usecase 内;
// - apps 不得直接使用 withTransaction / withAudit / withIdempotency(事务/幂等边界属于 usecase)。
//
// 这是文件级启发式规则: 一个文件只服务一个资源时最准确。
// worker 是 outbox/维护任务的组合根, 允许跨域消费, 因此排除。
// 动态 import / re-export 等已知绕过路径记录在 docs/architecture-constraints.md。
'use strict'

import { readdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url)) + '/..'

function loadWorkspaceNames(dir) {
  const names = new Set()
  for (const entry of readdirSync(`${ROOT}/${dir}`, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    try {
      const pkg = JSON.parse(readFileSync(`${ROOT}/${dir}/${entry.name}/package.json`, 'utf8'))
      if (typeof pkg.name === 'string') names.add(pkg.name)
    } catch {
      // 没有 package.json 的目录(如 README)直接跳过
    }
  }
  return names
}

let domainNames = null
let usecaseNames = null

function getDomainNames() {
  if (domainNames === null) domainNames = loadWorkspaceNames('domains')
  return domainNames
}

function getUsecaseNames() {
  if (usecaseNames === null) usecaseNames = loadWorkspaceNames('usecases')
  return usecaseNames
}

const APP_FILE_RE = /\/apps\/[^/]+\/src\/.+\.ts$/
const WORKER_FILE_RE = /\/apps\/worker\//
const TEST_FILE_RE = /\.(test|spec)\.ts$/
const PACKAGE_RE = /^@yongstack\/[a-z0-9-]+$/

// 只统计根包名; `@yongstack/user/model` 这类契约子路径不算 domain 调用。
function packageName(source) {
  return PACKAGE_RE.test(source) ? source : null
}

// `import type {...}` / `import { type A }` 不参与编排判定。
function isTypeOnlyImport(node) {
  if (node.importKind === 'type') return true
  if (node.specifiers.length === 0) return false
  return node.specifiers.every((specifier) => specifier.importKind === 'type')
}

const rule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Forbid cross-domain orchestration, withTransaction and misplaced audit calls in apps route files',
    },
    messages: {
      crossDomain:
        'Cross-domain orchestration in apps presentation code: this file imports {{domains}}. Move the composition into a usecase (extend an existing usecases/<name>; create a package only for a new bounded context). See CONTRIBUTE.md §4.2.',
      auditWithUsecase:
        'Audit in apps presentation code is forbidden when it already delegates to {{usecase}}. Move withAudit/recordAudit into that usecase so the audit and the business write share one transaction. See CONTRIBUTE.md §4.2.',
      withTransaction:
        'withTransaction is forbidden in apps presentation code. Atomic cross-domain writes belong in usecases/<name>; call one usecase instead.',
      withAudit:
        'withAudit is forbidden in apps presentation code. Put the business write + audit into a usecase so every caller is audited consistently.',
      withIdempotency:
        'withIdempotency is forbidden in apps presentation code. The idempotency transaction boundary belongs in usecases/<name>; the controller only forwards the Idempotency-Key header. See CONTRIBUTE.md §幂等.',
    },
  },
  create(context) {
    if (!APP_FILE_RE.test(context.filename)) return {}
    if (WORKER_FILE_RE.test(context.filename)) return {}
    if (TEST_FILE_RE.test(context.filename)) return {}

    const domains = []
    let firstUsecase = null
    let auditImport = null

    return {
      ImportDeclaration(node) {
        if (isTypeOnlyImport(node)) return
        const name = packageName(node.source.value)
        if (name === null) return

        if (getDomainNames().has(name)) {
          if (!domains.some((entry) => entry.name === name)) {
            domains.push({ name, node })
          }
          if (name === '@yongstack/audit') auditImport = node
          return
        }
        if (firstUsecase === null && getUsecaseNames().has(name)) {
          firstUsecase = { name, node }
        }
      },
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'Identifier') return
        if (callee.name === 'withTransaction') {
          context.report({ node, messageId: 'withTransaction' })
        }
        if (callee.name === 'withAudit') {
          context.report({ node, messageId: 'withAudit' })
        }
        if (callee.name === 'withIdempotency') {
          context.report({ node, messageId: 'withIdempotency' })
        }
      },
      'Program:exit'() {
        if (domains.length > 1) {
          const names = [...new Set(domains.map((entry) => entry.name))]
          // 报在第二个 domain 的 import 上, 便于定位
          context.report({
            node: domains[1].node,
            messageId: 'crossDomain',
            data: { domains: names.join(', ') },
          })
        }
        if (auditImport !== null && firstUsecase !== null) {
          context.report({
            node: auditImport,
            messageId: 'auditWithUsecase',
            data: { usecase: firstUsecase.name },
          })
        }
      },
    }
  },
}

export default { rules: { 'no-cross-domain': rule } }
