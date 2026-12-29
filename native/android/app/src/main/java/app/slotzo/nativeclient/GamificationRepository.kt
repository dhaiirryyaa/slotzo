package app.slotzo.nativeclient

import android.content.Context
import androidx.room.*
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.workDataOf
import androidx.work.NetworkType
import androidx.work.Constraints
import androidx.work.WorkManager
import dagger.hilt.*
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.realtime.*
import io.github.jan.supabase.storage.storage
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import kotlin.time.Duration.Companion.hours

@Serializable data class PlayerRow(val section:String,val title:String,val detail:String,
    val booking_id:String?=null,val ratee_id:String?=null)
@Serializable data class PlayerDTO(val user_id:String,val display_name:String,val slotzo_player_id:String,
    val avatar_storage_path:String?=null,val total_verified_games:Int,val total_playmates:Int,
    val playpoints_balance:Int,val play_xp_total:Int,val current_level:Int,val level_name:String,
    val next_level:Int?=null,val rows:List<PlayerRow>)

@Entity data class CachedPlayerProfile(@androidx.room.PrimaryKey val scope:String,val snapshot:String)
@Entity data class PendingPeerRating(@androidx.room.PrimaryKey val key:String,val scope:String,val payload:String)
@Dao interface PlayerDao {
    @Query("SELECT * FROM CachedPlayerProfile WHERE scope=:scope")
    fun observe(scope:String):Flow<CachedPlayerProfile?>
    @Upsert suspend fun save(profile:CachedPlayerProfile)
    @Insert(onConflict=OnConflictStrategy.IGNORE) suspend fun enqueue(row:PendingPeerRating)
    @Query("SELECT * FROM PendingPeerRating WHERE scope=:scope")
    suspend fun pending(scope:String):List<PendingPeerRating>
    @Delete suspend fun remove(row:PendingPeerRating)
}
@Database(entities=[CachedPlayerProfile::class,PendingPeerRating::class],version=1)
abstract class PlayerDatabase:RoomDatabase() { abstract fun players():PlayerDao }

@EntryPoint @InstallIn(SingletonComponent::class)
interface PlayerEntry { fun repository():GamificationRepository }

class RatingWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params) {
    override suspend fun doWork():Result {
        val repo=EntryPointAccessors.fromApplication(applicationContext,PlayerEntry::class.java).repository()
        return try {
            repo.sync(inputData.getString("user") ?: return Result.failure())
            Result.success()
        } catch(e:CancellationException){ throw e }
        catch(e:Exception){ if(runAttemptCount<6) Result.retry() else Result.failure() }
    }
}

@Singleton class GamificationRepository @Inject constructor(
    private val client:SupabaseClient, private val dao:PlayerDao,
    @ApplicationContext private val context:Context
) {
    private val lock=Mutex()
    private val json=Json { ignoreUnknownKeys=true }
    private fun scope(id:String)=BuildConfig.SUPABASE_URL+"/"+id
    fun observe(id:String)=dao.observe(scope(id)).map { it?.let { json.decodeFromString<PlayerDTO>(it.snapshot) } }
        .flowOn(Dispatchers.Default)
    suspend fun avatar(path:String)=client.storage.from("avatars").createSignedUrl(path,1.hours)

    suspend fun queue(id:String,row:PlayerRow,skill:Int,team:String,fair:String,time:String) {
        val payload=buildJsonObject {
            put("p_sender",id)
            put("p_booking",row.booking_id); put("p_ratee",row.ratee_id); put("p_skill",skill)
            put("p_teamwork",team); put("p_fair_play",fair); put("p_punctuality",time)
        }
        dao.enqueue(PendingPeerRating(scope(id)+row.booking_id+row.ratee_id,scope(id),payload.toString()))
        val job=OneTimeWorkRequestBuilder<RatingWorker>().setInputData(workDataOf("user" to id))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        WorkManager.getInstance(context).enqueue(job)
    }
    suspend fun sync(id:String)=lock.withLock {
        client.auth.awaitInitialization()
        check(client.auth.currentUserOrNull()?.id==id)
        var notice=""
        for(row in dao.pending(scope(id))) {
            check(client.auth.currentUserOrNull()?.id==id)
            val response=client.postgrest.rpc("submit_peer_rating",json.parseToJsonElement(row.payload).jsonObject)
            notice="Rating "+response.data.trim('"')
            dao.remove(row)
        }
        val data=client.postgrest.rpc("play_id",buildJsonObject { put("p_user",id) }).data
        check(json.decodeFromString<PlayerDTO>(data).user_id==id)
        dao.save(CachedPlayerProfile(scope(id),data))
        notice
    }
    fun changes(id:String):Flow<Unit> = channelFlow {
        val channel=client.channel("play-"+java.util.UUID.randomUUID())
        try {
            for(name in listOf("player_profiles","user_badges","squad_members")) {
                val stream=channel.postgresChangeFlow<PostgresAction>("public") { table=name }
                launch(start=CoroutineStart.UNDISPATCHED) {
                    stream.collect { if(client.auth.currentUserOrNull()?.id==id) send(Unit) }
                }
            }
            channel.subscribe(blockUntilSubscribed=true)
            send(Unit)
            awaitCancellation()
        } finally { withContext(NonCancellable){ withTimeoutOrNull(3000){ client.realtime.removeChannel(channel) } } }
    }.conflate()
}
