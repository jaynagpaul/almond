import AlmondKit
import SwiftUI

/// Adds cards one after another: each Add clears the fields and returns to
/// the front, so a run of cards never leaves the keyboard.
struct AddCardView: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var front = ""
    @State private var back = ""
    @FocusState private var focus: Side?

    private enum Side { case front, back }

    var body: some View {
        NavigationStack {
            Form {
                TextField("Front", text: $front, axis: .vertical)
                    .focused($focus, equals: .front)
                    .submitLabel(.next)
                    .onSubmit { focus = .back }
                    .accessibilityIdentifier("front-field")
                TextField("Back", text: $back, axis: .vertical)
                    .focused($focus, equals: .back)
                    .submitLabel(.done)
                    .onSubmit(add)
                    .accessibilityIdentifier("back-field")
            }
            .formStyle(.grouped)
            .navigationTitle("New Card")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                        .accessibilityIdentifier("done-adding")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add", action: add)
                        .keyboardShortcut(.return, modifiers: .command)
                        .disabled(front.isBlank || back.isBlank)
                        .accessibilityIdentifier("save-card")
                }
            }
            .onAppear { focus = .front }
        }
        #if os(macOS)
        .frame(minWidth: 420, minHeight: 260)
        #endif
    }

    private func add() {
        guard !front.isBlank, !back.isBlank else { return }
        store.send(.addCard(front: front, back: back))
        front = ""
        back = ""
        focus = .front
    }
}

private extension String {
    var isBlank: Bool { allSatisfy(\.isWhitespace) }
}
