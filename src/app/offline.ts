import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

/** Chrome and Edge let the page choose when to offer an install. TypeScript does not know this event. */
type InstallEvent = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }

/** The copy of the game on this device. */
export type Copy = {
  /** All of it is here, so it opens without a connection. */
  saved: boolean
  /** It runs in a window of its own already. */
  installed: boolean
  /** Asks the browser to install it. Missing where the browser has not offered that. */
  install?: (() => void) | undefined
  /** Loads the version that is waiting. Missing while there is none. */
  update?: (() => void) | undefined
}

let copy: Copy = { saved: false, installed: false }
const listeners = new Set<() => void>()
const change = (to: Partial<Copy>) => {
  copy = { ...copy, ...to }
  listeners.forEach((told) => { told() })
}
const listen = (told: () => void) => {
  listeners.add(told)
  return () => { listeners.delete(told) }
}
export const useCopy = (): Copy => useSyncExternalStore(listen, () => copy)

/** An iPhone or iPad can install the game too, but only the player can start it there. */
export const byHand = () => 'standalone' in navigator && !copy.installed

const HOUR = 3_600_000

/** Saves the game for use without a connection. A new version waits until the player asks for it, or closes the game. */
export function keepOffline(): void {
  const installed = matchMedia('(display-mode: standalone)').matches
  // The old version only controls the page once every file of it has been saved.
  change({ installed, saved: 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null })
  // An installed game should not lose its progress when the device runs low on space.
  if (installed && 'storage' in navigator) void navigator.storage.persist().catch(() => false)

  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    const offer = event as InstallEvent
    // The browser takes each offer back once it has been used.
    change({ install: () => { change({ install: undefined }); void offer.prompt() } })
  })
  addEventListener('appinstalled', () => { change({ install: undefined }) })

  const load = registerSW({
    onOfflineReady: () => { change({ saved: true }) },
    onNeedRefresh: () => { change({ update: () => { void load() } }) },
    onRegisteredSW: (_address, registration) => {
      // A browser looks for a new version when the page loads. An installed game can stay open for days.
      let looked = Date.now()
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - looked < HOUR) return
        looked = Date.now()
        registration?.update().catch(() => undefined)
      })
    },
  })
}
