package app.slotzo.nativeclient

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.slotzo.nativeclient.auth.AuthViewModel
import app.slotzo.nativeclient.feed.FeedScreen
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    private val auth by viewModels<AuthViewModel>()
    private val player by viewModels<PlayerViewModel>()
    private val configured get() = BuildConfig.SUPABASE_URL.startsWith("https://") &&
        BuildConfig.SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) callback(intent)
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(
                primary = Color(0xFF172321), onPrimary = Color(0xFFC0FA4E),
                background = Color(0xFFF5F7FA)
            )) {
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 18.dp)) {
                        if (!configured) {
                            Text("Configure the Supabase URL and publishable key in local.properties.")
                            return@Column
                        }
                        val session by auth.state.collectAsStateWithLifecycle()
                        session.notice?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                        val id = session.account
                        when {
                            session.loading -> LinearProgressIndicator(Modifier.fillMaxWidth())
                            id != null -> key(id) {
                                var play by remember { mutableStateOf(false) }
                                TextButton({ play = !play }) { Text(if (play) "Back to venues" else "My Play ID") }
                                if (play) PlayIDProfileScreen(id,player) else FeedScreen(id,auth::signOut,cover = { venue ->
                                venue.coverPath?.let {
                                    BuildConfig.SUPABASE_URL.trimEnd('/') + "/storage/v1/object/public/sz-covers/" + it
                                }
                            }) }
                            else -> Login(auth,session.busy)
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        callback(intent)
    }

    private fun callback(intent: Intent) {
        if (configured && intent.action == Intent.ACTION_VIEW) {
            intent.data?.let { auth.callback(it) }
            intent.data = null
        }
    }
}

@Composable
private fun Login(auth: AuthViewModel, busy: Boolean) {
    var email by remember { mutableStateOf("") }
    var secret by remember { mutableStateOf("") }
    var register by remember { mutableStateOf(false) }
    Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical = 32.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("SlotZo.", style = MaterialTheme.typography.displayMedium)
        Text("Find your next court", style = MaterialTheme.typography.headlineSmall)
        OutlinedTextField(email, { email = it }, Modifier.fillMaxWidth(), singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), label = { Text("Email") })
        OutlinedTextField(secret, { secret = it }, Modifier.fillMaxWidth(), singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            visualTransformation = PasswordVisualTransformation(), label = { Text("Password") })
        Button({ auth.email(email,secret,register) }, Modifier.fillMaxWidth(),
            enabled = !busy && email.isNotBlank() && secret.isNotEmpty()) {
            Text(if (register) "Create account" else "Sign in")
        }
        TextButton({ register = !register }, enabled = !busy) {
            Text(if (register) "Already registered? Sign in" else "Create an account")
        }
        HorizontalDivider()
        OutlinedButton(auth::google, Modifier.fillMaxWidth(), enabled = !busy) { Text("Continue with Google") }
        OutlinedButton(auth::apple, Modifier.fillMaxWidth(), enabled = !busy) { Text("Continue with Apple") }
        if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    }
}
