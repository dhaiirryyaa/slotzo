import SwiftUI
import Kingfisher

struct FeedScreen: View {
    @Environment(\.scenePhase) private var phase
    @ViewState private var model: FeedViewModel
    let endpoint: URL

    init(repository: FeedRepository, endpoint: URL) {
        self.endpoint = endpoint
        _model = State(initialValue: FeedViewModel(repository: repository))
    }

    var body: some View {
        @Bindable var model = model
        List {
            if let warning = model.warning {
                Text(warning).foregroundStyle(.secondary)
            }
            if let time = model.lastSync {
                Text("Updated \(time, style: .relative) ago").font(.caption)
            }
            if model.lastSync == nil && model.warning == nil {
                ProgressView("Finding venues…")
            } else if model.results.isEmpty {
                Text(model.search.isEmpty ? "No published venues available." : "No matching venues.")
            }
            ForEach(model.results) { venue in
                VStack(alignment: .leading, spacing: 8) {
                    if let path = venue.cover_path {
                        KFImage(endpoint.appending(path: "storage/v1/object/public/sz-covers/" + path))
                            .placeholder { Color.secondary.opacity(0.12) }
                            .resizable().scaledToFill()
                            .frame(maxWidth: .infinity).frame(height: 154)
                            .clipShape(RoundedRectangle(cornerRadius: 18))
                            .accessibilityHidden(true)
                    }
                    Text(venue.name).font(.title3.bold())
                    Text(venue.sport + " · " + venue.area).foregroundStyle(.secondary)
                    Text("₹\(venue.hourly_inr) / hour").font(.headline)
                }.padding(.vertical, 8)
            }
        }
        .navigationTitle("SlotZo")
        .searchable(text: $model.search, prompt: "Sport, venue or area")
        .refreshable { await model.refresh() }
        .toolbar {
            Button("Refresh", systemImage: "arrow.clockwise") {
                Task { await model.refresh() }
            }.disabled(model.refreshing)
        }
        .task(id: phase) {
            if phase == .active { await model.start() }
        }
    }
}
