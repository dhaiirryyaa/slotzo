package app.slotzo.nativeclient.feed

import androidx.room.*
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Venue(
    val id: String,
    val name: String,
    val sport: String,
    val area: String,
    @SerialName("hourly_inr") val hourlyInr: Int,
    @SerialName("cover_path") val coverPath: String? = null
) {
    fun matches(query: String): Boolean =
        listOf(name, sport, area).any { it.contains(query.trim(), ignoreCase = true) }
}

// A page is replaced atomically. Store its timestamp even when all listings disappear.
@Entity(tableName = "feed_pages")
data class FeedPage(@PrimaryKey val scope: String, val snapshot: String, val fetched: Long)

@Dao
interface PageDao {
    @Query("SELECT * FROM feed_pages WHERE scope = :scope")
    fun observe(scope: String): Flow<FeedPage?>
    @Upsert suspend fun replace(page: FeedPage)
}

@Database(entities = [FeedPage::class], version = 1, exportSchema = true)
abstract class FeedDatabase : RoomDatabase() {
    abstract fun pages(): PageDao
}
