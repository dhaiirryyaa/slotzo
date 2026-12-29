import Foundation
import SwiftUI
import SwiftData
import Supabase
import Kingfisher

struct PlayerRow: Codable, Sendable, Identifiable {
    let section, title, detail: String
    let booking_id, ratee_id: UUID?
    var id: String { title + (booking_id?.uuidString ?? "") + (ratee_id?.uuidString ?? "") }
}
struct PlayerDTO: Codable, Sendable {
    let user_id: UUID
    let display_name, slotzo_player_id, level_name: String
    let avatar_storage_path: String?
    let total_verified_games, total_playmates, playpoints_balance, play_xp_total, current_level: Int
    let next_level: Int?
    let rows: [PlayerRow]
}
struct RatingDTO: Codable, Sendable {
    let p_booking, p_ratee: UUID
    var p_sender: UUID? = nil
    let p_skill: Int
    let p_teamwork, p_fair_play, p_punctuality: String
}
#if !SLOTZO_TEST_CACHE
@Model
#endif
final class CachedPlayerProfile {
    var scope: String
    var data: Data
    init(_ scope: String, _ data: Data) { self.scope = scope; self.data = data }
}
#if !SLOTZO_TEST_CACHE
@Model
#endif
final class CachedSportStat {
    var scope: String
    var data: Data
    init(_ scope: String, _ data: Data) { self.scope = scope; self.data = data }
}
#if !SLOTZO_TEST_CACHE
@Model
#endif
final class CachedBadge {
    var scope: String
    var data: Data
    init(_ scope: String, _ data: Data) { self.scope = scope; self.data = data }
}
#if !SLOTZO_TEST_CACHE
@Model
#endif
final class PendingPeerRating {
    var scope: String
    var data: Data
    init(_ scope: String, _ data: Data) { self.scope = scope; self.data = data }
}

actor GamificationSyncEngine {
    let client: SupabaseClient
    let user: UUID
    init(_ client: SupabaseClient, _ user: UUID) { self.client = client; self.user = user }
    func fetch() async throws -> PlayerDTO {
        try await client.rpc("play_id", params: ["p_user":user]).execute().value
    }
    func avatar(_ path: String) async throws -> URL {
        try await client.storage.from("avatars").createSignedURL(path: path, expiresIn: 3600)
    }
    func send(_ rating: RatingDTO) async throws -> String {
        guard try await client.auth.session.user.id == user else { throw CancellationError() }
        var payload = rating
        payload.p_sender = user
        return try await client.rpc("submit_peer_rating", params: payload).execute().value
    }
    func watch(_ update: @escaping @MainActor @Sendable () async -> Void) async {
        while !Task.isCancelled {
            let channel = client.channel("player-" + UUID().uuidString)
            let streams = ["player_profiles","user_badges","squad_members"].map { table in
                channel.postgresChange(AnyAction.self, schema: "public", table: table,
                    filter: .eq("user_id", value: user.uuidString.lowercased()))
            }
            do {
                try await channel.subscribeWithError()
                await update()
                await withTaskGroup(of: Void.self) { group in
                    for events in streams {
                        group.addTask {
                            for await _ in events {
                                if Task.isCancelled { break }
                                await update()
                            }
                        }
                    }
                    await group.next()
                    group.cancelAll()
                }
            } catch {}
            await client.removeChannel(channel)
            try? await Task.sleep(for: .seconds(10))
        }
    }
}

@MainActor @Observable final class PlayerModel {
    let engine: GamificationSyncEngine
    let scope: String
    var profile: PlayerDTO?
    var avatar: URL?
    var notice = ""
    var busy = false
    #if !SLOTZO_TEST_CACHE
    let container: ModelContainer?
    var context: ModelContext? { container?.mainContext }
    #endif

