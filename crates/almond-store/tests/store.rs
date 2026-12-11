use almond_core::{Card, CardId, DbCmd, Msg, Rating, Review, ReviewId, Scheduler, Timestamp};
use almond_store::{Imported, Store};

const DAY: i64 = 86_400_000;

fn at(day: i64) -> Timestamp {
    Timestamp::from_millisecond(1_800_000_000_000 + day * DAY).unwrap()
}

fn new_card(store: &mut Store, n: u128, front: &str) -> CardId {
    let card = Card {
        id: CardId::new(at(0), n),
        front: front.into(),
        back: "back".into(),
    };
    let id = card.id;
    store.apply(DbCmd::InsertCard(card)).unwrap();
    id
}

/// Reviews `card` the way the runtime does: one FSRS step from the cached state.
fn review(
    store: &mut Store,
    s: &Scheduler,
    card: CardId,
    day: i64,
    rating: Rating,
    n: u128,
) -> Review {
    let prev = store.state(card).unwrap();
    let review = Review {
        id: ReviewId::new(at(day), n),
        card,
        at: at(day),
        rating,
        took_ms: 1_000,
    };
    let state = s.advance(prev.as_ref(), rating, at(day));
    store
        .apply(DbCmd::RecordReview {
            review: review.clone(),
            state,
        })
        .unwrap();
    review
}

fn due_fronts(store: &mut Store, day: i64) -> Vec<String> {
    match store
        .apply(DbCmd::LoadDue {
            now: at(day),
            day_end: at(day),
            limit: 100,
        })
        .unwrap()
    {
        Some(Msg::DueLoaded(due)) => due.into_iter().map(|d| d.card.front).collect(),
        other => panic!("expected DueLoaded, got {other:?}"),
    }
}

#[test]
fn new_cards_are_due_in_the_order_they_were_added() {
    let mut store = Store::open_in_memory().unwrap();
    new_card(&mut store, 2, "second");
    new_card(&mut store, 1, "first");
    assert_eq!(due_fronts(&mut store, 0), ["first", "second"]);
}

#[test]
fn a_reviewed_card_leaves_the_queue_until_it_is_due() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    let card = new_card(&mut store, 1, "q");
    review(&mut store, &s, card, 0, Rating::Good, 1);

    assert!(due_fronts(&mut store, 0).is_empty());
    let due = store.state(card).unwrap().unwrap().due;
    let due_day = (due.as_millisecond() - at(0).as_millisecond()) / DAY + 1;
    assert_eq!(due_fronts(&mut store, due_day), ["q"]);
}

#[test]
fn recording_the_same_review_twice_changes_nothing() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    let card = new_card(&mut store, 1, "q");
    let r = review(&mut store, &s, card, 0, Rating::Good, 1);
    let state = store.state(card).unwrap().unwrap();

    // A retry with a different (wrong) state must not overwrite the cache.
    let bogus = s.advance(None, Rating::Again, at(9));
    store
        .apply(DbCmd::RecordReview {
            review: r,
            state: bogus,
        })
        .unwrap();
    assert_eq!(store.reviews(card).unwrap().len(), 1);
    assert_eq!(store.state(card).unwrap(), Some(state));
}

#[test]
fn undo_restores_the_previous_state_and_drops_the_review_from_the_fold() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    let card = new_card(&mut store, 1, "q");
    review(&mut store, &s, card, 0, Rating::Good, 1);
    let before = store.state(card).unwrap();
    let r = review(&mut store, &s, card, 4, Rating::Again, 2);

    for _ in 0..2 {
        store
            .apply(DbCmd::UndoReview {
                review: r.id,
                card,
                restore: before,
            })
            .unwrap();
    }
    assert_eq!(store.state(card).unwrap(), before);
    assert_eq!(store.reviews(card).unwrap().len(), 1);
}

#[test]
fn undoing_a_first_review_makes_the_card_new_again() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    let card = new_card(&mut store, 1, "q");
    let r = review(&mut store, &s, card, 0, Rating::Good, 1);
    store
        .apply(DbCmd::UndoReview {
            review: r.id,
            card,
            restore: None,
        })
        .unwrap();
    assert_eq!(store.state(card).unwrap(), None);
    assert_eq!(due_fronts(&mut store, 0), ["q"]);
}

