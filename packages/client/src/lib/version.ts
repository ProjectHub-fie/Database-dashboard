/**
 * Identity of the running frontend build.
 *
 * `APP_VERSION` is baked into the JavaScript bundle at build time, while the
 * shell that loaded it carries the same value in `<meta name="app-version">`.
 * The two can disagree when a cached HTML shell is paired with a newer or older
 * bundle, which is the state that used to render an outdated application.
 */

declare const __APP_VERSION__: string
declare const __BUILD_TIME__: string

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'unknown'

/** ISO timestamp of the build. Diagnostics only; never compared. */
export const BUILD_TIME: string = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : 'unknown'

/** Version stamped into the HTML shell that is currently rendered. */
export function shellVersion(): string | null {
  if (typeof document === 'undefined') return null
  const content = document.querySelector('meta[name="app-version"]')?.getAttribute('content')
  return content && content.length > 0 ? content : null
}

/**
 * `true` when the shell and the bundle belong to different builds.
 *
 * A missing meta tag is not treated as stale: development servers and older
 * shells without the tag still run the bundle that is actually loaded.
 */
export function shellIsStale(): boolean {
  const shell = shellVersion()
  return shell !== null && shell !== APP_VERSION
}
