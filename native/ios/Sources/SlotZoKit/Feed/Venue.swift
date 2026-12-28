import Foundation
import SwiftData

struct Venue: Codable, Identifiable, Sendable, Equatable {
    let id: UUID
    let name, sport, area: String
    let hourly_inr: Int
    let cover_path: String?

    func matches(_ text: String) -> Bool {
        let term = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return term.isEmpty || [name, sport, area].contains { $0.localizedCaseInsensitiveContains(term) }
    }
}

#if os(macOS) && SLOTZO_TEST_CACHE
// Command Line Tools lack the SwiftData macro plug-in. This test double
// is unavailable to every iOS build, including simulators.
actor FeedCache {
    private var rows: [String: (Data, Date)] = [:]
    func read(_ scope: String) throws -> ([Venue],Date)? {
        guard let (data,date) = rows[scope] else { return nil }
        return (try JSONDecoder().decode([Venue].self, from: data),date)
    }
    func replace(_ venues: [Venue], scope: String, at date: Date) throws {
        rows[scope] = (try JSONEncoder().encode(venues),date)
    }
}
#else
// One complete page per signed-in account. Never persist a session in SwiftData.
@Model final class FeedPage {
    @Attribute(.unique) var scope: String
    var payload: Data
    var fetched: Date
    init(scope: String, payload: Data, fetched: Date) {
        self.scope = scope
        self.payload = payload
        self.fetched = fetched
    }
}

@ModelActor actor FeedCache {
    private func page(_ scope: String) throws -> FeedPage? {
        var request = FetchDescriptor<FeedPage>(predicate: #Predicate { $0.scope == scope })
        request.fetchLimit = 1
        return try modelContext.fetch(request).first
    }

    func read(_ scope: String) throws -> ([Venue],Date)? {
        guard let row = try page(scope) else { return nil }
        return (try JSONDecoder().decode([Venue].self, from: row.payload),row.fetched)
    }

    func replace(_ venues: [Venue], scope: String, at date: Date) throws {
        let data = try JSONEncoder().encode(venues)
        if let existing = try page(scope) {
            existing.payload = data
            existing.fetched = date
        } else {
            modelContext.insert(FeedPage(scope: scope, payload: data, fetched: date))
        }
        do { try modelContext.save() } catch { modelContext.rollback(); throw error }
    }
}
#endif
