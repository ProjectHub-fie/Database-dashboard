import { describe, expect, it } from 'vitest'
import {
  ASSET_CACHE_CONTROL,
  HTML_CACHE_CONTROL,
  isImmutableAsset,
  setHtmlCacheHeaders,
  setStaticCacheHeaders,
} from './static-cache.js'

function headerSink() {
  const headers = new Map<string, string>()
  return {
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value)
    },
    get: (name: string) => headers.get(name.toLowerCase()),
  }
}

describe('setHtmlCacheHeaders', () => {
  it('refuses to store the shell in any cache', () => {
    const res = headerSink()
    setHtmlCacheHeaders(res)
    expect(res.get('cache-control')).toBe(HTML_CACHE_CONTROL)
    expect(res.get('cache-control')).toContain('no-store')
    expect(res.get('cdn-cache-control')).toBe('no-store')
    expect(res.get('pragma')).toBe('no-cache')
    expect(res.get('expires')).toBe('0')
  })
})

describe('setStaticCacheHeaders', () => {
  it('applies the shell policy to index.html', () => {
    const res = headerSink()
    setStaticCacheHeaders(res, '/srv/client/dist/index.html')
    expect(res.get('cache-control')).toBe(HTML_CACHE_CONTROL)
  })

  it('keeps content-hashed assets immutable for a year', () => {
    const res = headerSink()
    setStaticCacheHeaders(res, '/srv/client/dist/assets/index-DruqaN9V.js')
    expect(res.get('cache-control')).toBe(ASSET_CACHE_CONTROL)
    expect(res.get('cache-control')).toBe('public, max-age=31536000, immutable')
  })

  it('never caches the version file the update check reads', () => {
    const res = headerSink()
    setStaticCacheHeaders(res, '/srv/client/dist/version.json')
    expect(res.get('cache-control')).toBe('no-store')
  })

  it('leaves other files on the default policy', () => {
    const res = headerSink()
    setStaticCacheHeaders(res, '/srv/client/dist/robots.txt')
    expect(res.get('cache-control')).toBeUndefined()
  })
})

describe('isImmutableAsset', () => {
  it('recognises the assets directory on both path styles', () => {
    expect(isImmutableAsset('/dist/assets/a-1.js')).toBe(true)
    expect(isImmutableAsset('C:\\\\dist\\\\assets\\\\a-1.js')).toBe(true)
    expect(isImmutableAsset('/dist/assetsomething/a.js')).toBe(false)
  })
})
