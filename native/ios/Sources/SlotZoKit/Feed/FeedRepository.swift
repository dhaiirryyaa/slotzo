import Foundation
import Observation
import Supabase

struct FeedRepository: Sendable {
    let client: SupabaseClient
    let cache: FeedCache
    let scope: String

    func latest() async throws -> [Venue] {
        try await client.from("sz_venues")
            .select("id,name,sport,area,hourly_inr,cover_path")
            .eq("published", value: true)
            .order("updated_at", ascending: false)
            .order("id", ascending: true)
            .limit(100).execute().value
    }

    func observe(_ reload: @MainActor @Sendable () async -> Void) async {
        while !Task.isCancelled {
            let channel = client.channel("venues-" + UUID().uuidString)
            let changes = channel.postgresChange(UpdateAction.self, table: "sz_feed_revision")
            do {
                try await channel.subscribeWithError()
                await reload() // cover writes between the initial read and subscription
                for await _ in changes {
                    if Task.isCancelled { break }
                    await reload()
                }
            } catch { /* Retain the last complete page while disconnected. */ }
            await client.removeChannel(channel)
            if Task.isCancelled { return }
            try? await Task.sleep(for: .seconds(10))
        }
    }
}

@MainActor @Observable
final class FeedViewModel {
    private let repository: FeedRepository
    private var queued = false
    private(set) var venues: [Venue] = []
    private(set) var refreshing = false
    private(set) var lastSync: Date?
    private(set) var warning: String?
    var search = ""
    var results: [Venue] { venues.filter { $0.matches(search) } }

    init(repository: FeedRepository) { self.repository = repository }

    func start() async {
        if lastSync == nil, let (rows,date) = try? await repository.cache.read(repository.scope), lastSync == nil {
            venues = rows
            lastSync = date
        }
        async let watch: Void = repository.observe { [weak self] in await self?.refresh() }
        await refresh()
        await watch
    }

    func refresh() async {
        if refreshing { queued = true; return }
        refreshing = true
        defer { refreshing = false }
        repeat {
            queued = false
            do {
                let rows = try await repository.latest()
                try Task.checkCancellation()
                let date = Date()
                venues = rows
                lastSync = date
                warning = nil
                do { try await repository.cache.replace(rows, scope: repository.scope, at: date) }
                catch { warning = "Live results available. Couldn’t save an offline copy." }
            } catch {
                if Task.isCancelled { return }
                warning = lastSync == nil ? "Couldn’t load venues." : "Showing saved results. Prices may have changed."
            }
        } while queued && !Task.isCancelled
    }
}
