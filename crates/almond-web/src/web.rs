//! The JavaScript surface. Runs only in a dedicated web worker, which OPFS
//! sync access handles require.

use almond_core::{Env, Event, TimeZone, Timestamp};
use almond_store::Store;
use serde::Serialize;
use sqlite_wasm_rs::WasmOsCallback;
use sqlite_wasm_vfs::sahpool::{OpfsSAHPoolCfg, install};
use wasm_bindgen::prelude::*;

use crate::{Frame, Runtime};

#[wasm_bindgen]
pub struct Core {
    runtime: Runtime,
    tz: TimeZone,
}

#[derive(Serialize)]
struct ImportResult {
    cards: usize,
    reviews: usize,
    undone: usize,
    frame: Frame,
}

#[wasm_bindgen]
impl Core {
    /// Opens (or creates) the database in OPFS. `time_zone` is an IANA name,
    /// from `Intl.DateTimeFormat().resolvedOptions().timeZone`.
    ///
    /// # Errors
    /// If OPFS is unavailable or the database cannot be opened.
    pub async fn open(time_zone: &str) -> Result<Core, JsError> {
        console_error_panic_hook::set_once();
        install::<WasmOsCallback>(&OpfsSAHPoolCfg::default(), true).await?;
        let store = Store::open("almond.db")?;
        Ok(Core {
            runtime: Runtime::new(store),
            tz: time_zone_named(time_zone),
        })
    }

    /// Runs `update` for one event and returns the frame to draw. Call
    /// [`Core::run_pending`] after posting it.
    ///
    /// # Errors
    /// If `event` is not a valid event.
    pub fn dispatch(&mut self, event: JsValue) -> Result<JsValue, JsError> {
        let event: Event = serde_wasm_bindgen::from_value(event)?;
        let frame = self.runtime.send(event.into(), &self.env());
        to_js(&frame)
    }

    /// Performs the storage work the last events queued.
    ///
    /// # Errors
    /// Only if the frame cannot be converted, which would be a bug.
    pub fn run_pending(&mut self) -> Result<JsValue, JsError> {
        let tz = &self.tz;
        let frame = self.runtime.run_pending(|| env(tz));
        to_js(&frame)
    }

    /// Applies from the next load of due cards.
    pub fn set_time_zone(&mut self, time_zone: &str) {
        self.tz = time_zone_named(time_zone);
    }

    /// The database as one SQLite file, for a backup.
    ///
    /// # Errors
    /// On any SQLite failure.
    pub fn export(&mut self) -> Result<Vec<u8>, JsError> {
        Ok(self.runtime.export()?)
    }

    /// Merges a backup in. Returns `{ cards, reviews, undone, frame }`: how
    /// many of each were new, and the frame to draw.
    ///
    /// # Errors
    /// If the file is not an Almond backup; nothing changes then.
    pub fn import(&mut self, backup: &[u8]) -> Result<JsValue, JsError> {
        let tz = &self.tz;
        let (imported, frame) = self.runtime.import(backup, || env(tz))?;
        to_js(&ImportResult {
            cards: imported.cards,
            reviews: imported.reviews,
            undone: imported.undone,
            frame,
        })
    }
}

impl Core {
    fn env(&self) -> Env {
        env(&self.tz)
    }
}

fn env(tz: &TimeZone) -> Env {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).expect("browsers provide crypto.getRandomValues");
    Env {
        now: Timestamp::from_millisecond(js_sys::Date::now() as i64)
            .unwrap_or(Timestamp::UNIX_EPOCH),
        tz: tz.clone(),
        entropy: u128::from_le_bytes(bytes),
    }
}

fn to_js(value: &impl Serialize) -> Result<JsValue, JsError> {
    // Plain objects rather than Maps, so the page can read fields directly.
    let serializer = serde_wasm_bindgen::Serializer::json_compatible();
    Ok(value.serialize(&serializer)?)
}

/// Never fails: an unknown zone falls back to UTC rather than stopping the
/// app from opening.
fn time_zone_named(name: &str) -> TimeZone {
    TimeZone::get(name).unwrap_or(TimeZone::UTC)
}
