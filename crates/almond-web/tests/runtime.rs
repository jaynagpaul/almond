//! The browser runtime with real SQLite (in memory) and a fixed clock.

use almond_core::{Env, Event, Haptic, Msg, PlatformCmd, Rating, TimeZone, Timestamp, ViewModel};
use almond_store::Store;
use almond_web::{Frame, Runtime};

fn env() -> Env {
    Env {
        now: Timestamp::from_millisecond(1_800_000_000_000).unwrap(),
        tz: TimeZone::UTC,
        entropy: rand_bits(),
    }
}

/// Distinct ids per call, as the browser's crypto would give.
fn rand_bits() -> u128 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(1);
    u128::from(N.fetch_add(1, Ordering::Relaxed)) << 40
}

/// One event the way the worker handles it: draw, then store.
fn handle(rt: &mut Runtime, event: Event) -> (Frame, Frame) {
    let drawn = rt.send(Msg::Event(event), &env());
    let stored = rt.run_pending(env);
    (drawn, stored)
}

fn opened(store: Store) -> Runtime {
    let mut rt = Runtime::new(store);
    handle(&mut rt, Event::Opened);
    rt
}

fn add(rt: &mut Runtime, front: &str) {
    handle(
        rt,
        Event::AddCard {
            front: front.into(),
            back: "back".into(),
        },
    );
}

#[test]
fn opening_shows_loading_and_then_the_due_count() {
    let mut rt = Runtime::new(Store::open_in_memory().unwrap());
    let (drawn, stored) = handle(&mut rt, Event::Opened);
    assert_eq!(drawn.view, Some(ViewModel::Loading));
    assert_eq!(stored.view, Some(ViewModel::Home { due: 0 }));
}

#[test]
fn rating_draws_the_next_card_before_the_review_is_written() {
    let mut rt = opened(Store::open_in_memory().unwrap());
    add(&mut rt, "one");
    add(&mut rt, "two");
    handle(&mut rt, Event::StartReview);
    handle(&mut rt, Event::Reveal);

    let (drawn, stored) = handle(
        &mut rt,
        Event::Rate {
            rating: Rating::Good,
        },
    );
    let Some(ViewModel::Review { card }) = drawn.view else {
        panic!("expected the next card, got {:?}", drawn.view);
    };
    assert_eq!(card.front, "two");
    assert_eq!(drawn.effects, [PlatformCmd::Haptic { kind: Haptic::Rate }]);
    // The write produces nothing new to draw, and does not fail.
    assert_eq!(stored, Frame::default());
}

#[test]
fn a_backup_restores_into_a_fresh_install() {
    let mut phone = opened(Store::open_in_memory().unwrap());
    add(&mut phone, "one");
    add(&mut phone, "two");
    handle(&mut phone, Event::StartReview);
    handle(&mut phone, Event::Reveal);
    handle(
        &mut phone,
        Event::Rate {
            rating: Rating::Easy,
        },
    );
    let backup = phone.export().unwrap();

    let mut fresh = opened(Store::open_in_memory().unwrap());
    let (imported, frame) = fresh.import(&backup, env).unwrap();
    assert_eq!((imported.cards, imported.reviews), (2, 1));
    // "one" was rated Easy, so only "two" is due.
    assert_eq!(frame.view, Some(ViewModel::Home { due: 1 }));
}

#[test]
fn a_bad_backup_changes_nothing() {
    let mut rt = opened(Store::open_in_memory().unwrap());
    add(&mut rt, "one");
    assert!(rt.import(b"nope", env).is_err());
    assert_eq!(rt.view(), ViewModel::Home { due: 1 });
}