#[test]
fn rebuilding_from_the_log_reproduces_the_cache_exactly() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    let ratings = [
        Rating::Good,
        Rating::Again,
        Rating::Hard,
        Rating::Easy,
        Rating::Good,
    ];
    let mut n = 0;
    let cards: Vec<_> = (0..20)
        .map(|i| new_card(&mut store, 1_000 + i, "q"))
        .collect();
    for (i, card) in cards.iter().enumerate() {
        for (day, rating) in ratings.iter().cycle().skip(i).take(5).enumerate() {
            n += 1;
            review(&mut store, &s, *card, day as i64 * 3, *rating, n);
        }
    }
    let cached: Vec<_> = cards.iter().map(|c| store.state(*c).unwrap()).collect();

    assert_eq!(store.rebuild_states(&s).unwrap(), 20);
    let rebuilt: Vec<_> = cards.iter().map(|c| store.state(*c).unwrap()).collect();
    assert_eq!(cached, rebuilt);
}

#[test]
fn reopening_a_database_keeps_its_data() {
    let dir = std::env::temp_dir().join(format!("almond-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("almond.db");
    {
        let mut store = Store::open(&path).unwrap();
        new_card(&mut store, 1, "kept");
    }
    let mut store = Store::open(&path).unwrap();
    assert_eq!(due_fronts(&mut store, 0), ["kept"]);
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn long_intervals_are_due_all_day_but_short_steps_wait_their_turn() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    let hard = new_card(&mut store, 1, "hard");
    review(&mut store, &s, hard, 0, Rating::Hard, 1);
    let good = new_card(&mut store, 2, "good");
    review(&mut store, &s, good, 0, Rating::Good, 2);

    let hard_due = store.state(hard).unwrap().unwrap().due;
    let good_due = store.state(good).unwrap().unwrap().due;
    assert!(hard_due < at(1), "Hard on a new card is a sub-day step");
    assert!(good_due > at(1), "Good on a new card is days away");

    // Just before each is due, with the study day ending after both.
    let day_end = Timestamp::from_millisecond(good_due.as_millisecond() + DAY).unwrap();
    let before_hard = Timestamp::from_millisecond(hard_due.as_millisecond() - 1).unwrap();
    let fronts = |store: &Store, now| -> Vec<String> {
        store
            .due(now, day_end, 100)
            .unwrap()
            .into_iter()
            .map(|d| d.card.front)
            .collect()
    };
    assert_eq!(fronts(&store, before_hard), ["good"]);
    assert_eq!(fronts(&store, hard_due), ["hard", "good"]);
}

#[test]
fn a_backup_restores_cards_reviews_and_schedule_into_an_empty_store() {
    let s = Scheduler::default();
    let mut phone = Store::open_in_memory().unwrap();
    let card = new_card(&mut phone, 1, "q");
    new_card(&mut phone, 2, "new");
    review(&mut phone, &s, card, 0, Rating::Good, 1);
    let r = review(&mut phone, &s, card, 3, Rating::Again, 2);
    phone
        .apply(DbCmd::UndoReview {
            review: r.id,
            card,
            restore: None,
        })
        .unwrap();
    phone.rebuild_states(&s).unwrap();
    let backup = phone.export().unwrap();

    let mut restored = Store::open_in_memory().unwrap();
    let imported = restored.import(&backup, &s).unwrap();
    assert_eq!(
        imported,
        Imported {
            cards: 2,
            reviews: 2,
            undone: 1
        }
    );
    assert_eq!(
        restored.reviews(card).unwrap(),
        phone.reviews(card).unwrap()
    );
    assert_eq!(restored.state(card).unwrap(), phone.state(card).unwrap());
    assert_eq!(due_fronts(&mut restored, 0), ["new"]);
}

#[test]
fn importing_the_same_backup_twice_changes_nothing() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    let card = new_card(&mut store, 1, "q");
    review(&mut store, &s, card, 0, Rating::Good, 1);
    let backup = store.export().unwrap();

    assert_eq!(store.import(&backup, &s).unwrap(), Imported::default());
    assert_eq!(store.reviews(card).unwrap().len(), 1);
}

#[test]
fn importing_merges_reviews_made_on_both_sides_and_refolds_the_schedule() {
    let s = Scheduler::default();
    let mut a = Store::open_in_memory().unwrap();
    let card = new_card(&mut a, 1, "q");
    let mut b = Store::open_in_memory().unwrap();
    b.import(&a.export().unwrap(), &s).unwrap();

    let first = review(&mut a, &s, card, 0, Rating::Good, 1);
    let second = review(&mut b, &s, card, 5, Rating::Hard, 2);
    a.import(&b.export().unwrap(), &s).unwrap();

    assert_eq!(a.reviews(card).unwrap(), [first, second]);
    // The same as one device that saw both reviews in order.
    let mut one = Store::open_in_memory().unwrap();
    new_card(&mut one, 1, "q");
    review(&mut one, &s, card, 0, Rating::Good, 1);
    review(&mut one, &s, card, 5, Rating::Hard, 2);
    assert_eq!(a.state(card).unwrap(), one.state(card).unwrap());
}

#[test]
fn a_backup_of_a_file_database_imports() {
    let dir = std::env::temp_dir().join(format!("almond-backup-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let mut store = Store::open(dir.join("almond.db")).unwrap();
    new_card(&mut store, 1, "kept");
    let backup = store.export().unwrap();
    drop(store);
    std::fs::remove_dir_all(dir).unwrap();

    let mut restored = Store::open_in_memory().unwrap();
    restored.import(&backup, &Scheduler::default()).unwrap();
    assert_eq!(due_fronts(&mut restored, 0), ["kept"]);
}

#[test]
fn a_file_that_is_not_an_almond_backup_is_refused_and_changes_nothing() {
    let s = Scheduler::default();
    let mut store = Store::open_in_memory().unwrap();
    new_card(&mut store, 1, "q");
    let e = store.import(b"not a database", &s);
    eprintln!("{e:?}");
    assert!(e.is_err());
    assert!(store.import(&[], &s).is_err());
    assert_eq!(due_fronts(&mut store, 0), ["q"]);
    // The store still works, and a real backup still imports after a failure.
    let backup = store.export().unwrap();
    assert!(store.import(&backup, &s).is_ok());
}

/// A backup made from a store, then altered with raw SQL.
fn tampered_backup(name: &str, sql: &str) -> Vec<u8> {
    let dir = std::env::temp_dir().join(format!("almond-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("almond.db");
    {
        let s = Scheduler::default();
        let mut store = Store::open(&path).unwrap();
        let card = new_card(&mut store, 1, "q");
        review(&mut store, &s, card, 0, Rating::Good, 1);
    }
    rusqlite::Connection::open(&path)
        .unwrap()
        .execute_batch(sql)
        .unwrap();
    let backup = Store::open(&path).unwrap().export().unwrap();
    std::fs::remove_dir_all(dir).unwrap();
    backup
}

#[test]
fn a_damaged_backup_is_refused_whole() {
    let s = Scheduler::default();
    for (name, sql) in [
        (
            "short-id",
            "PRAGMA foreign_keys = OFF; UPDATE cards SET id = zeroblob(15);",
        ),
        (
            "bad-rating",
            "PRAGMA ignore_check_constraints = ON; UPDATE reviews SET rating = 7;",
        ),
    ] {
        let backup = tampered_backup(name, sql);
        let mut store = Store::open_in_memory().unwrap();
        new_card(&mut store, 9, "mine");
        assert!(store.import(&backup, &s).is_err(), "{name} was accepted");
        assert_eq!(
            due_fronts(&mut store, 0),
            ["mine"],
            "{name} changed the store"
        );
    }
}

#[test]
fn a_backup_from_a_newer_version_is_refused() {
    let backup = tampered_backup("newer", "PRAGMA user_version = 2;");
    let mut store = Store::open_in_memory().unwrap();
    let err = store.import(&backup, &Scheduler::default()).unwrap_err();
    assert!(err.to_string().contains("newer version"), "{err}");
}
