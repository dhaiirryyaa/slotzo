package app.slotzo.nativeclient

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*

data class PlayState(val id:String="",val profile:PlayerDTO?=null,val notice:String="",val avatar:String?=null)
@HiltViewModel class PlayerViewModel @Inject constructor(private val repo:GamificationRepository):ViewModel() {
    private val mutable=MutableStateFlow(PlayState())
    val state=mutable.asStateFlow()
    private fun notice(id:String,text:String) {
        mutable.update { if(it.id==id) it.copy(notice=text) else it }
    }
    suspend fun open(id:String):Unit=coroutineScope {
        mutable.value=PlayState(id)
        launch {
            repo.observe(id).collect { p ->
                val old=mutable.value.profile
                fun badges(x:PlayerDTO)=x.rows.count { it.section=="Badges" && it.detail.startsWith("Earned") }
                if(old!=null && p!=null && badges(p)>badges(old)) notice(id,"New badge unlocked!")
                mutable.update { it.copy(profile=p) }
                val url=p?.avatar_storage_path?.let { runCatching { repo.avatar(it) }.getOrNull() }
                ensureActive()
                mutable.update { it.copy(avatar=url) }
            }
        }
        launch { while(isActive){ refresh(id); delay(60000) } }
        repo.changes(id).retryWhen { _,_->delay(10000);true }.collect { refresh(id) }
    }
    fun refresh(id:String)=viewModelScope.launch {
        try {
            val result=repo.sync(id)
            if(result.isNotEmpty() || mutable.value.notice.startsWith("Sync")) notice(id,result)
        } catch(e:CancellationException){ throw e }
        catch(e:Exception){ notice(id,"Sync unavailable. Saved ratings will retry.") }
    }
    fun rate(id:String,row:PlayerRow,n:Int,t:String,f:String,p:String)=viewModelScope.launch {
        try { repo.queue(id,row,n,t,f,p); notice(id,"Rating queued"); refresh(id) }
        catch(e:CancellationException){ throw e }
        catch(e:Exception){ notice(id,"Unable to schedule rating") }
    }
}

@Composable fun PlayIDProfileScreen(id:String,vm:PlayerViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    LaunchedEffect(id){ vm.open(id) }
    if(state.id!=id) return
    var tab by remember { mutableStateOf("Overview") }
    var selected by remember { mutableStateOf<PlayerRow?>(null) }
    LazyColumn(verticalArrangement=Arrangement.spacedBy(12.dp)) {
        item {
            if(state.notice.isNotBlank()) Text(state.notice)
            TextButton({vm.refresh(id)}) { Text("Refresh Play ID") }
        }
        state.profile?.let { p ->
            item {
                state.avatar?.let { AsyncImage(it,"Avatar",Modifier.size(60.dp)) }
                Text(p.display_name,style=MaterialTheme.typography.headlineLarge)
                Text(p.slotzo_player_id,style=MaterialTheme.typography.labelSmall)
            }
            item {
                Row(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                    listOf("Games" to p.total_verified_games,"Playmates" to p.total_playmates,"PlayPoints" to p.playpoints_balance).forEach { (name,n) ->
                        Card(Modifier.weight(1f)) { Column(Modifier.padding(10.dp)) {
                            Text(n.toString(),style=MaterialTheme.typography.titleLarge)
                            Text(name,style=MaterialTheme.typography.labelMedium)
                        } }
                    }
                }
            }
            item {
                Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.primary,contentColor=MaterialTheme.colorScheme.onPrimary)) {
                    Column(Modifier.fillMaxWidth().padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                        Text("Level "+p.current_level+" · "+p.level_name,style=MaterialTheme.typography.titleLarge)
                        LinearProgressIndicator(progress={p.next_level?.let { p.play_xp_total.toFloat()/it } ?: 1f},
                            modifier=Modifier.fillMaxWidth(),color=MaterialTheme.colorScheme.onPrimary)
                        Text(p.play_xp_total.toString()+" Play XP")
                    }
                }
            }
            item { LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                items(listOf("Overview","Sports","Badges","PlayRank","Squads","Activity")) { name ->
                    FilterChip(tab==name,{tab=name},{Text(name)})
                }
            } }
            val rows=p.rows.filter { it.section==tab }
            if(rows.isEmpty()) item { Text("No entries yet") }
            items(rows) { row ->
                when(tab) {
                    "Squads" -> SquadDetailScreen(row)
                    "PlayRank" -> PlayRankLeaderboardScreen(row)
                    else -> if(row.booking_id!=null) OutlinedButton({selected=row}) { Text(row.title+" · "+row.detail) }
                        else ListItem({Text(row.title)},supportingContent={Text(row.detail)})
                }
            }
        }
    }
    selected?.let { row -> PostGameRatingBottomSheet(row,{selected=null}) { n,t,f,p ->
        vm.rate(id,row,n,t,f,p); selected=null
    } }
}

@Composable fun PlayRankLeaderboardScreen(row:PlayerRow) {
    ListItem({Text(row.title)},trailingContent={Text(row.detail)})
}
@Composable fun SquadDetailScreen(row:PlayerRow) {
    var open by remember(row){ mutableStateOf(false) }
    ElevatedCard(onClick={open=!open},modifier=Modifier.fillMaxWidth()) {
        Text(row.title,Modifier.padding(14.dp))
        if(open) Text(row.detail,Modifier.padding(14.dp))
    }
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable fun PostGameRatingBottomSheet(row:PlayerRow,close:()->Unit,send:(Int,String,String,String)->Unit) {
    var skill by remember { mutableStateOf("") }
    var team by remember { mutableStateOf("") }
    var fair by remember { mutableStateOf("") }
    var time by remember { mutableStateOf("not_enough_info") }
    val grades=listOf("needs_improvement","good","excellent")
    val skills=listOf("beginner","intermediate","advanced","expert")
    ModalBottomSheet(onDismissRequest=close) {
        LazyColumn(Modifier.padding(18.dp)) {
            item { Text(row.title,style=MaterialTheme.typography.headlineSmall) }
            item { Choice("Skill",skills,skill){skill=it} }
            item { Choice("Teamwork",grades,team){team=it} }
            item { Choice("Fair play",grades,fair){fair=it} }
            item { Choice("Punctuality",listOf("on_time","late","not_enough_info"),time){time=it} }
            item { Button({send(skills.indexOf(skill)+1,team,fair,time)},enabled=skill!="" && team!="" && fair!="") { Text("Submit final rating") } }
        }
    }
}
@Composable private fun Choice(title:String,options:List<String>,selected:String,choose:(String)->Unit) {
    Text(title)
    LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
        items(options){ value -> FilterChip(selected==value,{choose(value)},{Text(value.replace('_',' '))}) }
    }
}
