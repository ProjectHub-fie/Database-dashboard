import { describe, expect, it } from 'vitest'
import {
  RECOVERY_COOLDOWN_MS,
  fetchDeployedVersion,
  parseVersionPayload,
  readRecoveryMarker,
  recoverFromStaleChunk,
  resolveUpdateState,
  shouldAttemptRecovery,
} from './app-update'
import { APP_VERSION } from './version'

function memoryStorage(seed?: string) {
  const map = new Map<string, string>()
  if (seed !== undefined) map.set('dbh:chunk-recovery', seed)
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  }
}

describe('parseVersionPayload', () => {
  it('reads a well-formed payload', () => {
    expect(parseVersionPayload({ version: 'abc123', builtAt: '2026-01-01T00:00:00.000Z' })).toEqual({
      version: 'abc123',
      builtAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('rejects anything that cannot identify a deployment', () => {
    expect(parseVersionPayload(null)).toBeNull()
    expect(parseVersionPayload('abc')).toBeNull()
    expect(parseVersionPayload({})).toBeNull()
    expect(parseVersionPayload({ version: '' })).toBeNull()
    expect(parseVersionPayload({ version: 42 })).toBeNull()
  })
})

describe('resolveUpdateState', () => {
  it('reports current when the deployment serves this build', () => {
    expect(resolveUpdateState('abc', 'abc')).toBe('current')
  })

  it('reports stale when the deployment moved on', () => {
    expect(resolveUpdateState('abc', 'def')).toBe('stale')
  })

  it('reports stale when the shell was rendered by another build', () => {
    // Cached HTML plus the bundle it did not name: the state that used to show
    // the previous deployment.
    expect(resolveUpdateState('abc', 'abc', true)).toBe('stale')
  })

  it('stays unknown without a readable version file', () => {
    expect(resolveUpdateState('abc', null)).toBe('unknown')
  })
})

describe('fetchDeployedVersion', () => {
  it('requests version.json with caching disabled', async () => {
    let seen: { url: string; init?: RequestInit } | undefined
    const fetcher = (async (url: string, init?: RequestInit) => {
      seen = { url, init }
      return new Response(JSON.stringify({ version: 'deployed-1' }), { status: 200 })
    }) as unknown as typeof fetch

    await expect(fetchDeployedVersion(fetcher)).resolves.toEqual({ version: 'deployed-1', builtAt: undefined })
    expect(seen?.url).toBe('/version.json')
    expect(seen?.init?.cache).toBe('no-store')
  })

  it('returns null for a missing file instead of guessing', async () => {
    const fetcher = (async () => new Response('not found', { status: 404 })) as unknown as typeof fetch
    await expect(fetchDeployedVersion(fetcher)).resolves.toBeNull()
  })

  it('returns null when an HTML fallback is served', async () => {
    const fetcher = (async () =>
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as unknown as typeof fetch
    await expect(fetchDeployedVersion(fetcher)).resolves.toBeNull()
  })

  it('returns null when the network is down', async () => {
    const fetcher = (async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    await expect(fetchDeployedVersion(fetcher)).resolves.toBeNull()
  })
})

describe('recovery attempts', () => {
  it('allows the first attempt for a build', () => {
    expect(shouldAttemptRecovery(null, 'abc', 1_000)).toBe(true)
  })

  it('blocks a second attempt for the same build inside the cooldown', () => {
    // Without this guard a deployment whose chunks 404 would reload forever.
    expect(shouldAttemptRecovery({ version: 'abc', at: 1_000 }, 'abc', 1_000 + RECOVERY_COOLDOWN_MS - 1)).toBe(false)
  })

  it('allows a retry after the cooldown', () => {
    expect(shouldAttemptRecovery({ version: 'abc', at: 1_000 }, 'abc', 1_000 + RECOVERY_COOLDOWN_MS + 1)).toBe(true)
  })

  it('gives a newly deployed build its own attempt', () => {
    expect(shouldAttemptRecovery({ version: 'old', at: 1_000 }, 'new', 1_001)).toBe(true)
  })
})

describe('readRecoveryMarker', () => {
  it('ignores an unreadable marker', () => {
    expect(readRecoveryMarker(memoryStorage('not json'))).toBeNull()
    expect(readRecoveryMarker(memoryStorage(JSON.stringify({ version: 1 })))).toBeNull()
  })

  it('reads a marker it wrote', () => {
    expect(readRecoveryMarker(memoryStorage(JSON.stringify({ version: 'abc', at: 5 })))).toEqual({
      version: 'abc',
      at: 5,
    })
  })
})

describe('recoverFromStaleChunk', () => {
  it('reloads once, then reports exhausted instead of looping', () => {
    const storage = memoryStorage()
    let reloads = 0
    const deps = { storage, now: () => 10_000, reload: () => void reloads++ }

    expect(recoverFromStaleChunk(deps)).toBe('reloading')
    expect(reloads).toBe(1)
    expect(readRecoveryMarker(storage)).toEqual({ version: APP_VERSION, at: 10_000 })

    expect(recoverFromStaleChunk({ ...deps, now: () => 10_001 })).toBe('exhausted')
    expect(reloads).toBe(1)
  })

  it('still reloads when the marker cannot be stored', () => {
    let reloads = 0
    const deps = {
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota exceeded')
        },
      },
      now: () => 0,
      reload: () => void reloads++,
    }
    expect(recoverFromStaleChunk(deps)).toBe('reloading')
    expect(reloads).toBe(1)
  })
})
