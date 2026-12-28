package app.slotzo.nativeclient.auth

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import dagger.hilt.android.qualifiers.ApplicationContext
import io.github.jan.supabase.auth.CodeVerifierCache
import io.github.jan.supabase.auth.SessionManager
import io.github.jan.supabase.auth.user.UserSession
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** DataStore holds preferences only. Tokens and pending PKCE verifiers never leave private encrypted files. */
@Singleton
class SessionVault @Inject constructor(@ApplicationContext private val context: Context) :
    SessionManager, CodeVerifierCache {
    private val mutex = Mutex()
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val alias = "slotzo.auth.v1"
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build())
            generateKey()
        }
    }

    private suspend fun <T> access(name: String, work: (AtomicFile) -> T): T =
        withContext(Dispatchers.IO) {
            mutex.withLock { work(AtomicFile(File(context.noBackupFilesDir, name))) }
        }

    private suspend fun put(name: String, value: String) = access(name) { file ->
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        cipher.updateAAD(name.toByteArray())
        val bytes = cipher.iv + cipher.doFinal(value.toByteArray())
        val stream = file.startWrite()
        try {
            stream.write(bytes)
            file.finishWrite(stream)
        } catch (error: Exception) {
            file.failWrite(stream)
            throw error
        }
    }

    private suspend fun get(name: String): String? = access(name) { file ->
        if (!file.baseFile.exists()) return@access null
        try {
            val bytes = file.readFully()
            require(bytes.size >= 28)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12))
            cipher.updateAAD(name.toByteArray())
            cipher.doFinal(bytes, 12, bytes.size - 12).decodeToString()
        } catch (_: java.security.GeneralSecurityException) {
            file.delete()
            null
        } catch (_: IllegalArgumentException) {
            file.delete()
            null
        }
    }

    override suspend fun saveSession(session: UserSession) = put("session", json.encodeToString(session))
    override suspend fun loadSession(): UserSession? = get("session")?.let {
        try { json.decodeFromString<UserSession>(it) }
        catch (_: IllegalArgumentException) { deleteSession(); null }
    }
    override suspend fun deleteSession() = access("session") { it.delete() }
    override suspend fun saveCodeVerifier(codeVerifier: String) = put("pkce", codeVerifier)
    override suspend fun loadCodeVerifier() = get("pkce")
    override suspend fun deleteCodeVerifier() = access("pkce") { it.delete() }
}
