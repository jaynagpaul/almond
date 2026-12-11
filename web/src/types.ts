// The shapes almond-core sends and accepts, as serde writes them
// (see the `serde` feature in crates/almond-core).

export type Rating = 'Again' | 'Hard' | 'Good' | 'Easy'

export type Event =
  | { type: 'Opened' }
  | { type: 'AddCard'; front: string; back: string }
  | { type: 'StartReview' }
  | { type: 'Reveal' }
  | { type: 'Rate'; rating: Rating }
  | { type: 'Undo' }
  | { type: 'Close' }

export type Intervals = { again: string; hard: string; good: string; easy: string }

export type CardView = {
  front: string
  back: string | null
  intervals: Intervals | null
  remaining: number
  can_undo: boolean
}

export type ViewModel =
  | { type: 'Loading' }
  | { type: 'Home'; due: number }
  | { type: 'Review'; card: CardView }
  | { type: 'Done'; reviewed: number; can_undo: boolean }
  | { type: 'Failed'; message: string }

export type Haptic = 'Reveal' | 'Rate' | 'Finished'

export type PlatformCmd = { type: 'Haptic'; kind: Haptic }

export type Frame = { view: ViewModel | null; effects: PlatformCmd[]; errors: string[] }

/** Page to worker. */
export type Request =
  | { type: 'event'; event: Event }
  | { type: 'export' }
  | { type: 'import'; bytes: Uint8Array }

/** Worker to page. */
export type Reply =
  | { type: 'frame'; frame: Frame }
  | { type: 'exported'; bytes: Uint8Array<ArrayBuffer> }
  | { type: 'imported'; cards: number; reviews: number; undone: number }
  | { type: 'failed'; action: 'export' | 'import'; message: string }
  | { type: 'fatal'; message: string }
  /** Another tab has the database open; this one opens once it closes. */
  | { type: 'waiting' }
