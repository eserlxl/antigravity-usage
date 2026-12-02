/**
 * Tests for cron installer module
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { execSync } from 'child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  installCronJob,
  uninstallCronJob,
  isCronJobInstalled,
  getCronStatus,
  isCronSupported
} from '../../src/wakeup/cron-installer.js'

vi.mock('child_process', async (importOriginal) => ({
  ...await importOriginal<typeof import('child_process')>(),
  execSync: vi.fn()
}))

describe('Cron Installer', () => {
  function readCrontab(): string {
    return readFileSync(join(homedir(), 'crontab.txt'), 'utf8')
  }

  beforeEach(() => {
    if (!isCronSupported()) return

    const bin = join(homedir(), 'bin')
    mkdirSync(bin)
    writeFileSync(join(bin, 'crontab'), `#!/bin/sh
case "$1" in
  -l) exec /bin/cat "$HOME/crontab.txt" ;;
  -) exec /bin/cat > "$HOME/crontab.txt" ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 })
    vi.mocked(execSync).mockReturnValue(join(homedir(), 'npm-global', 'bin'))
    vi.stubEnv('PATH', bin)
  })

  describe('isCronSupported', () => {
    it('recognizes platforms with cron support', () => {
      expect(isCronSupported()).toBe(['darwin', 'linux'].includes(process.platform))
    })
  })

  describe('installCronJob', () => {
    it('should install a cron job successfully', { skip: !isCronSupported() }, async () => {
      const cronExpression = '0 9 * * *'
      const result = await installCronJob(cronExpression)
      
      expect(result.success).toBe(true)
      expect(result.cronExpression).toBe(cronExpression)
      
      // Verify it's actually in crontab
      const crontab = readCrontab()
      expect(crontab).toContain('antigravity-usage wakeup trigger --scheduled')
      expect(crontab).toContain('antigravity-usage-wakeup')
    })
    
    it('should add PATH to crontab', { skip: !isCronSupported() }, async () => {
      const cronExpression = '0 9 * * *'
      await installCronJob(cronExpression)
      
      const crontab = readCrontab()
      expect(crontab).toMatch(/^PATH=/m)
    })
    
    it('should use simple portable command', { skip: !isCronSupported() }, async () => {
      const cronExpression = '0 9 * * *'
      await installCronJob(cronExpression)
      
      const crontab = readCrontab()
      // Should NOT contain absolute paths to node
      expect(crontab).toContain('antigravity-usage wakeup trigger --scheduled')
      // Should be the simple command on the scheduled line
      const cronLine = crontab.split('\n').find(line => line.includes('antigravity-usage-wakeup'))
      expect(cronLine).toBeTruthy()
      expect(cronLine).toMatch(/^\d+ \d+ \* \* \* antigravity-usage/)
    })
    
    it('should replace existing cron job', { skip: !isCronSupported() }, async () => {
      // Install first cron job
      await installCronJob('0 9 * * *')
      
      // Install second one with different time
      await installCronJob('0 10 * * *')
      
      const crontab = readCrontab()
      const cronLines = crontab.split('\n').filter(line => line.includes('antigravity-usage-wakeup'))
      
      // Should only have one entry
      expect(cronLines.length).toBe(1)
      // Should have the new time
      expect(cronLines[0]).toContain('0 10 * * *')
    })
    
    it('should return error on Windows', async () => {
      const platform = process.platform
      try {
        Object.defineProperty(process, 'platform', { value: 'win32' })
        const result = await installCronJob('0 9 * * *')
        expect(result.success).toBe(false)
        expect(result.error).toContain('not supported')
        expect(result.manualInstructions).toBeTruthy()
      } finally {
        Object.defineProperty(process, 'platform', { value: platform })
      }
    })
  })

  describe('uninstallCronJob', () => {
    it('should remove installed cron job', { skip: !isCronSupported() }, async () => {
      const existing = 'PATH=/example/bin\n15 6 * * * other-job\n'
      writeFileSync(join(homedir(), 'crontab.txt'), existing)
      await installCronJob('0 9 * * *')
      
      // Then uninstall
      const success = await uninstallCronJob()
      
      expect(success).toBe(true)
      
      // Verify it's removed
      const installed = await isCronJobInstalled()
      expect(installed).toBe(false)
      expect(readCrontab()).toBe(existing)
    })
    
    it('should return true when no job is installed', { skip: !isCronSupported() }, async () => {
      const success = await uninstallCronJob()
      expect(success).toBe(true)
    })
  })
  
  describe('isCronJobInstalled', () => {
    it('should return false when not installed', { skip: !isCronSupported() }, async () => {
      const installed = await isCronJobInstalled()
      expect(installed).toBe(false)
    })
    
    it('should return true when installed', { skip: !isCronSupported() }, async () => {
      await installCronJob('0 9 * * *')
      
      const installed = await isCronJobInstalled()
      expect(installed).toBe(true)
    })
  })
  
  describe('getCronStatus', () => {
    it('should return not installed status', { skip: !isCronSupported() }, async () => {
      const status = await getCronStatus()
      expect(status.installed).toBe(false)
    })
    
    it('should return installed status with details', { skip: !isCronSupported() }, async () => {
      const cronExpression = '30 14 * * *'
      await installCronJob(cronExpression)
      
      const status = await getCronStatus()
      expect(status.installed).toBe(true)
      expect(status.cronExpression).toBe(cronExpression)
      expect(status.nextRun).toBeTruthy()
    })
  })
  
  describe('PATH Detection', () => {
    it('should detect node bin directory', { skip: !isCronSupported() }, async () => {
      await installCronJob('0 9 * * *')
      
      const crontab = readCrontab()
      const pathLine = crontab.split('\n').find(line => line.startsWith('PATH='))
      
      expect(pathLine).toBeTruthy()
      
      // Should include node's bin directory
      const nodeBinDir = process.execPath.substring(0, process.execPath.lastIndexOf('/'))
      expect(pathLine).toContain(nodeBinDir)
    })
    
    it('should include standard paths', { skip: !isCronSupported() }, async () => {
      await installCronJob('0 9 * * *')
      
      const crontab = readCrontab()
      const pathLine = crontab.split('\n').find(line => line.startsWith('PATH='))
      
      expect(pathLine).toContain('/usr/local/bin')
      expect(pathLine).toContain('/usr/bin')
      expect(pathLine).toContain('/bin')
    })
    
    it('should include npm global bin on macOS/Linux', { skip: !isCronSupported() }, async () => {
      await installCronJob('0 9 * * *')
      
      const pathLine = readCrontab().split('\n').find(line => line.startsWith('PATH='))
      expect(execSync).toHaveBeenCalledWith('npm bin -g', expect.anything())
      expect(pathLine).toContain(join(homedir(), 'npm-global', 'bin'))
    })
  })
})
