/**
 * Cache policy for the built SPA.
 *
 * The shell (`index.html`) is the only file that names the current asset
 * hashes, so caching it is what makes a browser render a previous deployment
 * after a release: the cached shell points at chunks the new deployment no
 * longer serves. It must never be stored.
 *
 * Everything Vite writes under `assets/` is content-hashed and therefore safe to
 * keep forever — that is what keeps the dashboard fast without re-downloading
 * unchanged bundles.
 */

export const HTML_CACHE_CONTROL = 'no-store, no-cache, must-revalidate'
export const ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable'
export const NO_STORE = 'no-store'

/** The slice of a response this module needs; keeps it testable without Express. */
export interface HeaderSink {
  setHeader(name: string, value: string): void
}

export function setHtmlCacheHeaders(res: HeaderSink): void {
  res.setHeader('Cache-Control', HTML_CACHE_CONTROL)
  // Vercel's edge reads CDN-Cache-Control in preference to Cache-Control, so a
  // shell that only set Cache-Control could still be held and re-served stale.
  res.setHeader('CDN-Cache-Control', NO_STORE)
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
}

/** `true` for Vite's content-hashed output, which is immutable by construction. */
export function isImmutableAsset(filePath: string): boolean {
  return filePath.split(/[\\/]/).includes('assets')
}

export function setStaticCacheHeaders(res: HeaderSink, filePath: string): void {
  if (filePath.endsWith('.html')) {
    setHtmlCacheHeaders(res)
    return
  }
  if (isImmutableAsset(filePath)) {
    res.setHeader('Cache-Control', ASSET_CACHE_CONTROL)
    return
  }
  if (filePath.endsWith('version.json')) {
    // The update check compares this against the running bundle; a cached copy
    // would always answer "current".
    res.setHeader('Cache-Control', NO_STORE)
    res.setHeader('CDN-Cache-Control', NO_STORE)
  }
}
