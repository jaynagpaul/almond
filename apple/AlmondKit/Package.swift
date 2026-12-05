// swift-tools-version: 5.9
// The Rust core as a Swift library. Run scripts/build-apple.sh first: it
// builds AlmondFFI.xcframework and the generated bindings this package wraps.
import PackageDescription

let package = Package(
    name: "AlmondKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "AlmondKit", targets: ["AlmondKit"])],
    targets: [
        .binaryTarget(name: "AlmondFFI", path: "AlmondFFI.xcframework"),
        .target(name: "AlmondKit", dependencies: ["AlmondFFI"]),
        .testTarget(name: "AlmondKitTests", dependencies: ["AlmondKit"]),
    ]
)
