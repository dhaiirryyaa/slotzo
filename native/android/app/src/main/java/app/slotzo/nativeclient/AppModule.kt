package app.slotzo.nativeclient

import android.app.Application
import android.content.Context
import androidx.datastore.preferences.preferencesDataStore
import androidx.room.Room
import app.slotzo.nativeclient.auth.SessionVault
import app.slotzo.nativeclient.feed.FeedDatabase
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.HiltAndroidApp
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.FlowType
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.realtime.Realtime
import io.github.jan.supabase.storage.Storage
import javax.inject.Singleton

@HiltAndroidApp class SlotZoApp : Application()
private val Context.preferences by preferencesDataStore("slotzo_preferences")

@Module
@InstallIn(SingletonComponent::class)
object AppModule {
    @Provides @Singleton fun players(@ApplicationContext context: Context) =
        Room.databaseBuilder(context, PlayerDatabase::class.java, "play-id.db").build().players()
    @Provides @Singleton
    fun supabase(vault: SessionVault): SupabaseClient =
        createSupabaseClient(BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_PUBLISHABLE_KEY) {
            install(Auth) {
                scheme = "app.slotzo.nativeclient"
                host = "auth"
                flowType = FlowType.PKCE
                sessionManager = vault
                codeVerifierCache = vault
            }
            install(Postgrest)
            install(Storage)
            install(Realtime)
        }

    @Provides @Singleton
    fun database(@ApplicationContext context: Context) =
        Room.databaseBuilder(context, FeedDatabase::class.java, "venues.db").build()

    @Provides @Singleton
    fun preferences(@ApplicationContext context: Context) = context.preferences
}
