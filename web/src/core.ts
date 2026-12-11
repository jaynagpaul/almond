// The page's side of the worker: send events, hear frames.

import { haptic } from './haptics'
import type { Event, Reply, Request, ViewModel } from './types'

type Listener = {
  view: (view: ViewModel) => void
  notice: (text: string) => void
  fatal: (message: string) => void
  waiting: () => void
  exported: (bytes: Uint8Array<ArrayBuffer>) => void
}

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
let listener: Listener | undefined

const request = (r: Request, transfer: Transferable[] = []) => worker.postMessage(r, transfer)

export const send = (event: Event) => request({ type: 'event', event })
export const requestExport = () => request({ type: 'export' })
export const importBackup = (bytes: Uint8Array) => request({ type: 'import', bytes }, [bytes.buffer])

// Replies that arrive before the app listens (the worker can answer
// before the first render) wait here.
let early: Reply[] = []

export function listen(l: Listener) {
  listener = l
  for (const reply of early) deliver(l, reply)
  early = []
}

worker.onmessage = ({ data }: MessageEvent<Reply>) => {
  if (listener) deliver(listener, data)
  else early.push(data)
}

function deliver(l: Listener, data: Reply) {
  switch (data.type) {
    case 'frame': {
      const { view, effects, errors } = data.frame
      if (view) l.view(view)
      for (const e of effects) haptic(e.kind)
      if (errors.length) l.notice('Couldn’t save that. Try again, and save a backup soon.')
      for (const e of errors) console.error('almond: storage write failed:', e)
      break
    }
    case 'exported':
      l.exported(data.bytes)
      break
    case 'imported':
      l.notice(
        data.cards + data.reviews + data.undone === 0
          ? 'Nothing new in that backup.'
          : `Restored ${count(data.cards, 'card')} and ${count(data.reviews, 'review')}.`,
      )
      break
    case 'failed':
      l.notice(
        `Couldn’t ${data.action === 'import' ? 'restore' : 'make a backup'}: ${data.message}.`,
      )
      break
    case 'fatal':
      l.fatal(data.message)
      break
    case 'waiting':
      l.waiting()
      break
  }
}

worker.onerror = (e) => {
  const reply: Reply = { type: 'fatal', message: e.message || 'The app failed to start.' }
  if (listener) deliver(listener, reply)
  else early.push(reply)
}

export const count = (n: number, noun: string) => `${n.toLocaleString()} ${noun}${n === 1 ? '' : 's'}`
