import { existsSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const ENV_FILE = '.env.production'
const COMPOSE_FILE = 'docker/docker-compose.prod.yml'

const HELP = `用法: bun scripts/prod.ts <command> [...args]

命令:
  up                 启动默认 profile 的服务（docker compose up -d）
  down               停止并移除全部服务，包含 observability profile
  logs               跟随全部服务日志，包含 observability profile
  observability-up   启用 observability profile 并启动（up -d）

示例:
  pnpm prod:up
  pnpm prod:up:build
  pnpm prod:down
  pnpm prod:logs
  pnpm prod:observability:up
`

function fail(message: string): never {
  console.error(`[prod] ${message}`)
  process.exit(1)
}

function buildComposeArgs(command: string, rest: string[]): string[] {
  const base = ['docker', 'compose', '--env-file', ENV_FILE, '-f', COMPOSE_FILE]
  switch (command) {
    case 'up':
      return [...base, 'up', '-d', ...rest]
    case 'down':
      return [...base, '--profile', '*', 'down', ...rest]
    case 'logs':
      return [...base, '--profile', '*', 'logs', '-f', ...rest]
    case 'observability-up':
      return [...base, '--profile', 'observability', 'up', '-d', ...rest]
    default:
      fail(`unknown command: ${command}\n\n${HELP}`)
  }
}

const [command, ...rest] = process.argv.slice(2)
if (command === undefined || command === '--help' || command === '-h') {
  console.log(HELP)
  process.exit(0)
}

const composeArgs = buildComposeArgs(command, rest)

if (!existsSync(join(ROOT, ENV_FILE))) {
  fail(`missing ${ENV_FILE}; copy .env.production.example to ${ENV_FILE} first`)
}

const result = Bun.spawnSync(composeArgs, {
  cwd: ROOT,
  stdin: 'inherit',
  stdout: 'inherit',
  stderr: 'inherit',
})

if (result.exitCode !== 0) process.exit(result.exitCode ?? 1)
