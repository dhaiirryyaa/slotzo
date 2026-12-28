package app.slotzo.nativeclient.feed

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import app.slotzo.nativeclient.BuildConfig
import coil3.compose.AsyncImage
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun FeedScreen(account: String, signOut: () -> Unit) {
    val model: FeedViewModel = viewModel(key = "feed:$account")
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle,account) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { model.bind(account) }
    }
    val ui by model.state.collectAsStateWithLifecycle()
    var query by rememberSaveable(account) { mutableStateOf("") }
    val venues = remember(ui.snapshot, ui.cheapestFirst, query) {
        val rows = ui.snapshot?.venues.orEmpty().filter { it.matches(query) }
        if (ui.cheapestFirst) rows.sortedBy { it.hourlyInr } else rows
    }

    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(vertical = 12.dp)) {
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("SlotZo.", style = MaterialTheme.typography.headlineLarge)
                TextButton(signOut) { Text("Sign out") }
            }
        }
        item {
            OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(),
                singleLine = true, label = { Text("Sport, venue or area") })
        }
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                FilterChip(ui.cheapestFirst, { model.sort(account,!ui.cheapestFirst) },
                    label = { Text("Lowest price first") })
                TextButton(model::refresh, enabled = !ui.busy) { Text("Refresh") }
            }
            ui.snapshot?.let {
                val time = Instant.ofEpochMilli(it.fetched).atZone(ZoneId.systemDefault())
                Text("Updated " + time.format(DateTimeFormatter.ofPattern("d MMM, HH:mm")),
                    style = MaterialTheme.typography.bodySmall)
            }
            ui.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            if (ui.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (!ui.busy && venues.isEmpty() && ui.snapshot != null) {
                Text(if (query.isBlank()) "No published venues available." else "No matching venues.")
            }
        }
        items(venues,key = { it.id }) { venue ->
            ElevatedCard(Modifier.fillMaxWidth()) {
                venue.coverPath?.let {
                    AsyncImage(
                        model = BuildConfig.SUPABASE_URL.trimEnd('/') + "/storage/v1/object/public/sz-covers/" + it,
                        contentDescription = null, contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().height(156.dp)
                    )
                }
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(venue.name, style = MaterialTheme.typography.titleLarge)
                    Text(venue.sport + " · " + venue.area)
                    Text("₹" + venue.hourlyInr + " / hour", style = MaterialTheme.typography.titleMedium)
                }
            }
        }
    }
}
