import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { quotaCommand } from '../../src/commands/quota.js'
import type { LoadCodeAssistResponse } from '../../src/google/cloudcode.js'
import { saveTokens } from '../../src/google/storage.js'
import { resetTokenManager } from '../../src/google/token-manager.js'
import type { QuotaSnapshot } from '../../src/quota/types.js'
import fixture from '../fixtures/google-quota.json'

vi.mock('../../src/local/index.js', () => ({ detectAntigravityProcess: async () => null }))

const expectedModels = [
  { label: 'Claude Sonnet', remainingPercentage: 0, isExhausted: true, resetTime: '2028-04-02T16:00:00Z' },
  { label: 'Gemini 4 Flash', remainingPercentage: 0.375, isExhausted: false, resetTime: '2028-04-02T15:00:00Z' }
]

async function runJsonCommand(summary: Response, codeAssist: LoadCodeAssistResponse = fixture.loadCodeAssist) {
  const request = vi.fn<typeof fetch>()
    .mockRejectedValue(new Error('Unexpected request'))
    .mockResolvedValueOnce(Response.json(codeAssist))
    .mockResolvedValueOnce(Response.json(fixture.fetchAvailableModels))
    .mockResolvedValueOnce(summary)
  vi.stubGlobal('fetch', request)
  const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})

  await quotaCommand({ json: true })

  expect(stdout).toHaveBeenCalledTimes(1)
  const snapshot: QuotaSnapshot = JSON.parse(stdout.mock.calls[0][0])
  return { snapshot, request }
}

describe('quota --json with the Google method', () => {
  beforeEach(() => {
    saveTokens({
      email: 'quota@example.com',
      accessToken: 'test-access',
      refreshToken: 'test-refresh',
      expiresAt: Date.now() + 3_600_000
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    resetTokenManager()
  })

  it('adds group percentages alongside the existing model fractions', async () => {
    const { snapshot, request } = await runJsonCommand(Response.json(fixture.retrieveUserQuotaSummary))

    expect(request).toHaveBeenCalledWith(
      expect.stringMatching(/\/v1internal:retrieveUserQuotaSummary$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ project: 'quota-fixture' }) })
    )
    expect(snapshot).toMatchObject({
      method: 'google',
      email: 'quota@example.com',
      planType: 'example',
      promptCredits: { monthly: 200, available: 150, remainingPercentage: 0.75, usedPercentage: 0.25 },
      models: expectedModels
    })
    expect(snapshot.quotaGroups).toMatchObject([
      {
        displayName: 'Gemini Models',
        description: 'Gemini Flash and Pro',
        buckets: [
          { bucketId: 'gemini-weekly', window: 'weekly', remainingPercentage: 43, resetTime: '2028-04-08T10:00:00Z' },
          { bucketId: 'gemini-5h', window: '5h', remainingPercentage: 100, resetTime: '2028-04-02T15:00:00Z' }
        ]
      },
      {
        displayName: 'Claude and GPT models',
        buckets: [{ displayName: 'Weekly Limit Remaining', description: 'Shared weekly quota', remainingPercentage: 0 }]
      }
    ])
  })

  it('prints the model snapshot when the summary request fails', async () => {
    const { snapshot } = await runJsonCommand(new Response(null, { status: 403 }))

    expect(snapshot).toMatchObject({ method: 'google', models: expectedModels })
    expect(snapshot).not.toHaveProperty('quotaGroups')
  })

  it('uses the consumer project when no project ID is available', async () => {
    const { snapshot, request } = await runJsonCommand(Response.json({ groups: [] }), {})

    expect(request).toHaveBeenCalledWith(
      expect.stringMatching(/\/v1internal:retrieveUserQuotaSummary$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ project: 'aicode-consumers' }) })
    )
    expect(snapshot.quotaGroups).toEqual([])
  })
})
