import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * The SPA is static but the API is a stateful Express service, so Vercel serves
 * the frontend and reverse-proxies `/api/*` to the API host through the
 * `api/[...path]` function. That wiring lives in configuration, not code, and
 * when it breaks the browser sees the platform's HTML 404 instead of the API's
 * JSON envelope — indistinguishable from an application bug. These assertions
 * fail the build if the wiring is loosened.
 */
const repoRoot = path.resolve(__dirname, '../../..')

interface VercelConfig {
  routes?: {
    src?: string
    dest?: string
    handle?: string
    headers?: Record<string, string>
    continue?: boolean
  }[]
  headers?: { source: string; headers: { key: string; value: string }[] }[]
  buildCommand?: string
  outputDirectory?: string
}

function readVercelConfig(): VercelConfig {
  return JSON.parse(readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8')) as VercelConfig
}

describe('vercel deployment config', () => {
  it('ships the /api proxy function', () => {
    expect(existsSync(path.join(repoRoot, 'api/[...path].ts'))).toBe(true)
  })

  it('routes every /api path to the proxy function', () => {
    const routes = readVercelConfig().routes ?? []
    const apiRoute = routes.find((r) => r.src?.startsWith('^/api'))
    expect(apiRoute, 'no route maps /api to the proxy function').toBeDefined()
    expect(apiRoute?.dest).toBe('/api/[...path]')
  })

  it('lets the API answer for itself instead of the SPA fallback', () => {
    const routes = readVercelConfig().routes ?? []
    const spa = routes.find((r) => r.dest === '/index.html')
    expect(spa?.src).toBeDefined()
    // The negative lookahead must keep rejecting `api/`; otherwise a request to
    // a missing API route returns index.html with a 200 and the client parses
    // HTML as JSON.
    expect(spa?.src).toContain('(?!assets/|api/)')
    const pattern = new RegExp(spa!.src as string)
    expect(pattern.test('/api/connections/url')).toBe(false)
    expect(pattern.test('/overview')).toBe(true)
  })

  it('builds and publishes the client package', () => {
    const config = readVercelConfig()
    expect(config.buildCommand).toContain('-w client')
    expect(config.outputDirectory).toBe('packages/client/dist')
  })

  it('keeps the repo root deployable', () => {
    // `api/` and `vercel.json` are only visible to the build when the Vercel
    // project's Root Directory is the repo root. A different Root Directory is
    // what produces an HTML 404 for every /api call, so assert the layout the
    // root has to contain.
    expect(existsSync(path.join(repoRoot, 'vercel.json'))).toBe(true)
    expect(existsSync(path.join(repoRoot, 'packages/client/package.json'))).toBe(true)
  })
})

/**
 * Cache policy.
 *
 * The shell names the asset hashes of its own build, so a cached shell is a
 * cached deployment: the first visit after a release renders the previous
 * application until the user reloads by hand. These assertions pin the split
 * between "never store the shell" and "store the hashed assets forever".
 *
 * The policy lives in the `routes` entries rather than only in the `headers`
 * property: the deployment serves static files through `handle: filesystem`,
 * and the top-level `headers` property is not applied to files served that way
 * (verified against the production deployment — `/assets/*` came back with
 * Vercel's default `max-age=0`). Route-level headers with `continue: true` are
 * the documented equivalent and do apply.
 */
function headerValue(config: VercelConfig, source: string, key: string): string | undefined {
  const rule = (config.headers ?? []).find((h) => h.source === source)
  return rule?.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value
}

function routeHeader(route: { headers?: Record<string, string> } | undefined, key: string): string | undefined {
  const entries = Object.entries(route?.headers ?? {})
  return entries.find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]
}

function routeBySrc(config: VercelConfig, src: string) {
  return (config.routes ?? []).find((r) => r.src === src)
}

const HTML_SHELL_SRC = '^/(?:index\\.html)?$'

function clientRoutes(): string[] {
  const app = readFileSync(path.join(repoRoot, 'packages/client/src/App.tsx'), 'utf8')
  const found = [...app.matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1] as string)
  return [...new Set(found)].filter((p) => !p.includes('*'))
}

describe('vercel cache policy', () => {
  it('never stores the shell served for / and /index.html', () => {
    const config = readVercelConfig()
    const shell = routeBySrc(config, HTML_SHELL_SRC)
    expect(shell, 'no route sets the cache policy for the HTML entry point').toBeDefined()
    expect(shell?.continue).toBe(true)
    expect(routeHeader(shell, 'Cache-Control')).toBe('no-store, no-cache, must-revalidate')
    // Vercel's edge prefers CDN-Cache-Control; Cache-Control alone still let it
    // re-serve a stale shell.
    expect(routeHeader(shell, 'CDN-Cache-Control')).toBe('no-store')
  })

  it('keeps the same policy in the headers property, so the two cannot drift', () => {
    const config = readVercelConfig()
    const shell = routeBySrc(config, HTML_SHELL_SRC)
    for (const source of ['/', '/index.html']) {
      expect(headerValue(config, source, 'Cache-Control'), source).toBe(routeHeader(shell, 'Cache-Control'))
      expect(headerValue(config, source, 'CDN-Cache-Control'), source).toBe(routeHeader(shell, 'CDN-Cache-Control'))
    }
  })

  it('covers every client route through the SPA fallback', () => {
    const config = readVercelConfig()
    const spa = (config.routes ?? []).find((r) => r.dest === '/index.html')
    expect(spa?.src).toBeDefined()
    expect(routeHeader(spa, 'Cache-Control')).toContain('no-store')
    expect(routeHeader(spa, 'CDN-Cache-Control')).toBe('no-store')

    // Read the real route table: a page added without cache coverage would
    // otherwise be served from the edge cache after a release.
    const routes = clientRoutes()
    expect(routes).toContain('/overview')
    const pattern = new RegExp(spa!.src as string)
    for (const route of routes) expect(pattern.test(route), route).toBe(true)
  })

  it('keeps content-hashed assets immutable instead of uncached', () => {
    const config = readVercelConfig()
    const assets = (config.routes ?? []).find((r) => r.src === '^/assets/')
    expect(routeHeader(assets, 'Cache-Control')).toBe('public, max-age=31536000, immutable')
    expect(assets?.continue).toBe(true)
    // The asset policy must not leak the shell policy.
    expect(routeHeader(assets, 'CDN-Cache-Control')).toBeUndefined()
  })

  it('does not disable caching globally', () => {
    const config = readVercelConfig()
    // The catch-all route carries security headers only. A no-store there would
    // also cover /assets/* and defeat the immutable policy above.
    const catchAll = routeBySrc(config, '.*')
    expect(catchAll?.headers?.['X-Frame-Options']).toBe('DENY')
    expect(routeHeader(catchAll, 'Cache-Control')).toBeUndefined()
    expect(headerValue(config, '/(.*)', 'Cache-Control')).toBeUndefined()
  })

  it('never lets an intermediary cache the API', () => {
    const config = readVercelConfig()
    expect(headerValue(config, '/api/(.*)', 'Cache-Control')).toBe('no-store')
    expect(headerValue(config, '/api/(.*)', 'CDN-Cache-Control')).toBe('no-store')
  })

  it('never caches the version file the update check reads', () => {
    const config = readVercelConfig()
    const versionRoute = (config.routes ?? []).find((r) => r.src === '^/version\\.json$')
    expect(routeHeader(versionRoute, 'Cache-Control')).toBe('no-store')
    expect(headerValue(config, '/version.json', 'Cache-Control')).toBe('no-store')
  })
})
