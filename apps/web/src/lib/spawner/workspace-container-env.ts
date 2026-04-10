import { getUserDataPath, getUsersBasePath } from '@/lib/runtime/paths'

/**
 * Parse KEY=value lines (dotenv-style). Ignores blank lines and # comments.
 * Optional leading `export ` is stripped. Values may be single- or double-quoted.
 */
export function parseDotenvContent(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      continue
    }
    const withoutExport = trimmed.startsWith('export ')
      ? trimmed.slice(7).trimStart()
      : trimmed
    const eq = withoutExport.indexOf('=')
    if (eq <= 0) {
      continue
    }
    const key = withoutExport.slice(0, eq).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue
    }
    let value = withoutExport.slice(eq + 1)
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    out[key] = value
  }
  return out
}

const RESERVED_ENV_KEYS = new Set(['HOME', 'PATH'])

export function isReservedWorkspaceEnvKey(key: string): boolean {
  if (RESERVED_ENV_KEYS.has(key)) {
    return true
  }
  if (
    key.startsWith('XDG_') ||
    key.startsWith('OPENCODE_') ||
    key.startsWith('WORKSPACE_')
  ) {
    return true
  }
  return false
}

async function readDotenvFile(filePath: string): Promise<Record<string, string>> {
  const { readFile } = await import('fs/promises')
  try {
    const raw = await readFile(filePath, 'utf-8')
    return parseDotenvContent(raw)
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return {}
    }
    throw err
  }
}

/**
 * Loads merged extra env for a workspace container: global workspace.env then
 * per-user {slug}/workspace.env (user overrides). Reserved keys are dropped.
 */
export async function loadWorkspaceExtraEnv(slug: string): Promise<Record<string, string>> {
  const base = getUsersBasePath().replace(/\/+$/, '')
  const globalPath = `${base}/workspace.env`
  const userPath = `${getUserDataPath(slug).replace(/\/+$/, '')}/workspace.env`

  const globalVars = await readDotenvFile(globalPath)
  const userVars = await readDotenvFile(userPath)
  const merged = { ...globalVars, ...userVars }

  const filtered: Record<string, string> = {}
  for (const [key, value] of Object.entries(merged)) {
    if (!isReservedWorkspaceEnvKey(key)) {
      filtered[key] = value
    }
  }
  return filtered
}

export function extraEnvRecordToDockerEnv(extra: Record<string, string>): string[] {
  return Object.keys(extra)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => `${key}=${extra[key]}`)
}
