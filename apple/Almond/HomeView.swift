import AlmondKit
import SwiftUI

struct HomeView: View {
    let due: UInt32
    @Environment(Store.self) private var store
    @State private var adding = false

    var body: some View {
        VStack(spacing: 8) {
            Spacer()
            Text(due, format: .number)
                .font(.system(size: 96, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .contentTransition(.numericText(value: Double(due)))
                .accessibilityIdentifier("due-count")
            Text(due == 1 ? "card due" : "cards due")
                .font(.title3)
                .foregroundStyle(.secondary)
            Spacer()
            Button {
                store.send(.startReview)
            } label: {
                Text("Study")
                    .font(.headline)
                    .frame(maxWidth: 320)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.extraLarge)
            .keyboardShortcut(.defaultAction)
            .disabled(due == 0)
            .accessibilityIdentifier("study")
        }
        .padding(24)
        .navigationTitle("Almond")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    adding = true
                } label: {
                    Label("Add Card", systemImage: "plus")
                }
                .keyboardShortcut("n")
                .accessibilityIdentifier("add-card")
            }
        }
        .sheet(isPresented: $adding) {
            AddCardView()
        }
    }
}
