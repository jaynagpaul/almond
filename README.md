# Almond

A general-use flashcard app: a Rust core with thin shells. The web app is an offline-first PWA you add to your iPhone's Home Screen; a SwiftUI shell for macOS and iOS also exists.

## Architecture

Almond follows the Elm architecture. The core is a pure function:

```rust
update(&mut Model, Msg, Env) -> Vec<Cmd>
view(&Model) -> ViewModel
```

- **Pure core.** `update` never reads a clock, rolls dice, or does I/O. The time ([jiff](https://docs.rs/jiff) `Timestamp`), the user's time zone and entropy come in through `Env`; side effects go out as `Cmd` values. Tests drive it with plain data. The study day ends at 4 AM local time.
- **The review log is the truth.** Every review is an immutable, idempotent row. A card's schedule (FSRS-7, via the [`fsrs`](https://crates.io/crates/fsrs) crate) is a fold over its reviews, cached in `card_state` so reads never replay the log.
- **Sessions are state machines.** A card can only be rated after it is revealed, and undo is a value.
- **Thin shells.** A shell sends `Event`s, draws the `ViewModel`, and performs the few `PlatformCmd`s only it can (haptics today). It makes no decisions.

| Crate | What it holds |
| --- | --- |
| `almond-core` | Domain types, scheduler, session, `update`, `view`. No I/O. |
| `almond-store` | SQLite: the review log, cards, and the cached card state. |
| `almond-ffi` | The runtime that performs commands, and the UniFFI surface Swift calls. |
| `almond-web` | The browser runtime: the core and SQLite in a web worker, compiled to WebAssembly. |

## The web app

`web/` is a Preact app. The core runs in a dedicated web worker; SQLite stores its file in the origin private file system (OPFS) through [`sqlite-wasm-vfs`](https://crates.io/crates/sqlite-wasm-vfs)'s sync-access-handle pool. Each event is handled in two steps: the worker runs `update` and posts the new view at once, then performs the storage commands. A service worker caches every file on first visit, so the app opens and works with no network. Backups are the SQLite file itself; restoring one merges it in by id, so it never loses data and restoring twice is a no-op.

Pushes to `main` deploy `web/dist` to GitHub Pages.

## Develop

```sh
cargo test --workspace
./scripts/swift-bindings.sh                                   # Swift bindings into generated/swift
cargo run --release -p almond-store --example replay          # storage and scheduling benchmark
```

The web app needs the `wasm32-unknown-unknown` target, `wasm-bindgen-cli` at the version in `Cargo.lock`, and optionally `wasm-opt` (binaryen):

```sh
rustup target add wasm32-unknown-unknown
./scripts/web-wasm.sh           # core to web/src/wasm
cd web && npm ci
npm run dev                     # or: npm run build && npm test
```
