import AlmondKit
import SwiftUI

/// Draws whatever the core says the screen is. No decisions live here.
struct RootView: View {
    @Environment(Store.self) private var store

    var body: some View {
        NavigationStack {
            ZStack {
                switch store.view {
                case .loading:
                    // Loads take milliseconds; a spinner would only flash.
                    Color.clear
                case .home(let due):
                    HomeView(due: due)
                case .review(let card):
                    ReviewView(card: card)
                case .done(let reviewed, let canUndo):
                    DoneView(reviewed: reviewed, canUndo: canUndo)
                case .failed(let message):
                    ContentUnavailableView {
                        Label("Couldn’t load your cards", systemImage: "exclamationmark.triangle")
                    } description: {
                        Text(message)
                    } actions: {
                        Button("Try Again") { store.send(.opened) }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .animation(.snappy(duration: 0.22), value: store.view)
    }
}
