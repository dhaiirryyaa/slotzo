import SwiftUI
import SlotZoKit

@main struct SlotZoApp: App {
    private let root = try? SlotZoRoot(
        url: Bundle.main.object(forInfoDictionaryKey: "SupabaseURL") as? String ?? "",
        publishableKey: Bundle.main.object(forInfoDictionaryKey: "SupabaseKey") as? String ?? ""
    )

    var body: some Scene {
        WindowGroup {
            if let root { root }
            else { ContentUnavailableView("Setup required", systemImage: "gear", description: Text("Check Config.xcconfig and local storage.")) }
        }
    }
}
