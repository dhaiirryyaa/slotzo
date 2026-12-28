import Foundation
import Observation
import Supabase

@MainActor
final class AuthRepository {
    let client: SupabaseClient
    let endpoint: URL
    private let callback = URL(string: "app.slotzo.ios://auth")!

    init(endpoint: URL, publishableKey: String) {
        self.endpoint = endpoint
        self.client = SupabaseClient(
            supabaseURL: endpoint, supabaseKey: publishableKey,
            options: .init(auth: .init(
                storage: KeychainLocalStorage(service: "app.slotzo.ios." + (endpoint.host ?? "")),
                redirectToURL: callback, flowType: .pkce, emitLocalSessionAsInitialSession: true
            ))
        )
    }

    func email(_ email: String, password: String, register: Bool) async throws -> Bool {
        let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
        if register {
            let response = try await client.auth.signUp(
                email: address, password: password, redirectTo: callback)
            return response.session == nil
        }
        try await client.auth.signIn(email: address, password: password)
        return false
    }

    func oauth(_ provider: Provider) async throws {
        try await client.auth.signInWithOAuth(provider: provider, redirectTo: callback)
    }

    func confirm(_ url: URL) async throws {
        guard url.scheme == callback.scheme, url.host == callback.host,
              url.path.isEmpty,
              let code = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "code" })?.value, !code.isEmpty
        else { throw URLError(.badURL) }
        _ = try await client.auth.exchangeCodeForSession(authCode: code)
    }

    func signOut() async throws { try await client.auth.signOut(scope: .local) }
}

@MainActor @Observable
final class SessionModel {
    let auth: AuthRepository
    var restoring = true
    var account: UUID?
    var busy = false
    var message: String?

    init(auth: AuthRepository) { self.auth = auth }

    func observe() async {
        for await (_,session) in auth.client.auth.authStateChanges {
            account = session?.user.id
            restoring = false
            if account != nil { message = nil }
        }
    }

    func perform(_ action: () async throws -> Void) async {
        guard !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do { try await action() }
        catch is CancellationError { }
        catch { message = "Couldn’t complete sign-in or sign-out. Check your details and connection." }
    }
}
