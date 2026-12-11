// The worker that owns Almond's core and its SQLite database. OPFS sync
// access handles only exist in dedicated workers, and keeping storage here
// keeps the page's main thread free for drawing.

import init, { Core } from './wasm/almond_web.js'
import wasmUrl from './wasm/almond_web_bg.wasm?url'
import type { Frame, Reply, Request } from './types'

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const post = (reply: Reply, transfer: Transferable[] = []) => postMessage(reply, transfer)

const postFrame = (frame: Frame) => {
  if (frame.view || frame.effects.length || frame.errors.length) post({ type: 'frame', frame })
}

// One database, one owner: a second tab waits here until the first closes.
const forever = new Promise<never>(() => {})
const owned = new Promise<void>((acquired) => {
  navigator.locks.request('almond-db', { ifAvailable: true }, (lock) => {
    if (lock) {
      acquired()
      return forever
    }
    post({ type: 'waiting' })
    navigator.locks.request('almond-db', () => {
      acquired()
      return forever
    })
    return undefined
  })
})

const opening: Promise<Core> = Promise.all([init({ module_or_path: wasmUrl }), owned]).then(() =>
  Core.open(zone()),
)

let dead = false

// Handled strictly in order: each message waits for the one before it.
let queue: Promise<void> = Promise.resolve()

onmessage = ({ data }: MessageEvent<Request>) => {
  queue = queue.then(() => handle(data))
}

async function handle(request: Request) {
  if (dead) return
  let core: Core
  try {
    core = await opening
  } catch (e) {
    dead = true
    post({ type: 'fatal', message: message(e) })
    return
  }
  try {
    switch (request.type) {
      case 'event':
        if (request.event.type === 'Opened') core.set_time_zone(zone())
        // Draw first, then write: the next card appears before SQLite runs.
        postFrame(core.dispatch(request.event) as Frame)
        postFrame(core.run_pending() as Frame)
        break
      case 'export':
        try {
          const bytes = core.export() as Uint8Array<ArrayBuffer>
          post({ type: 'exported', bytes }, [bytes.buffer])
        } catch (e) {
          if (e instanceof WebAssembly.RuntimeError) throw e
          post({ type: 'failed', action: 'export', message: message(e) })
        }
        break
      case 'import':
        try {
          const { cards, reviews, undone, frame } = core.import(request.bytes) as {
            cards: number
            reviews: number
            undone: number
            frame: Frame
          }
          postFrame(frame)
          post({ type: 'imported', cards, reviews, undone })
        } catch (e) {
          if (e instanceof WebAssembly.RuntimeError) throw e
          post({ type: 'failed', action: 'import', message: message(e) })
        }
        break
    }
  } catch (e) {
    // A panic traps, and leaves the WebAssembly instance unusable. Any other
    // error (an event the core cannot parse) is a shell bug: log it and go on.
    if (!(e instanceof WebAssembly.RuntimeError)) {
      console.error('almond:', e)
      return
    }
    dead = true
    post({ type: 'fatal', message: message(e) })
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
