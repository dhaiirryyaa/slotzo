package app.slotzo.nativeclient.feed

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.*
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*

data class FeedUi(
    val snapshot: Snapshot? = null,
    val busy: Boolean = true,
    val error: String? = null,
    val cheapestFirst: Boolean = false
)

@HiltViewModel
class FeedViewModel @Inject constructor(
    private val repository: FeedRepository,
    private val preferences: DataStore<Preferences>
) : ViewModel() {
    private val mutable = MutableStateFlow(FeedUi())
    val state = mutable.asStateFlow()
    private val requests = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    private fun sortKey(id: String) = booleanPreferencesKey("price_first_$id")

    fun sort(id: String, enabled: Boolean) {
        viewModelScope.launch {
            try { preferences.edit { it[sortKey(id)] = enabled } }
            catch (_: java.io.IOException) { mutable.update { it.copy(error = "Couldn’t save sorting.") } }
        }
    }

    fun refresh() { requests.tryEmit(Unit) }

    // The screen binds this scope only while STARTED. Leaving cancels the socket and fetches.
    suspend fun bind(id: String) = coroutineScope {
        launch {
            preferences.data.catch { emit(emptyPreferences()) }.collect { prefs ->
                mutable.update { it.copy(cheapestFirst = prefs[sortKey(id)] ?: false) }
            }
        }
        launch {
            repository.observe(id).catch {
                mutable.update { it.copy(error = "Couldn’t read local storage.") }
            }.collect { value -> mutable.update { it.copy(snapshot = value) } }
        }
        launch {
            merge(requests,repository.invalidations()).onStart { emit(Unit) }.conflate().collect {
                mutable.update { it.copy(busy = true, error = null) }
                try { repository.refresh(id) }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) {
                    mutable.update { it.copy(error = "Refresh unavailable. Saved prices may have changed.") }
                } finally { mutable.update { it.copy(busy = false) } }
            }
        }
    }
}
