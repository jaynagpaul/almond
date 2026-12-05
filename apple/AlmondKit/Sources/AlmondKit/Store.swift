import Foundation
import Observation

/// The core's latest view, observable by SwiftUI. Swift's whole state.
///
/// `send` runs the core's `update` synchronously, and the core calls back
/// `changed` before `send` returns, so the next frame already draws the new
/// view. Results from storage arrive later on the core's worker thread and
/// hop to the main thread.
@MainActor
@Observable
public final class Store {
    public private(set) var view: ViewModel

    @ObservationIgnored private let core: Core

    /// - Parameter perform: runs the platform effects the core asks for.
    public init(
        databaseURL: URL,
        perform: @escaping @MainActor (PlatformCmd) -> Void = { _ in }
    ) throws {
        let shell = ShellBridge(perform: perform)
        core = try Core(
            dbPath: databaseURL.path,
            timeZone: TimeZone.current.identifier,
            shell: shell
        )
        view = core.view()
        shell.store = self
    }

    public func send(_ event: Event) {
        core.dispatch(event: event)
    }

    /// Call when the system time zone changes: Home recounts what is due
    /// today in the new zone.
    public func timeZoneChanged() {
        NSTimeZone.resetSystemTimeZone()
        core.setTimeZone(timeZone: TimeZone.current.identifier)
        core.dispatch(event: .opened)
    }

    fileprivate func refresh() {
        view = core.view()
    }
}

/// Receives the core's callbacks, which may come from any thread, and runs
/// them on the main thread in the order they were sent.
private final class ShellBridge: Shell, @unchecked Sendable {
    // Set once, on the main thread, right after the core opens; read only there.
    @MainActor weak var store: Store?
    private let run: @MainActor (PlatformCmd) -> Void

    init(perform: @escaping @MainActor (PlatformCmd) -> Void) {
        run = perform
    }

    func changed() {
        onMain { $0.store?.refresh() }
    }

    func perform(cmd: PlatformCmd) {
        onMain { $0.run(cmd) }
    }

    private func onMain(_ body: @escaping @MainActor (ShellBridge) -> Void) {
        if Thread.isMainThread {
            MainActor.assumeIsolated { body(self) }
        } else {
            DispatchQueue.main.async { MainActor.assumeIsolated { body(self) } }
        }
    }
}
