import { useEffect, useRef, useState } from 'preact/hooks'
import type { JSX, RefObject, TargetedEvent } from 'preact'
import { count, importBackup, listen, requestExport, send } from './core'
import type { CardView, Rating, ViewModel } from './types'

type Sheet = 'add' | 'backup' | null

export function App() {
  const [view, setView] = useState<ViewModel>({ type: 'Loading' })
  const [fatal, setFatal] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [notice, setNotice] = useState<{ text: string; id: number } | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [backup, setBackup] = useState<File | null>(null)
  // Bumped whenever a different card comes on screen, to replay its entrance.
  const cardKey = useRef(0)
  const lastView = useRef<ViewModel>(view)
  const addFront = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    listen({
      view: (next) => {
        if (next.type === 'Review' && isNewCard(lastView.current, next.card)) cardKey.current++
        lastView.current = next
        setWaiting(false)
        setView(next)
      },
      notice: (text) => setNotice({ text, id: Date.now() }),
      fatal: setFatal,
      waiting: () => setWaiting(true),
      exported: (bytes) => setBackup(backupFile(bytes)),
    })
    send({ type: 'Opened' })
    const onShow = () => document.visibilityState === 'visible' && send({ type: 'Opened' })
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 3200)
    return () => clearTimeout(t)
  }, [notice])

  const openAdd = () => {
    setSheet('add')
    // Inside the tap, so iOS raises the keyboard.
    addFront.current?.focus()
  }

  const openBackup = () => {
    setBackup(null)
    requestExport()
    setSheet('backup')
  }

  useKeys(view, sheet, setSheet, openAdd)

  if (fatal) return <Fatal message={fatal} />
  if (waiting) return <Waiting />

  return (
    <>
      <main class="screen" data-screen={view.type}>
        {view.type === 'Loading' && null}
        {view.type === 'Home' && (
          <Home due={view.due} onAdd={openAdd} onBackup={openBackup} />
        )}
        {view.type === 'Review' && <Review card={view.card} cardKey={cardKey.current} />}
        {view.type === 'Done' && <Done reviewed={view.reviewed} canUndo={view.can_undo} />}
        {view.type === 'Failed' && <Failed message={view.message} />}
      </main>
      <AddSheet open={sheet === 'add'} front={addFront} onClose={() => setSheet(null)} />
      <BackupSheet open={sheet === 'backup'} file={backup} onClose={() => setSheet(null)} />
      {notice && (
        <div class="toast" role="status" key={notice.id}>
          {notice.text}
        </div>
      )}
    </>
  )
}

function isNewCard(prev: ViewModel, next: CardView) {
  if (prev.type !== 'Review') return true
  if (prev.card.front !== next.front) return true
  // The same card again after a rating (an Again with nothing else left).
  return prev.card.back !== null && next.back === null
}

function Home({ due, onAdd, onBackup }: { due: number; onAdd: () => void; onBackup: () => void }) {
  return (
    <div class="home">
      <header class="bar">
        <span class="wordmark">Almond</span>
        <button class="icon" aria-label="Backup" onClick={onBackup}>
          <BackupIcon />
        </button>
      </header>
      <section class="hero">
        {due > 0 ? (
          <>
            <div class="count">{due.toLocaleString()}</div>
            <div class="caption">{due === 1 ? 'card to review' : 'cards to review'}</div>
          </>
        ) : (
          <>
            <div class="count done-mark">✓</div>
            <div class="caption">All caught up</div>
          </>
        )}
      </section>
      <footer class="actions">
        {due > 0 && (
          <button class="primary" onClick={() => send({ type: 'StartReview' })}>
            Study now
          </button>
        )}
        <button class={due > 0 ? 'secondary' : 'primary'} onClick={onAdd}>
          Add cards
        </button>
      </footer>
    </div>
  )
}

const RATINGS: { rating: Rating; key: keyof NonNullable<CardView['intervals']>; label: string }[] = [
  { rating: 'Again', key: 'again', label: 'Again' },
  { rating: 'Hard', key: 'hard', label: 'Hard' },
  { rating: 'Good', key: 'good', label: 'Good' },
  { rating: 'Easy', key: 'easy', label: 'Easy' },
]

