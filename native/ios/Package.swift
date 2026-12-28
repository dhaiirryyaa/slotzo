// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SlotZoKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "SlotZoKit", targets: ["SlotZoKit"])],
    dependencies: [
        .package(url: "https://github.com/supabase/supabase-swift.git", exact: "2.41.1"),
        .package(url: "https://github.com/onevcat/Kingfisher.git", exact: "8.3.2")
    ],
    targets: [
        .target(name: "SlotZoKit", dependencies: [
            .product(name: "Supabase", package: "supabase-swift"),
            .product(name: "Kingfisher", package: "Kingfisher")
        ]),
        .testTarget(name: "SlotZoKitTests", dependencies: ["SlotZoKit"])
    ]
)
