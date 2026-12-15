import { describe, expect, it } from 'vitest'
import { buildVersionInfo, versionFile, versionMetaTags } from './build-version'

describe('buildVersionInfo', () => {
  it('uses the CI commit sha, shortened to keep meta tags small', () => {
    const info = buildVersionInfo({ VERCEL_GIT_COMMIT_SHA: 'abcdef1234567890abcdef' })
    expect(info.version).toBe('abcdef123456')
  })

  it('falls back to the GitHub sha and then GIT_COMMIT', () => {
    expect(buildVersionInfo({ GITHUB_SHA: '1111111111111111' }).version).toBe('111111111111')
    expect(buildVersionInfo({ GIT_COMMIT: '2222222222222222' }).version).toBe('222222222222')
  })

  it('stamps a unique local version outside CI', () => {
    const a = buildVersionInfo({}, new Date('2026-01-02T03:04:05Z'))
    const b = buildVersionInfo({}, new Date('2026-01-02T03:04:06Z'))
    expect(a.version).toMatch(/^local-[a-z0-9]+$/)
    // Two local builds must never claim the same identity, or the update check
    // would consider a rebuilt deployment "current".
    expect(a.version).not.toBe(b.version)
    expect(a.builtAt).toBe('2026-01-02T03:04:05.000Z')
  })
})

describe('version artifacts', () => {
  const info = buildVersionInfo({ VERCEL_GIT_COMMIT_SHA: 'abcdef1234567890' })

  it('stamps the same version into the HTML shell as the bundle gets', () => {
    const tags = versionMetaTags(info)
    expect(tags).toHaveLength(2)
    expect(tags[0]).toMatchObject({ tag: 'meta', attrs: { name: 'app-version', content: info.version } })
    expect(tags[1]).toMatchObject({ tag: 'meta', attrs: { name: 'app-build-time', content: info.builtAt } })
    expect(tags.every((t) => t.injectTo === 'head-prepend')).toBe(true)
  })

  it('writes version.json with the identity the runtime compares against', () => {
    expect(JSON.parse(versionFile(info))).toEqual({ version: info.version, builtAt: info.builtAt })
  })
})
