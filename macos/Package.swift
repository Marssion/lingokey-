// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "LingoKeyMac",
    platforms: [.macOS(.v13)],
    targets: [
        .executableTarget(
            name: "LingoKeyMac",
            path: "Sources",
            linkerSettings: [
                .linkedFramework("Cocoa"),
                .linkedFramework("ApplicationServices"),
                .linkedFramework("Carbon")
            ]
        )
    ]
)
