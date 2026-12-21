import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const WORKSPACE_GROUPS = ['apps', 'packages', 'domains', 'usecases'] as const

const WORKSPACE_ARTIFACTS = [
  'dist',
  '.turbo',
  'coverage',
  '.tanstack',
  'playwright-report',
  'test-results',
  'src/routeTree.gen.ts',
]

function listWorkspaceDirs(): string[] {
  const dirs: string[] = []
  for (const group of WORKSPACE_GROUPS) {
    const groupPath = join(ROOT, group)
    if (!existsSync(groupPath)) continue
    for (const entry of readdirSync(groupPath, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith('.')) {
        dirs.push(join(groupPath, entry.name))
      }
    }
  }
  return dirs
}

const workspaceDirs = listWorkspaceDirs()
const targets = [
  join(ROOT, '.turbo'),
  join(ROOT, 'coverage'),
  join(ROOT, '.tanstack'),
  join(ROOT, 'playwright-report'),
  join(ROOT, 'test-results'),
]

for (const dir of workspaceDirs) {
  for (const artifact of WORKSPACE_ARTIFACTS) {
    targets.push(join(dir, artifact))
  }
  if (existsSync(dir)) {
    for (const entry of readdirSync(dir)) {
      if (entry.endsWith('.tsbuildinfo')) targets.push(join(dir, entry))
    }
  }
}

const removed: string[] = []
for (const target of targets) {
  if (!existsSync(target)) continue
  rmSync(target, { recursive: true, force: true })
  removed.push(relative(ROOT, target))
}

if (removed.length === 0) {
  console.log('[clean] nothing to clean')
} else {
  console.log(`[clean] removed ${removed.length} paths:\n- ${removed.join('\n- ')}`)
}
