'use client'

import { useEffect, useState } from 'react'
import { Download, Share, SquarePlus, X } from 'lucide-react'
import { DockItem } from '@/components/floating-dock'
import { Modal } from '@/components/ui/modal'

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const DISMISS_KEY = 'dg-install-dismissed-at'
const DISMISS_DAYS = 14

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/** iPhone, iPod and iPad (iPadOS 13+ reports itself as a Mac with touch). */
function isAppleMobile() {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY))
    return at > 0 && Date.now() - at < DISMISS_DAYS * 86_400_000
  } catch {
    return false
  }
}

/** Registers the service worker and shows a device-aware, dismissible "Install DG App" banner. */
export function PwaProvider() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [apple, setApple] = useState(false)
  const [visible, setVisible] = useState(false)
  const [iosHelp, setIosHelp] = useState(false)

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => console.error('[pwa] service worker failed', error))
    }
    if (isStandalone()) return

    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallEvent)
      if (!recentlyDismissed()) setVisible(true)
    }
    const onInstalled = () => {
      setVisible(false)
      setInstallEvent(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)

    // Safari never fires beforeinstallprompt, so Apple devices get the manual Add to Home Screen steps.
    const appleTimer = isAppleMobile()
      ? setTimeout(() => {
          setApple(true)
          if (!recentlyDismissed()) setVisible(true)
        }, 0)
      : undefined
    return () => {
      clearTimeout(appleTimer)
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  function dismiss() {
    setVisible(false)
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // Private browsing can block storage; the banner just returns next visit.
    }
  }

  async function install() {
    if (installEvent) {
      await installEvent.prompt()
      const { outcome } = await installEvent.userChoice
      setInstallEvent(null)
      if (outcome === 'accepted') setVisible(false)
      else dismiss()
      return
    }
    if (apple) setIosHelp(true)
  }

  if (!visible || (!installEvent && !apple)) return null

  return (
    <>
      <DockItem order={1}>
        <div
          role="region"
          aria-label="Install the Dream Galaxy app"
          className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-white/15 bg-zinc-950/95 p-3 text-white shadow-2xl backdrop-blur-md"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Download className="size-5" aria-hidden="true" />
          </span>
          <p className="min-w-0 flex-1 basis-40 text-pretty text-sm leading-snug text-zinc-200">Install DG for full-screen play, no browser bars.</p>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={install}
              className="h-11 shrink-0 rounded-full bg-primary px-5 text-sm font-bold whitespace-nowrap text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Install DG App
            </button>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss install prompt"
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </DockItem>

      <Modal
        open={iosHelp}
        onClose={() => setIosHelp(false)}
        title="Install DG on your iPhone or iPad"
        description="Add Dream Galaxy EST to your Home Screen for a full-screen app."
      >
        <ol className="flex flex-col gap-4 text-sm text-zinc-200">
          <li className="flex items-start gap-3">
            <Share className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span>Tap the Share icon at the bottom (iPhone) or top (iPad) of Safari.</span>
          </li>
          <li className="flex items-start gap-3">
            <SquarePlus className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span>Scroll down and tap Add to Home Screen, then tap Add.</span>
          </li>
        </ol>
        <p className="mt-4 text-xs text-zinc-400">Open this site in Safari if you are in another browser or an in-app viewer.</p>
        <button type="button" onClick={() => setIosHelp(false)} className="neon-btn mt-5 w-full !min-h-11">
          Got it
        </button>
      </Modal>
    </>
  )
}
