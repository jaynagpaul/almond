import AlmondKit
import SwiftUI

struct ReviewView: View {
    let card: CardView
    @Environment(Store.self) private var store

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 20) {
                    Text(card.front)
                        .font(.system(.title, design: .rounded, weight: .medium))
                        .accessibilityIdentifier("card-front")
                    if let back = card.back {
                        Capsule()
                            .fill(.quaternary)
                            .frame(width: 40, height: 3)
                        Text(back)
                            .font(.system(.title2, design: .rounded))
                            .foregroundStyle(.secondary)
                            .accessibilityIdentifier("card-back")
                            .transition(.opacity.combined(with: .offset(y: 8)))
                    }
                }
                .multilineTextAlignment(.center)
                .padding(.horizontal, 28)
                .padding(.vertical, 48)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(maxHeight: .infinity)
            // Tapping the card reveals it; the core ignores this once revealed.
            .contentShape(Rectangle())
            .onTapGesture { store.send(.reveal) }

            Group {
                if let intervals = card.intervals {
                    RatingBar(intervals: intervals)
                } else {
                    Button {
                        store.send(.reveal)
                    } label: {
                        Text("Show Answer")
                            .font(.headline)
                            .frame(maxWidth: .infinity, minHeight: 36)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.large)
                    .keyboardShortcut(.space, modifiers: [])
                    .accessibilityIdentifier("reveal")
                }
            }
            .frame(maxWidth: 640)
            .padding(16)
        }
        .navigationTitle("\(card.remaining) left")
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar { SessionToolbar(canUndo: card.canUndo) }
    }
}

private struct RatingBar: View {
    let intervals: Intervals
    @Environment(Store.self) private var store

    var body: some View {
        HStack(spacing: 8) {
            button("Again", intervals.again, .again, .red, "1")
            button("Hard", intervals.hard, .hard, .orange, "2")
            button("Good", intervals.good, .good, .green, "3")
            button("Easy", intervals.easy, .easy, .blue, "4")
        }
    }

    private func button(
        _ title: String, _ interval: String, _ rating: Rating, _ tint: Color, _ key: Character
    ) -> some View {
        Button {
            store.send(.rate(rating: rating))
        } label: {
            VStack(spacing: 2) {
                Text(title).font(.headline)
                Text(interval).font(.caption).monospacedDigit().opacity(0.75)
            }
            .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.bordered)
        .tint(tint)
        .keyboardShortcut(KeyEquivalent(key), modifiers: [])
        .accessibilityIdentifier("rate-\(title.lowercased())")
    }
}

/// Close and undo, shared by the review and done screens.
struct SessionToolbar: ToolbarContent {
    let canUndo: Bool
    @Environment(Store.self) private var store

    var body: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button {
                store.send(.close)
            } label: {
                Label("Close", systemImage: "xmark")
            }
            .keyboardShortcut(.cancelAction)
            .accessibilityIdentifier("close")
        }
        ToolbarItem(placement: .primaryAction) {
            Button {
                store.send(.undo)
            } label: {
                Label("Undo", systemImage: "arrow.uturn.backward")
            }
            .keyboardShortcut("z")
            .disabled(!canUndo)
            .accessibilityIdentifier("undo")
        }
    }
}
