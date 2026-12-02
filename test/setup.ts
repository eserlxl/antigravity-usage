import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, vi } from 'vitest'

let home: string

// Worker threads can cache the host home directory even after HOME changes.
vi.mock(import('node:os'), async (importOriginal) => ({
  ...await importOriginal(),
  homedir: () => home
}))

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'antigravity-usage-test-home-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  vi.stubEnv('XDG_CONFIG_HOME', join(home, '.config'))
  vi.stubEnv('APPDATA', join(home, 'AppData', 'Roaming'))
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})