function Review({ card, cardKey }: { card: CardView; cardKey: number }) {
  const revealed = card.back !== null
  return (
    <div class="review">
      <header class="bar">
        <button class="icon" aria-label="Close" onClick={() => send({ type: 'Close' })}>
          <CloseIcon />
        </button>
        <span class="remaining">{count(card.remaining, 'card')} left</span>
        <button
          class="icon"
          aria-label="Undo"
          disabled={!card.can_undo}
          onClick={() => send({ type: 'Undo' })}
        >
          <UndoIcon />
        </button>
      </header>
      <section
        class="card"
        key={cardKey}
        onClick={revealed ? undefined : () => send({ type: 'Reveal' })}
      >
        <div class="front">{card.front}</div>
        {revealed && (
          <>
            <hr />
            <div class="back">{card.back}</div>
          </>
        )}
      </section>
      <footer class="actions">
        {card.intervals ? (
          <div class="ratings">
            {RATINGS.map(({ rating, key, label }) => (
              <button
                class={`rate rate-${key}`}
                onClick={() => send({ type: 'Rate', rating })}
                key={rating}
              >
                <span class="label">{label}</span>
                <span class="interval">{card.intervals![key]}</span>
              </button>
            ))}
          </div>
        ) : (
          <button class="primary" onClick={() => send({ type: 'Reveal' })}>
            Show answer
          </button>
        )}
      </footer>
    </div>
  )
}

function Done({ reviewed, canUndo }: { reviewed: number; canUndo: boolean }) {
  return (
    <div class="done">
      <section class="hero">
        <div class="count done-mark">✓</div>
        <div class="caption">
          {reviewed === 0 ? 'Nothing left to review' : `${count(reviewed, 'card')} reviewed`}
        </div>
      </section>
      <footer class="actions">
        <button class="primary" onClick={() => send({ type: 'Close' })}>
          Done
        </button>
        {canUndo && (
          <button class="secondary" onClick={() => send({ type: 'Undo' })}>
            Undo last
          </button>
        )}
      </footer>
    </div>
  )
}

function Failed({ message }: { message: string }) {
  return (
    <div class="done">
      <section class="hero">
        <div class="caption">Couldn’t load your cards</div>
        <p class="detail">{message}</p>
      </section>
      <footer class="actions">
        <button class="primary" onClick={() => send({ type: 'Opened' })}>
          Try again
        </button>
      </footer>
    </div>
  )
}

function Fatal({ message }: { message: string }) {
  return (
    <main class="screen">
      <div class="done">
        <section class="hero">
          <div class="caption">Almond can’t run in this browser</div>
          <p class="detail">
            It needs a browser that can store files for web apps (Safari 17, Chrome 108, or
            newer), and it can’t run in private browsing.
          </p>
          <p class="detail">{message}</p>
        </section>
        <footer class="actions">
          <button class="primary" onClick={() => location.reload()}>
            Reload
          </button>
        </footer>
      </div>
    </main>
  )
}

function Waiting() {
  return (
    <main class="screen">
      <div class="done">
        <section class="hero">
          <div class="caption">Almond is open in another window</div>
          <p class="detail">Close it, and your cards will appear here.</p>
        </section>
      </div>
    </main>
  )
}

function AddSheet({
  open,
  front,
  onClose,
}: {
  open: boolean
  front: RefObject<HTMLTextAreaElement | null>
  onClose: () => void
}) {
  const back = useRef<HTMLTextAreaElement>(null)
  const [added, setAdded] = useState(0)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (open) {
      setAdded(0)
      front.current?.focus()
    }
  }, [open])

  const sync = () => setReady(!!front.current?.value.trim() && !!back.current?.value.trim())

  const add = (e?: TargetedEvent) => {
    e?.preventDefault()
    const f = front.current!
    const b = back.current!
    if (!f.value.trim() || !b.value.trim()) return
    send({ type: 'AddCard', front: f.value, back: b.value })
    f.value = ''
    b.value = ''
    setReady(false)
    setAdded((n) => n + 1)
    f.focus()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add()
  }

  return (
    <SheetFrame open={open} onClose={onClose} title="Add cards">
      <form class="add" onSubmit={add} onKeyDown={onKeyDown}>
        <label>
          <span>Front</span>
          <textarea ref={front} rows={2} onInput={sync} tabIndex={open ? 0 : -1} />
        </label>
        <label>
          <span>Back</span>
          <textarea ref={back} rows={2} onInput={sync} tabIndex={open ? 0 : -1} />
        </label>
        <div class="sheet-actions">
          <span class="added" aria-live="polite">
            {added > 0 ? `${count(added, 'card')} added` : ''}
          </span>
          <button class="primary small" type="submit" disabled={!ready} tabIndex={open ? 0 : -1}>
            Add
          </button>
        </div>
      </form>
    </SheetFrame>
  )
}

