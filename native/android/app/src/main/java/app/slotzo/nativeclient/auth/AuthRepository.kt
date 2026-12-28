package app.slotzo.nativeclient.auth

import android.net.Uri
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.Apple
import io.github.jan.supabase.auth.providers.Google
import io.github.jan.supabase.auth.providers.builtin.Email
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AuthRepository @Inject constructor(private val client: SupabaseClient) {
    val status = client.auth.sessionStatus
    suspend fun signIn(address: String, secret: String) {
        client.auth.signInWith(Email) { email = address.trim(); password = secret }
    }
    suspend fun register(address: String, secret: String) {
        client.auth.signUpWith(Email) { email = address.trim(); password = secret }
    }
    suspend fun google() { client.auth.signInWith(Google) }
    suspend fun apple() { client.auth.signInWith(Apple) }
    suspend fun signOut() = client.auth.signOut()
    suspend fun callback(uri: Uri) {
        require(uri.scheme == "app.slotzo.nativeclient" && uri.authority == "auth" && uri.path.isNullOrEmpty())
        val code = requireNotNull(uri.getQueryParameter("code"))
        require(code.isNotBlank())
        client.auth.awaitInitialization()
        client.auth.exchangeCodeForSession(code)
    }
}
