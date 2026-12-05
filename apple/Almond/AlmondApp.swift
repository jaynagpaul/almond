import AlmondKit
import SwiftUI

@main
struct AlmondApp: App {
    @State private var opened: Result<Store, Error>
    @Environment(\.scenePhase) private var scenePhase
    @State private var wasInBackground = false

    init() {
        _opened = State(initialValue: Result { try Store(databaseURL: databaseURL(), perform: Haptics.play) })
    }

    var body: some Scene {
        WindowGroup {
            switch opened {
            case .success(let store):
                RootView()
                    .environment(store)
                    .onChange(of: scenePhase) { _, phase in
                        // Back from the background (through .inactive): pick
                        // up cards that came due. The core keeps a session.
                        if phase == .background { wasInBackground = true }
                        if phase == .active, wasInBackground {
                            wasInBackground = false
                            store.send(.opened)
                        }
                    }
                    .onReceive(NotificationCenter.default.publisher(for: .NSSystemTimeZoneDidChange)) { _ in
                        store.timeZoneChanged()
                    }
            case .failure(let error):
                ContentUnavailableView(
                    "Almond couldn’t open your cards",
                    systemImage: "exclamationmark.triangle",
                    description: Text(error.localizedDescription)
                )
            }
        }
        #if os(macOS)
        .defaultSize(width: 520, height: 640)
        // One window: ⌘N adds a card instead of opening another window.
        .commands { CommandGroup(replacing: .newItem) {} }
        #endif
    }
}

/// Where the cards live. UI tests ask for a fresh, empty database.
private func databaseURL() throws -> URL {
    let fm = FileManager.default
    if ProcessInfo.processInfo.environment["ALMOND_FRESH_DATABASE"] != nil {
        return fm.temporaryDirectory.appendingPathComponent("almond-\(UUID().uuidString).db")
    }
    let dir = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        .appendingPathComponent("Almond", isDirectory: true)
    try fm.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir.appendingPathComponent("almond.db")
}
