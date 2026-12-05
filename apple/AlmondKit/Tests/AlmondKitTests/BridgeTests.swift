import AlmondKit
import Foundation
import XCTest

/// The Rust core driven through the generated Swift bindings, with real
/// SQLite underneath: what the app does, minus the drawing.
final class BridgeTests: XCTestCase {
    func testACardIsAddedReviewedAndScheduledForLater() throws {
        let shell = RecordingShell()
        let core = try Core(dbPath: freshDatabase().path, timeZone: "America/Los_Angeles", shell: shell)
        XCTAssertEqual(settle(core), .home(due: 0))

        core.dispatch(event: .addCard(front: " gato ", back: "cat"))
        XCTAssertEqual(core.view(), .home(due: 1), "adding updates the view before dispatch returns")

        core.dispatch(event: .startReview)
        let front = try XCTUnwrap(reviewCard(core))
        XCTAssertEqual(front.front, "gato", "input is trimmed")
        XCTAssertNil(front.back)
        XCTAssertNil(front.intervals)
        XCTAssertEqual(front.remaining, 1)

        core.dispatch(event: .reveal)
        let back = try XCTUnwrap(reviewCard(core))
        XCTAssertEqual(back.back, "cat")
        let intervals = try XCTUnwrap(back.intervals)
        // A new card forgotten comes back in minutes; remembered, in days.
        XCTAssertTrue(intervals.again.hasSuffix("m"), intervals.again)
        XCTAssertTrue(intervals.good.hasSuffix("d"), intervals.good)

        core.dispatch(event: .rate(rating: .good))
        XCTAssertEqual(core.view(), .done(reviewed: 1, canUndo: true))
        XCTAssertEqual(shell.performed, [.haptic(kind: .reveal), .haptic(kind: .finished)])

        // Days away: nothing is due for the rest of today.
        core.dispatch(event: .close)
        XCTAssertEqual(settle(core), .home(due: 0))
    }

    func testUndoPutsTheCardBackAndThatSurvivesARelaunch() throws {
        let db = try freshDatabase()
        do {
            let core = try Core(dbPath: db.path, timeZone: "Asia/Kolkata", shell: RecordingShell())
            _ = settle(core)
            core.dispatch(event: .addCard(front: "perro", back: "dog"))
            core.dispatch(event: .startReview)
            core.dispatch(event: .reveal)
            core.dispatch(event: .rate(rating: .easy))
            core.dispatch(event: .undo)
            let card = try XCTUnwrap(reviewCard(core))
            XCTAssertEqual(card.back, "dog", "undo returns to the revealed card")
            XCTAssertFalse(card.canUndo)
            core.dispatch(event: .close)
            // The reload queues behind the writes, so this also waits for them.
            XCTAssertEqual(settle(core), .home(due: 1))
        }
        let relaunched = try Core(dbPath: db.path, timeZone: "Asia/Kolkata", shell: RecordingShell())
        XCTAssertEqual(settle(relaunched), .home(due: 1))
    }

    func testABadDatabasePathThrows() {
        XCTAssertThrowsError(
            try Core(dbPath: "/nonexistent/dir/almond.db", timeZone: "UTC", shell: RecordingShell())
        )
    }

    @MainActor
    func testTheStoreRedrawsSynchronouslyAndForwardsPlatformEffects() throws {
        var performed: [PlatformCmd] = []
        let store = try Store(databaseURL: freshDatabase()) { performed.append($0) }
        XCTAssertEqual(store.view, .loading)

        // The load finishes on the core's worker thread and hops to main.
        let loaded = expectation(description: "loaded")
        Task { @MainActor in
            while store.view == .loading { await Task.yield() }
            loaded.fulfill()
        }
        wait(for: [loaded], timeout: 5)
        XCTAssertEqual(store.view, .home(due: 0))

        store.send(.addCard(front: "gato", back: "cat"))
        XCTAssertEqual(store.view, .home(due: 1))
        store.send(.startReview)
        store.send(.reveal)
        XCTAssertEqual(performed, [.haptic(kind: .reveal)])
        guard case .review(let card) = store.view else { return XCTFail("\(store.view)") }
        XCTAssertEqual(card.back, "cat")
    }
}

private final class RecordingShell: Shell, @unchecked Sendable {
    private let lock = NSLock()
    private var cmds: [PlatformCmd] = []

    var performed: [PlatformCmd] { lock.withLock { cmds } }

    func changed() {}

    func perform(cmd: PlatformCmd) {
        lock.withLock { cmds.append(cmd) }
    }
}

private func freshDatabase() throws -> URL {
    let dir = FileManager.default.temporaryDirectory
        .appendingPathComponent("almond-tests-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir.appendingPathComponent("almond.db")
}

/// Waits for a load on the core's worker thread to land.
private func settle(_ core: Core, timeout: TimeInterval = 5) -> ViewModel {
    let deadline = Date().addingTimeInterval(timeout)
    while core.view() == .loading, Date() < deadline {
        Thread.sleep(forTimeInterval: 0.002)
    }
    return core.view()
}

private func reviewCard(_ core: Core) -> CardView? {
    guard case .review(let card) = core.view() else { return nil }
    return card
}
