package app.slotzo.nativeclient.feed

import java.net.HttpURLConnection
import java.net.URL
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

data class Snapshot(val venues: List<Venue>, val fetched: Long)

@Serializable
private data class Listing(val id: String, val name: String, val area: String, val sport: String,
    val price: Int, val photos: List<String> = emptyList())

private val wire = Json { ignoreUnknownKeys = true }
private val uuid = Regex("[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}")
internal fun directoryPage(body: String): List<Venue> =
    wire.decodeFromString<List<Listing>>(body).map { v ->
        require(uuid.matches(v.id) && v.price > 0)
        val photo = v.photos.firstOrNull()?.takeIf(uuid::matches)?.let {
            "https://slotzo.in/api/venues?view=photo&venue=" + v.id + "&photo=" + it
        }
        Venue(v.id,v.name,v.sport,v.area,v.price,photo)
    }

// This build consumes the public directory only. The existing authenticated
// booking flow always resolves a fresh venue and calendar by ID.
@Singleton
class FeedRepository @Inject constructor(database: FeedDatabase) {
    private val pages = database.pages()
    fun observe(id: String): Flow<Snapshot?> = pages.observe(id).map { row ->
        row?.let { Snapshot(Json.decodeFromString(it.snapshot),it.fetched) }
    }.flowOn(Dispatchers.Default)

    suspend fun refresh(id: String) = withContext(Dispatchers.IO) {
        val connection = URL("https://slotzo.in/api/venues?view=directory").openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 7000
            connection.readTimeout = 10000
            connection.useCaches = false
            check(connection.responseCode == 200)
            val rows = directoryPage(connection.inputStream.bufferedReader().use { it.readText() })
            ensureActive()
            pages.replace(FeedPage(id,Json.encodeToString(rows),System.currentTimeMillis()))
        } finally { connection.disconnect() }
    }

    fun invalidations(): Flow<Unit> = flow {
        while (currentCoroutineContext().isActive) { delay(60_000); emit(Unit) }
    }
}
