/**
 * Build identity, shared by every artifact of a deployment.
 *
 * The HTML shell and the JavaScript bundle are separate files with separate
 * caches, so a browser can end up running one deployment's HTML against another
 * deployment's code. Stamping the same `version` into the shell (meta tag), the
 * bundle (`__APP_VERSION__`) and `version.json` is what makes that mismatch
 * detectable at runtime instead of showing up as a blank page or a stale UI.
 *
 * Kept free of Node APIs so the client typecheck and unit tests can import it;
 * `vite.config.ts` is the only consumer.
 */

export interface BuildVersionInfo {
  /** Short commit sha, or `local-<stamp>` for builds outside CI. */
  version: string
  /** ISO timestamp of the build. Diagnostics only — never used for comparison. */
  builtAt: string
}

export function buildVersionInfo(
  env: Record<string, string | undefined> = {},
  now: Date = new Date(),
): BuildVersionInfo {
  const sha = (env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA || env.GIT_COMMIT || '').trim()
  return {
    version: sha ? sha.slice(0, 12) : `local-${now.getTime().toString(36)}`,
    builtAt: now.toISOString(),
  }
}

/** `transformIndexHtml` entries that identify the shell that loaded the bundle. */
export function versionMetaTags(info: BuildVersionInfo) {
  return [
    { tag: 'meta', attrs: { name: 'app-version', content: info.version }, injectTo: 'head-prepend' as const },
    { tag: 'meta', attrs: { name: 'app-build-time', content: info.builtAt }, injectTo: 'head-prepend' as const },
  ]
}

/** Body of the `version.json` emitted into the deployment root. */
export function versionFile(info: BuildVersionInfo): string {
  return `${JSON.stringify({ version: info.version, builtAt: info.builtAt })}\n`
}
