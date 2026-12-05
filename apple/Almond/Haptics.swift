import AlmondKit

#if os(iOS)
import UIKit

enum Haptics {
    private static let impact = UIImpactFeedbackGenerator(style: .soft)
    private static let selection = UISelectionFeedbackGenerator()
    private static let notification = UINotificationFeedbackGenerator()

    @MainActor
    static func play(_ cmd: PlatformCmd) {
        switch cmd {
        case .haptic(.reveal): impact.impactOccurred()
        case .haptic(.rate): selection.selectionChanged()
        case .haptic(.finished): notification.notificationOccurred(.success)
        }
    }
}
#else
import AppKit

enum Haptics {
    /// Felt on a Force Touch trackpad; a no-op elsewhere.
    @MainActor
    static func play(_ cmd: PlatformCmd) {
        let pattern: NSHapticFeedbackManager.FeedbackPattern
        switch cmd {
        case .haptic(.reveal), .haptic(.rate): pattern = .alignment
        case .haptic(.finished): pattern = .levelChange
        }
        NSHapticFeedbackManager.defaultPerformer.perform(pattern, performanceTime: .now)
    }
}
#endif
