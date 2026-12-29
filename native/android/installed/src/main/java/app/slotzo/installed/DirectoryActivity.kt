package app.slotzo.installed

import android.app.Application
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.datastore.preferences.preferencesDataStore
import androidx.room.Room
import app.slotzo.nativeclient.feed.FeedDatabase
import app.slotzo.nativeclient.feed.FeedScreen
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.AndroidEntryPoint
import dagger.hilt.android.HiltAndroidApp
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@HiltAndroidApp class InstalledApp : Application()
private val Context.preferences by preferencesDataStore("directory")

@Module
@InstallIn(SingletonComponent::class)
object InstalledModule {
    @Provides @Singleton
    fun database(@ApplicationContext context: Context) =
        Room.databaseBuilder(context, FeedDatabase::class.java, "public-directory.db").build()

    @Provides @Singleton
    fun preferences(@ApplicationContext context: Context) = context.preferences
}

@AndroidEntryPoint
class DirectoryActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(
                primary = Color(0xFF15251F), onPrimary = Color(0xFFBCF650)
            )) {
                Surface(Modifier.fillMaxSize(), color = Color(0xFFF5F7FA)) {
                    Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 18.dp)) {
                        FeedScreen(
                            account = "public", exit = ::finish, cover = { it.coverPath },
                            selectVenue = {
                                setResult(RESULT_OK,Intent().putExtra("venue",it.id))
                                finish()
                            }
                        )
                    }
                }
            }
        }
    }
}