function BackupSheet({
  open,
  file,
  onClose,
}: {
  open: boolean
  file: File | null
  onClose: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)

  useEffect(() => {
    if (open) navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null))
  }, [open])

  const save = async () => {
    if (!file) return
    // On phones, the share sheet saves to Files or iCloud Drive.
    const share = matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })
    if (share) {
      try {
        await navigator.share({ files: [file] })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const restore = async (e: TargetedEvent<HTMLInputElement>) => {
    const picked = e.currentTarget.files?.[0]
    e.currentTarget.value = ''
    if (!picked) return
    importBackup(new Uint8Array(await picked.arrayBuffer()))
    onClose()
  }

  return (
    <SheetFrame open={open} onClose={onClose} title="Backup">
      <div class="backup">
        <p class="detail">
          Your cards live only on this device. Save a backup to Files or iCloud Drive now and
          then. Restoring merges a backup in: nothing here is lost.
        </p>
        {persisted === false && !installed() && (
          <p class="detail warn">
            This browser may clear Almond’s data when space runs low. Add Almond to your Home
            Screen to keep it.
          </p>
        )}
        <button class="primary" disabled={!file} onClick={save} tabIndex={open ? 0 : -1}>
          {file ? 'Save backup' : 'Preparing…'}
        </button>
        <button class="secondary" onClick={() => input.current?.click()} tabIndex={open ? 0 : -1}>
          Restore from backup
        </button>
        <input ref={input} type="file" hidden onChange={restore} />
      </div>
    </SheetFrame>
  )
}

function SheetFrame({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: JSX.Element
}) {
  // Always mounted, so a field can take focus inside the tap that opens it
  // (iOS only raises the keyboard then).
  return (
    <div class={`sheet-layer${open ? ' open' : ''}`} aria-hidden={!open}>
      <div class="scrim" onClick={onClose} />
      <div class="sheet" role="dialog" aria-label={title}>
        <header class="sheet-bar">
          <h2>{title}</h2>
          <button class="text" onClick={onClose} tabIndex={open ? 0 : -1}>
            Done
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}

function useKeys(
  view: ViewModel,
  sheet: Sheet,
  setSheet: (s: Sheet) => void,
  openAdd: () => void,
) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if (e.key === 'z' && (e.metaKey || e.ctrlKey) && !sheet) send({ type: 'Undo' })
        return
      }
      if (sheet) {
        if (e.key === 'Escape') setSheet(null)
        return
      }
      // A focused button already answers Enter and Space itself.
      if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return
      if (view.type === 'Review') {
        const revealed = view.card.back !== null
        if (!revealed && (e.key === ' ' || e.key === 'Enter')) send({ type: 'Reveal' })
        const rating = revealed ? RATINGS[Number(e.key) - 1]?.rating : undefined
        if (rating) send({ type: 'Rate', rating })
        if (e.key === 'Escape') send({ type: 'Close' })
        if (e.key === 'z') send({ type: 'Undo' })
      } else if (view.type === 'Home') {
        if ((e.key === ' ' || e.key === 'Enter') && view.due > 0) send({ type: 'StartReview' })
        if (e.key === 'a') {
          e.preventDefault()
          openAdd()
        }
      } else if (view.type === 'Done') {
        if (e.key === 'Enter' || e.key === 'Escape') send({ type: 'Close' })
        if (e.key === 'z') send({ type: 'Undo' })
      }
      if (e.key === ' ') e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [view, sheet])
}

const installed = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true

function backupFile(bytes: Uint8Array<ArrayBuffer>) {
  const day = new Date().toLocaleDateString('en-CA') // YYYY-MM-DD
  return new File([bytes], `almond-backup-${day}.sqlite`, { type: 'application/x-sqlite3' })
}

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)

const UndoIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10a6 6 0 010 12h-3" />
  </svg>
)

const BackupIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3v12M7 10l5 5 5-5" />
    <path d="M5 17v2a2 2 0 002 2h10a2 2 0 002-2v-2" />
  </svg>
)
