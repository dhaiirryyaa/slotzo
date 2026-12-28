package app.slotzo.nativeclient.auth

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import io.github.jan.supabase.auth.status.SessionStatus
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch

data class SessionUi(val loading: Boolean = true, val account: String? = null,
                     val busy: Boolean = false, val notice: String? = null)

@HiltViewModel
class AuthViewModel @Inject constructor(private val auth: AuthRepository) : ViewModel() {
    private val mutable = MutableStateFlow(SessionUi())
    val state = mutable.asStateFlow()

    init {
        viewModelScope.launch {
            auth.status.collect { status ->
                mutable.update { old ->
                    when (status) {
                        is SessionStatus.Initializing -> old
                        is SessionStatus.Authenticated -> old.copy(
                            loading = false, account = status.session.user?.id, notice = null)
                        is SessionStatus.RefreshFailure -> old.copy(
                            loading = false, notice = "Session refresh failed. Check your connection.")
                        is SessionStatus.NotAuthenticated -> SessionUi(loading = false)
                    }
                }
            }
        }
    }

    private fun runAuth(block: suspend () -> Unit) {
        if (mutable.value.busy) return
        mutable.update { it.copy(busy = true, notice = null) }
        viewModelScope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) {
                mutable.update { it.copy(notice = "Authentication failed. Check your details and connection.") }
            } finally { mutable.update { it.copy(busy = false) } }
        }
    }

    fun email(address: String, password: String, register: Boolean) = runAuth {
        if (register) {
            auth.register(address,password)
            mutable.update { it.copy(notice = if (it.account == null) "Check your email on this device." else null) }
        } else auth.signIn(address,password)
    }
    fun google() = runAuth { auth.google() }
    fun apple() = runAuth { auth.apple() }
    fun callback(uri: Uri) = runAuth { auth.callback(uri) }
    fun signOut() = runAuth { auth.signOut() }
}
