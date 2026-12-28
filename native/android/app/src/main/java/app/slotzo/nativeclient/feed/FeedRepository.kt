package app.slotzo.nativeclient.feed

import app.slotzo.nativeclient.BuildConfig
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.realtime.*
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.encodeToString

data class Snapshot(val venues: List<Venue>, val fetched: Long)

@Singleton
class FeedRepository @Inject constructor(
    private val client: SupabaseClient, database: FeedDatabase
) {
    private val pages = database.pages()
    private val mutex = Mutex()
    private fun scope(id: String) = BuildConfig.SUPABASE_URL + "/" + id

    fun observe(id: String): Flow<Snapshot?> = pages.observe(scope(id)).map { row ->
        row?.let { Snapshot(Json.decodeFromString(it.snapshot),it.fetched) }
    }.flowOn(Dispatchers.Default)

    suspend fun refresh(id: String) = mutex.withLock {
        withContext(Dispatchers.IO) {
            val rows = client.from("sz_venues")
                .select(Columns.list("id,name,sport,area,hourly_inr,cover_path")) {
                    filter { eq("published",true) }
                    order("updated_at",Order.DESCENDING)
                    order("id",Order.ASCENDING)
                    limit(100)
                }.decodeList<Venue>()
            ensureActive()
            pages.replace(FeedPage(scope(id),Json.encodeToString(rows),System.currentTimeMillis()))
        }
    }

    // Listen only for a revision bump. Subscribe before the catch-up read.
    fun invalidations(): Flow<Unit> = channelFlow {
        val channel = client.channel("venues-" + UUID.randomUUID())
        try {
            val changes = channel.postgresChangeFlow<PostgresAction.Update>("public") {
                table = "sz_feed_revision"
            }
            launch(start = CoroutineStart.UNDISPATCHED) { changes.collect { send(Unit) } }
            channel.subscribe(blockUntilSubscribed = true)
            send(Unit)
            awaitCancellation()
        } finally {
            withContext(NonCancellable) {
                withTimeoutOrNull(3000) { client.realtime.removeChannel(channel) }
            }
        }
    }.retryWhen { _, _ -> delay(10_000); true }.conflate()
}
