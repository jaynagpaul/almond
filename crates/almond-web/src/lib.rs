//! Almond in the browser.
//!
//! The whole runtime lives in one dedicated web worker: the pure core, and
//! SQLite stored in the origin private file system (OPFS). The page posts
//! [`Event`](almond_core::Event)s and draws the [`ViewModel`]s it gets back.
//!
//! Each event is handled in two steps so the page can draw before storage
//! runs: [`Runtime::send`] runs `update` and returns the new view at once,
//! then [`Runtime::run_pending`] performs the storage commands it queued.

use std::collections::VecDeque;

use almond_core::{
    Cmd, DbCmd, Env, Event, Model, Msg, PlatformCmd, Scheduler, ViewModel, update, view,
};
use almond_store::{Error, Imported, Store};
use serde::Serialize;

#[cfg(target_family = "wasm")]
mod web;

pub struct Runtime {
    model: Model,
    store: Store,
    scheduler: Scheduler,
    /// Storage commands waiting for [`Runtime::run_pending`].
    pending: VecDeque<DbCmd>,
}

/// What the page should do after a message.
#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Frame {
    /// The view to draw, if it changed.
    pub view: Option<ViewModel>,
    pub effects: Vec<PlatformCmd>,
    /// Storage writes that failed, for display.
    pub errors: Vec<String>,
}

impl Frame {
    fn then(&mut self, next: Frame) {
        if next.view.is_some() {
            self.view = next.view;
        }
        self.effects.extend(next.effects);
        self.errors.extend(next.errors);
    }
}

impl Runtime {
    /// Wraps an open store. Send [`Event::Opened`] next to load the due cards.
    pub fn new(store: Store) -> Self {
        let scheduler = Scheduler::default();
        Self {
            model: Model::new(scheduler.clone()),
            store,
            scheduler,
            pending: VecDeque::new(),
        }
    }

    /// Runs `update` for one message. Storage work waits for
    /// [`Runtime::run_pending`].
    pub fn send(&mut self, msg: Msg, env: &Env) -> Frame {
        let mut frame = Frame::default();
        let mut render = false;
        for cmd in update(&mut self.model, msg, env) {
            match cmd {
                Cmd::Render => render = true,
                Cmd::Db(cmd) => self.pending.push_back(cmd),
                Cmd::Platform(cmd) => frame.effects.push(cmd),
            }
        }
        if render {
            frame.view = Some(view(&self.model));
        }
        frame
    }

    /// Performs every queued storage command, and feeds their results back
    /// through `update`. `env` is read once per result.
    pub fn run_pending(&mut self, env: impl Fn() -> Env) -> Frame {
        let mut frame = Frame::default();
        while let Some(cmd) = self.pending.pop_front() {
            let is_load = matches!(cmd, DbCmd::LoadDue { .. });
            let reply = match self.store.apply(cmd) {
                Ok(reply) => reply,
                Err(e) if is_load => Some(Msg::LoadFailed(e.to_string())),
                Err(e) => {
                    frame.errors.push(e.to_string());
                    None
                }
            };
            if let Some(msg) = reply {
                let next = self.send(msg, &env());
                frame.then(next);
            }
        }
        frame
    }

    pub fn view(&self) -> ViewModel {
        view(&self.model)
    }

    /// The whole database as one SQLite file.
    ///
    /// # Errors
    /// On any SQLite failure.
    pub fn export(&mut self) -> Result<Vec<u8>, Error> {
        self.store.export()
    }

    /// Merges a backup into the database, then reloads the due cards.
    ///
    /// # Errors
    /// If the file is not an Almond backup, or on any SQLite failure. Nothing
    /// changes then.
    pub fn import(
        &mut self,
        backup: &[u8],
        env: impl Fn() -> Env,
    ) -> Result<(Imported, Frame), Error> {
        let imported = self.store.import(backup, &self.scheduler)?;
        let mut frame = self.send(Event::Close.into(), &env());
        frame.then(self.run_pending(env));
        Ok((imported, frame))
    }
}
