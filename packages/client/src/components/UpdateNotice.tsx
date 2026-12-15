import { useEffect, useRef, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { Button } from './ui'
import { checkForUpdate, recoverFromStaleChunk } from '../lib/app-update'

type Notice = 'hidden' | 'update' | 'failed'

/** A tab left open across a deploy should notice without being reloaded first. */
const RECHECK_INTERVAL_MS = 5 * 60_000

/**
 * Tells the operator when this tab is running an older build than the one the
 * deployment serves, and reloads once when a chunk from that older build is
 * gone. It never reloads on its own for a stale shell: a half-written statement
 * in SQL Studio is worth more than an automatic update, so the reload is a
 * button.
 */
export function UpdateNotice(): React.JSX.Element | null {
  const [notice, setNotice] = useState<Notice>('hidden')
  const lastCheck = useRef(0)

  useEffect(() => {
    let alive = true

    const check = async (force: boolean) => {
      const now = Date.now()
      if (!force && now - lastCheck.current < RECHECK_INTERVAL_MS) return
      lastCheck.current = now
      const state = await checkForUpdate()
      if (alive && state === 'stale') setNotice('update')
    }

    const onPreloadError = (event: Event) => {
      // Vite re-throws by default; this build is unrecoverable in place, so the
      // reload below is the recovery and the console noise adds nothing.
      event.preventDefault()
      if (recoverFromStaleChunk() === 'exhausted') setNotice('failed')
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check(false)
    }

    void check(true)
    window.addEventListener('vite:preloadError', onPreloadError)
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.removeEventListener('vite:preloadError', onPreloadError)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  if (notice === 'hidden') return null

  const failed = notice === 'failed'
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[95] w-[min(23rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-[0_12px_32px_-12px_rgba(9,9,11,0.35)] backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
    >
      <div className="flex items-start gap-2.5">
        <RefreshCw
          className={`mt-0.5 h-4 w-4 shrink-0 ${failed ? 'text-amber-500' : 'text-indigo-500'}`}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
            {failed ? 'This page is out of date' : 'A new version is available'}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-600 dark:text-slate-400">
            {failed
              ? 'The current build could not be loaded automatically. Reload to continue — your session and connection stay open.'
              : 'Reload to load the latest build. Your session and database connection stay open.'}
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <Button size="sm" onClick={() => window.location.reload()}>
              Reload
            </Button>
            <button
              type="button"
              onClick={() => setNotice('hidden')}
              className="rounded-md px-1.5 py-1 text-[12px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setNotice('hidden')}
          aria-label="Dismiss"
          className="-mr-1 -mt-1 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    </div>
  )
}
