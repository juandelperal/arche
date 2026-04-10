import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockReadFile = vi.fn()

vi.mock('fs/promises', () => ({
  readFile: (...args: unknown[]) => mockReadFile(...args),
}))

import {
  extraEnvRecordToDockerEnv,
  isReservedWorkspaceEnvKey,
  loadWorkspaceExtraEnv,
  parseDotenvContent,
} from '../workspace-container-env'

describe('workspace-container-env', () => {
  describe('parseDotenvContent', () => {
    it('returns empty object for empty or whitespace input', () => {
      expect(parseDotenvContent('')).toEqual({})
      expect(parseDotenvContent('   \n\t  ')).toEqual({})
    })

    it('skips comments and blank lines', () => {
      expect(
        parseDotenvContent(`
# comment
FOO=bar

  # another
BAZ=qux
`),
      ).toEqual({ FOO: 'bar', BAZ: 'qux' })
    })

    it('supports export prefix and quoted values', () => {
      expect(parseDotenvContent(`export A=1\nB="x y"\nC='z'`)).toEqual({
        A: '1',
        B: 'x y',
        C: 'z',
      })
    })

    it('ignores lines without valid key', () => {
      expect(parseDotenvContent('=nope\n1BAD=a\nOK=1')).toEqual({ OK: '1' })
    })

    it('allows empty value', () => {
      expect(parseDotenvContent('EMPTY=')).toEqual({ EMPTY: '' })
    })
  })

  describe('isReservedWorkspaceEnvKey', () => {
    it('reserves exact keys and prefixes', () => {
      expect(isReservedWorkspaceEnvKey('HOME')).toBe(true)
      expect(isReservedWorkspaceEnvKey('PATH')).toBe(true)
      expect(isReservedWorkspaceEnvKey('XDG_DATA_HOME')).toBe(true)
      expect(isReservedWorkspaceEnvKey('OPENCODE_SERVER_PASSWORD')).toBe(true)
      expect(isReservedWorkspaceEnvKey('WORKSPACE_AGENT_PORT')).toBe(true)
    })

    it('allows application keys', () => {
      expect(isReservedWorkspaceEnvKey('AWS_ACCESS_KEY_ID')).toBe(false)
      expect(isReservedWorkspaceEnvKey('ODOO_URL')).toBe(false)
    })
  })

  describe('extraEnvRecordToDockerEnv', () => {
    it('sorts keys for stable output', () => {
      expect(extraEnvRecordToDockerEnv({ z: '1', a: '2' })).toEqual(['a=2', 'z=1'])
    })
  })

  describe('loadWorkspaceExtraEnv', () => {
    const originalUsersPath = process.env.ARCHE_USERS_PATH

    beforeEach(() => {
      process.env.ARCHE_USERS_PATH = '/opt/arche/test-users'
      mockReadFile.mockReset()
    })

    afterEach(() => {
      if (originalUsersPath === undefined) {
        delete process.env.ARCHE_USERS_PATH
      } else {
        process.env.ARCHE_USERS_PATH = originalUsersPath
      }
    })

    it('returns empty when both files are missing', async () => {
      const err = Object.assign(new Error('ENOENT'), { code: 'ENOENT' as const })
      mockReadFile.mockRejectedValue(err)

      await expect(loadWorkspaceExtraEnv('alice')).resolves.toEqual({})
    })

    it('merges global then user with override and drops reserved keys', async () => {
      mockReadFile.mockImplementation(async (path: string) => {
        if (path === '/opt/arche/test-users/workspace.env') {
          return 'AWS_REGION=us-east-1\nHOME=hijack\nSHARED=global\n'
        }
        if (path === '/opt/arche/test-users/alice/workspace.env') {
          return 'SHARED=user\nFOO=bar\nOPENCODE_X=bad\n'
        }
        throw Object.assign(new Error('unexpected'), { code: 'ENOENT' })
      })

      await expect(loadWorkspaceExtraEnv('alice')).resolves.toEqual({
        AWS_REGION: 'us-east-1',
        SHARED: 'user',
        FOO: 'bar',
      })
    })
  })
})
