/**
 * Tests for token storage
 */

import { describe, it, expect } from 'vitest'
import { deleteTokens, hasTokens, loadTokens, saveTokens } from '../../src/google/storage.js'

describe('storage', () => {
  it('saves, loads and deletes tokens in the active account', () => {
    const tokens = {
      accessToken: 'test-access',
      refreshToken: 'test-refresh',
      expiresAt: 123456789,
      email: 'test@example.com'
    }
    expect(hasTokens()).toBe(false)
    saveTokens(tokens)
    expect(loadTokens()).toEqual(tokens)
    expect(deleteTokens()).toBe(true)
    expect(loadTokens()).toBeNull()
  })
})
