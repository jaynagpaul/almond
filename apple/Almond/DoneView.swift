import AlmondKit
import SwiftUI

struct DoneView: View {
    let reviewed: UInt32
    let canUndo: Bool
    @Environment(Store.self) private var store

    var body: some View {
        VStack(spacing: 16) {
            Spacer()
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 64))
                .foregroundStyle(.green)
                .symbolEffect(.bounce, value: reviewed)
            Text("All done")
                .font(.system(.largeTitle, design: .rounded, weight: .semibold))
            Text("^[\(reviewed) card](inflect: true) reviewed")
                .foregroundStyle(.secondary)
                .accessibilityIdentifier("reviewed-count")
            Spacer()
            Button {
                store.send(.close)
            } label: {
                Text("Finish")
                    .font(.headline)
                    .frame(maxWidth: 320)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.extraLarge)
            .keyboardShortcut(.defaultAction)
            .accessibilityIdentifier("finish")
        }
        .padding(24)
        .toolbar { SessionToolbar(canUndo: canUndo) }
    }
}
