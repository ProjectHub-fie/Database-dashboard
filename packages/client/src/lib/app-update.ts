import { APP_VERSION, shellIsStale } from './version'

/**
 * Stale-deployment detection and recovery.
 *
 * Two failures need handling, and they have different recovery costs:
 *
 *  - A cached HTML shell renders an old UI on first visit. The shell is served
 *    with `no-store` now, but a tab can still hold one (back/forward cache,
 *    restored mobile session), so the running build is compared against
 *    `version.json` and the operator is offered a reload.
 *  - A dynamic import (or a module preload) points at a chunk that the current
 *    deployment no longer ships. `vite:preloadError` reports it; a reload is the
 *    only fix, and it is attempted once per build so a broken deployment cannot
 *    trap the tab in a reload loop.
 */

export type UpdateState = 'current' | 'stale' | 'unknown'

export interface DeployedVersion {
  version: string
  builtAt?: string
}

const RECOVERY_KEY = 'dbh:chunk-recovery'

/**
 * How long a recovery attempt blocks the next one. Long enough that a reload
 * loop is impossible, short enough that a genuinely transient failure can be
 * retried later in the same tab.
 */
export const RECOVERY_COOLDOWN_MS = 60_000

export function parseVersionPayload(raw: unknown): DeployedVersion | null {
  if (!raw || typeof raw !== 'object') return null
  const version = (raw as { version?: unknown }).version
  if (typeof version !== 'string' || version.length === 0) return null
  const builtAt = (raw as { builtAt?: unknown }).builtAt
  return { version, builtAt: typeof builtAt === 'string' ? builtAt : undefined }
}

export function resolveUpdateState(
  running: string,
  deployed: string | null,
  shellStale = false,
): UpdateState {
  if (shellStale) return 'stale'
  if (!deployed) return 'unknown'
  return deployed === running ? 'current' : 'stale'
}

/** Reads `version.json` with caching disabled; `null` when it is unavailable. */
export async function fetchDeployedVersion(fetcher: typeof fetch = fetch): Promise<DeployedVersion | null> {
  try {
    const res = await fetcher('/version.json', {
      cache: 'no-store',
      headers: { accept: 'application/json' },
    })
    if (!res.ok) return null
    return parseVersionPayload(await res.json())
  } catch {
    // Offline, a dev server without the emitted file, or an HTML fallback:
    // "unknown" keeps the running app instead of prompting a pointless reload.
    return null
  }
}

export async function checkForUpdate(fetcher: typeof fetch = fetch): Promise<UpdateState> {
  const deployed = await fetchDeployedVersion(fetcher)
  return resolveUpdateState(APP_VERSION, deployed?.version ?? null, shellIsStale())
}

interface RecoveryMarker {
  version: string
  at: number
}

export interface RecoveryDeps {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  now: () => number
  reload: () => void
}

export function readRecoveryMarker(storage: Pick<Storage, 'getItem'>): RecoveryMarker | null {
  try {
    const raw = storage.getItem(RECOVERY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<RecoveryMarker>
    if (typeof parsed.version !== 'string' || typeof parsed.at !== 'number') return null
    return { version: parsed.version, at: parsed.at }
  } catch {
    return null
  }
}

/**
 * A reload is allowed when the tab has not already tried to recover *this*
 * build within the cooldown window. A new deployment has a new version, so its
 * first broken chunk still gets its own attempt.
 */
export function shouldAttemptRecovery(
  marker: RecoveryMarker | null,
  version: string,
  now: number,
  cooldownMs = RECOVERY_COOLDOWN_MS,
): boolean {
  if (!marker) return true
  if (marker.version !== version) return true
  return now - marker.at > cooldownMs
}

function defaultDeps(): RecoveryDeps {
  return {
    storage: window.sessionStorage,
    now: () => Date.now(),
    reload: () => window.location.reload(),
  }
}

/**
 * One controlled recovery for a missing chunk: mark the attempt, then reload
 * into the current deployment. Returns `exhausted` when an attempt was already
 * made, so the caller shows an error instead of reloading again.
 */
export function recoverFromStaleChunk(deps: RecoveryDeps = defaultDeps()): 'reloading' | 'exhausted' {
  const now = deps.now()
  if (!shouldAttemptRecovery(readRecoveryMarker(deps.storage), APP_VERSION, now)) return 'exhausted'
  try {
    deps.storage.setItem(RECOVERY_KEY, JSON.stringify({ version: APP_VERSION, at: now }))
  } catch {
    // Private mode or a full quota: recovering matters more than the marker.
  }
  deps.reload()
  return 'reloading'
}