    init(_ client: SupabaseClient, _ user: UUID) {
        engine = GamificationSyncEngine(client,user)
        scope = user.uuidString
        #if !SLOTZO_TEST_CACHE
        container = try? ModelContainer(for: CachedPlayerProfile.self, CachedBadge.self,
            CachedSportStat.self, PendingPeerRating.self, configurations: ModelConfiguration("PlayID"))
        let key = scope
        if let row = try? context?.fetch(FetchDescriptor<CachedPlayerProfile>(predicate: #Predicate { $0.scope == key })).first {
            profile = try? JSONDecoder().decode(PlayerDTO.self, from: row.data)
        }
        #endif
    }

    func queue(_ rating: RatingDTO) async {
        do {
            #if !SLOTZO_TEST_CACHE
            guard let context else { throw CocoaError(.fileWriteUnknown) }
            context.insert(PendingPeerRating(scope,try JSONEncoder().encode(rating)))
            try context.save()
            #else
            notice = try await engine.send(rating)
            #endif
            await refresh()
        } catch { notice = "Could not save rating" }
    }

    func refresh() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            notice = ""
            #if !SLOTZO_TEST_CACHE
            let key = scope
            if let context {
                for row in try context.fetch(FetchDescriptor<PendingPeerRating>(predicate: #Predicate { $0.scope == key })) {
                    notice = "Rating " + (try await engine.send(JSONDecoder().decode(RatingDTO.self, from: row.data)))
                    context.delete(row)
                    try context.save()
                }
            }
            #endif
            let fresh = try await engine.fetch()
            guard fresh.user_id.uuidString == scope else { return }
            let earned = { (p: PlayerDTO) in p.rows.filter { $0.section == "Badges" && $0.detail.hasPrefix("Earned") }.count }
            if let profile, earned(fresh) > earned(profile) { notice = "New badge unlocked!" }
            profile = fresh
            if let path = fresh.avatar_storage_path { avatar = try? await engine.avatar(path) }
            else { avatar = nil }
            #if !SLOTZO_TEST_CACHE
            if let context {
                try context.delete(model: CachedPlayerProfile.self, where: #Predicate { $0.scope == key })
                try context.delete(model: CachedSportStat.self, where: #Predicate { $0.scope == key })
                try context.delete(model: CachedBadge.self, where: #Predicate { $0.scope == key })
                context.insert(CachedPlayerProfile(key,try JSONEncoder().encode(fresh)))
                for row in fresh.rows {
                    if row.section == "Sports" { context.insert(CachedSportStat(key,try JSONEncoder().encode(row))) }
                    if row.section == "Badges" { context.insert(CachedBadge(key,try JSONEncoder().encode(row))) }
                }
                try context.save()
            }
            #endif
        } catch { notice = "Sync unavailable. Saved ratings will retry." }
    }
}

struct PlayIDProfileView: View {
    @ViewState private var model: PlayerModel
    @ViewState private var tab = "Overview"
    @ViewState private var selected: PlayerRow?
    init(client: SupabaseClient, user: UUID) {
        _model = State(initialValue: PlayerModel(client,user))
    }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if !model.notice.isEmpty { Text(model.notice).foregroundStyle(.secondary) }
                if let p = model.profile {
                    HStack {
                        if let url = model.avatar { KFImage(url).resizable().scaledToFill().frame(width: 56,height: 56).clipShape(Circle()) }
                        VStack(alignment: .leading) {
                            Text(p.display_name).font(.title.bold())
                            Text(p.slotzo_player_id).font(.caption.monospaced()).textSelection(.enabled)
                        }
                    }
                    HStack {
                        metric("Games",p.total_verified_games)
                        metric("Playmates",p.total_playmates)
                        metric("PlayPoints",p.playpoints_balance)
                    }
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Level \(p.current_level) · \(p.level_name)").font(.headline)
                        ProgressView(value: Double(p.play_xp_total), total: Double(p.next_level ?? max(1,p.play_xp_total))).tint(.mint)
                        Text("\(p.play_xp_total) Play XP")
                    }.padding().foregroundStyle(.white).background(Color(red:0.05,green:0.16,blue:0.15),in: RoundedRectangle(cornerRadius:20))
                    ScrollView(.horizontal) {
                        HStack {
                            ForEach(["Overview","Sports","Badges","PlayRank","Squads","Activity"],id: \.self) { name in
                                Button(name) { tab = name }.buttonStyle(.bordered).tint(tab == name ? .green : .secondary)
                            }
                        }
                    }
                    let rows = p.rows.filter { $0.section == tab }
                    if rows.isEmpty { Text("No entries yet").foregroundStyle(.secondary) }
                    ForEach(rows.indices,id: \.self) { i in
                        let row = rows[i]
                        if row.booking_id != nil { Button(row.title) { selected = row }; Text(row.detail) }
                        else if tab == "Squads" { SquadDetailView(row: row) }
                        else if tab == "PlayRank" { PlayRankLeaderboardView(row: row) }
                        else { LabeledContent(row.title,value: row.detail) }
                        Divider()
                    }
                }
                if model.busy { ProgressView() }
                Button("Refresh") { Task { await model.refresh() } }
            }.padding()
        }.navigationTitle("Play ID")
        .sheet(item: $selected) { row in
            PostGameRatingSheet(row: row) { rating in Task { await model.queue(rating) } }
        }
        .task { await model.refresh(); await model.engine.watch { await model.refresh() } }
        .task { while !Task.isCancelled { do { try await Task.sleep(for: .seconds(60)); await model.refresh() } catch { break } } }
    }
    func metric(_ name: String,_ n: Int) -> some View {
        VStack { Text(String(n)).font(.title2.bold()); Text(name).font(.caption) }
            .frame(maxWidth:.infinity).padding(.vertical).background(.thinMaterial,in:RoundedRectangle(cornerRadius:14))
    }
}
struct PlayRankLeaderboardView: View {
    let row: PlayerRow
    var body: some View { LabeledContent(row.title,value:row.detail) }
}
struct SquadDetailView: View {
    let row: PlayerRow
    var body: some View { DisclosureGroup(row.title) { Text(row.detail) } }
}
struct PostGameRatingSheet: View {
    let row: PlayerRow
    let send: (RatingDTO) -> Void
    @Environment(\.dismiss) var dismiss
    @ViewState var skill = 0
    @ViewState var team = ""
    @ViewState var fair = ""
    @ViewState var time = "not_enough_info"
    let grades = ["","needs_improvement","good","excellent"]
    var body: some View {
        Form {
            Text(row.title).font(.title2)
            Picker("Skill",selection:$skill) {
                ForEach(0...4,id: \.self) { Text(["Choose","Beginner","Intermediate","Advanced","Expert"][$0]) }
            }
            choice("Teamwork",$team,grades)
            choice("Fair play",$fair,grades)
            choice("Punctuality",$time,["on_time","late","not_enough_info"])
            Button("Submit final rating") {
                if let b = row.booking_id, let r = row.ratee_id {
                    send(RatingDTO(p_booking:b,p_ratee:r,p_skill:skill,p_teamwork:team,p_fair_play:fair,p_punctuality:time))
                    dismiss()
                }
            }.disabled(skill == 0 || team.isEmpty || fair.isEmpty)
            Button("Cancel") { dismiss() }
        }.padding()
    }
    func choice(_ title:String,_ binding:Binding<String>,_ options:[String]) -> some View {
        Picker(title,selection:binding) {
            ForEach(options,id:\.self) { Text($0.isEmpty ? "Choose" : $0.replacingOccurrences(of:"_",with:" ").capitalized) }
        }
    }
}
