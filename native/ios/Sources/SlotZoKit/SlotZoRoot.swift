import SwiftUI
import SwiftData
import Supabase

@MainActor public struct SlotZoRoot: View {
    @ViewState private var session: SessionModel
    private let cache: FeedCache

    public init(url: String, publishableKey: String) throws {
        guard let endpoint = URL(string: url), endpoint.scheme == "https",
              endpoint.host != nil, endpoint.user == nil, endpoint.password == nil,
              publishableKey.hasPrefix("sb_publishable_") else { throw URLError(.badURL) }
        #if os(macOS) && SLOTZO_TEST_CACHE
        cache = FeedCache()
        #else
        let container = try ModelContainer(for: FeedPage.self)
        cache = FeedCache(modelContainer: container)
        #endif
        _session = State(initialValue: SessionModel(
            auth: AuthRepository(endpoint: endpoint, publishableKey: publishableKey)))
    }

    public var body: some View {
        NavigationStack {
            if session.restoring {
                ProgressView("Restoring session…")
            } else if let id = session.account {
                FeedScreen(repository: FeedRepository(
                    client: session.auth.client, cache: cache,
                    scope: session.auth.endpoint.absoluteString + "/" + id.uuidString
                ), endpoint: session.auth.endpoint)
                .id(id)
                .toolbar {
                    NavigationLink("Play ID") { PlayIDProfileView(client: session.auth.client, user: id).id(id) }
                    Button("Sign out") {
                        Task { await session.perform { try await session.auth.signOut() } }
                    }
                }
            } else {
                LoginScreen(session: session)
            }
        }
        .safeAreaInset(edge: .bottom) {
            if let message = session.message {
                Text(message).font(.callout).padding().background(.regularMaterial)
            }
        }
        .task { await session.observe() }
        .onOpenURL { url in
            Task { await session.perform { try await session.auth.confirm(url) } }
        }
    }
}

private struct LoginScreen: View {
    let session: SessionModel
    @ViewState private var email = ""
    @ViewState private var password = ""
    @ViewState private var register = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("SlotZo.").font(.largeTitle.bold())
                Text("Find your next court").font(.title2)
                TextField("Email", text: $email)
                    .textContentType(.emailAddress).autocorrectionDisabled()
                    #if os(iOS)
                    .keyboardType(.emailAddress).textInputAutocapitalization(.never)
                    #endif
                SecureField("Password", text: $password)
                    .textContentType(register ? .newPassword : .password)
                Button(register ? "Create account" : "Sign in") {
                    Task {
                        await session.perform {
                            if try await session.auth.email(email, password: password, register: register) {
                                session.message = "Open the confirmation email on this device."
                            }
                        }
                    }
                }
                .buttonStyle(.borderedProminent)
                .disabled(email.isEmpty || password.isEmpty)
                Button(register ? "Already registered? Sign in" : "Create an account") { register.toggle() }
                Divider()
                ForEach([Provider.apple, .google], id: \.rawValue) { provider in
                    Button("Continue with " + provider.rawValue.capitalized) {
                        Task { await session.perform { try await session.auth.oauth(provider) } }
                    }.buttonStyle(.bordered)
                }
                if session.busy { ProgressView() }
            }
            .disabled(session.busy).textFieldStyle(.roundedBorder)
            .frame(maxWidth: 460).padding(24)
        }
    }
}

// Select the SwiftUI property wrapper explicitly on SDKs that also expose a State macro.
typealias ViewState<Value> = SwiftUI.State<Value>
