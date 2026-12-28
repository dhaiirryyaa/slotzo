import Foundation
import SwiftData
#if os(macOS) && SLOTZO_TEST_CACHE
// Standalone check for machines with Command Line Tools only.
@main enum CheckFeed {
    static func main() async throws { try await exerciseCache() }
}
#else
import XCTest
@testable import SlotZoKit

final class FeedTests: XCTestCase {
    func testSnapshotIsolation() async throws { try await exerciseCache() }
}
#endif

private enum Failure: Error { case mismatch }
private func exerciseCache() async throws {
    #if os(macOS) && SLOTZO_TEST_CACHE
    let cache = FeedCache()
    #else
    let config = ModelConfiguration(isStoredInMemoryOnly: true)
    let container = try ModelContainer(for: FeedPage.self, configurations: config)
    let cache = FeedCache(modelContainer: container)
    #endif
    let json = #"{"id":"00000000-0000-0000-0000-000000000001","name":"Court","sport":"Tennis","area":"North","hourly_inr":300,"cover_path":null}"#
    let v = try JSONDecoder().decode(Venue.self, from: Data(json.utf8))
    guard v.matches("  TENnis "), !v.matches("cricket") else { throw Failure.mismatch }
    try await cache.replace([v], scope: "a", at: Date())
    let first = try await cache.read("a")
    let other = try await cache.read("b")
    guard first?.0 == [v], other == nil else { throw Failure.mismatch }
    try await cache.replace([], scope: "a", at: Date())
    let empty = try await cache.read("a")
    guard empty?.0 == [] else { throw Failure.mismatch }
}
