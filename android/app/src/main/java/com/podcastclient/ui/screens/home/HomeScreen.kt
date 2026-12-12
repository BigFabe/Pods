package com.podcastclient.ui.screens.home

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.Episode
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.*
import kotlin.math.ceil

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    onPodcastClick: (Int) -> Unit,
    onAddPodcastClick: () -> Unit,
    onPodcastsClick: () -> Unit,
    onRecentsClick: () -> Unit,
    onContinueListeningClick: () -> Unit,
    onListenLaterClick: () -> Unit,
    onCompletedClick: () -> Unit,
    onSettingsClick: () -> Unit,
    onEpisodeClick: (Int) -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: HomeViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val episodes by viewModel.episodes.collectAsStateWithLifecycle()
    val current by playbackController.currentEpisode.collectAsStateWithLifecycle()
    val playing by playbackController.isPlaying.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()
    val recent = remember(episodes) {
        val featured = (episodes.continueListening.take(2) + episodes.listenLater).map { it.id }
        episodes.recentEpisodes.filterNot { it.id in featured }.take(10)
    }
    val messages = remember { SnackbarHostState() }
    val failure = stringResource(R.string.home_update_failed)
    LaunchedEffect(state.error) {
        if (state.error != null) {
            messages.showSnackbar(failure)
            viewModel.dismissError()
        }
    }

    fun play(episode: Episode) {
        if (current?.id == episode.id) playbackController.togglePlayPause()
        else playbackController.playEpisode(episode)
    }

    val episodeRow: @Composable (Episode) -> Unit = { episode ->
        EpisodeListItem(
            episode = episode,
            isPlaying = current?.id == episode.id && playing,
            onPlayClick = { play(episode) },
            onItemClick = { onEpisodeClick(episode.id) },
            onAddToListenLater = { viewModel.addToListenLater(episode.id) },
            onRemoveFromListenLater = { viewModel.removeFromListenLater(episode.id) },
            onMarkAsDone = {
                viewModel.markAsDone(episode.id, episode.duration?.toDouble() ?: episode.currentTime ?: 0.0)
            },
            onResetProgress = { viewModel.resetProgress(episode.id) }
        )
    }

    AppNavigationDrawer(
        listState = listState,
        selectedDestination = MainDrawerDestination.Home,
        podcasts = state.podcasts,
        onHomeClick = {},
        onPodcastsClick = onPodcastsClick,
        onRecentsClick = onRecentsClick,
        onContinueListeningClick = onContinueListeningClick,
        onListenLaterClick = onListenLaterClick,
        onCompletedClick = onCompletedClick,
        onPodcastClick = onPodcastClick,
        onAddPodcastClick = onAddPodcastClick,
        onSettingsClick = onSettingsClick
    ) { openDrawer ->
        Scaffold(
            snackbarHost = { SnackbarHost(messages) },
            topBar = {
                TopAppBar(
                    expandedHeight = 52.dp,
                    title = { Text(stringResource(R.string.app_name), style = MaterialTheme.typography.headlineSmall) },
                    navigationIcon = {
                        IconButton(onClick = openDrawer) {
                            Icon(Icons.Default.Menu, stringResource(R.string.nav_menu))
                        }
                    },
                    actions = {
                        IconButton(onClick = onSettingsClick) {
                            Icon(Icons.Default.Settings, stringResource(R.string.settings_title))
                        }
                        FilledIconButton(onClick = onAddPodcastClick, modifier = Modifier.padding(end = 8.dp)) {
                            Icon(Icons.Default.Add, stringResource(R.string.home_add_podcast))
                        }
                    }
                )
            },
            bottomBar = { PlaybackMiniPlayerBar(playbackController, onMiniPlayerClick) }
        ) { padding ->
            PullToRefreshBox(
                isRefreshing = state.isLoading,
                onRefresh = viewModel::refresh,
                modifier = Modifier.fillMaxSize().padding(padding)
            ) {
                LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(bottom = 12.dp)) {
                    if (episodes.continueListening.isNotEmpty()) {
                        item("resume") {
                            SectionHeader(R.string.home_continue_listening, onContinueListeningClick)
                            BoxWithConstraints(Modifier.fillMaxWidth()) {
                                val available = maxWidth - 24.dp
                                val minWidth = 144.dp * LocalDensity.current.fontScale.coerceAtLeast(1f)
                                val columns = ((available + 8.dp) / (minWidth + 8.dp)).toInt().coerceAtLeast(1)
                                val single = episodes.continueListening.size == 1
                                val width = if (single) available.coerceAtMost(360.dp)
                                    else (available + 8.dp) / columns - 8.dp
                                LazyRow(
                                    contentPadding = PaddingValues(horizontal = 12.dp),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    items(episodes.continueListening, key = { it.id }) { episode ->
                                        ResumeCard(
                                            episode, current?.id == episode.id && playing,
                                            onPlay = { play(episode) },
                                            onDetails = { onEpisodeClick(episode.id) },
                                            single = single,
                                            modifier = Modifier.width(width)
                                        )
                                    }
                                }
                            }
                        }
                    }
                    if (episodes.listenLater.isNotEmpty()) {
                        item("later") { SectionHeader(R.string.home_listen_later, onListenLaterClick) }
                        items(episodes.listenLater, key = { "later-${it.id}" }) { episode ->
                            episodeRow(episode)
                        }
                    }
                    if (recent.isNotEmpty()) {
                        item("recent") { SectionHeader(R.string.home_recent_episodes, onRecentsClick) }
                        items(recent, key = { it.id }) { episode -> episodeRow(episode) }
                    } else if (episodes.isRecentEpisodesLoading && !state.isLoading) {
                        item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
                    }
                    if (state.podcasts.isNotEmpty()) {
                        item("shows") {
                            SectionHeader(R.string.home_your_podcasts, onPodcastsClick)
                            LazyRow(contentPadding = PaddingValues(horizontal = 12.dp)) {
                                items(state.podcasts, key = { it.id }) { podcast ->
                                    PodcastGridItem(podcast, { onPodcastClick(podcast.id) }, Modifier.width(92.dp))
                                }
                            }
                        }
                    } else if (!state.isLoading) {
                        item("empty") {
                            Column(
                                Modifier.fillMaxWidth().padding(32.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Icon(Icons.Default.Podcasts, null, Modifier.size(72.dp), MaterialTheme.colorScheme.primary)
                                Text(stringResource(R.string.home_no_podcasts), style = MaterialTheme.typography.titleLarge)
                                Button(onClick = onAddPodcastClick, modifier = Modifier.padding(top = 16.dp)) {
                                    Text(stringResource(R.string.home_add_podcast))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionHeader(title: Int, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(start = 12.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(stringResource(title), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        TextButton(onClick = onClick) { Text(stringResource(R.string.home_see_all)) }
    }
}

@Composable
private fun ResumeCard(
    episode: Episode,
    playing: Boolean,
    onPlay: () -> Unit,
    onDetails: () -> Unit,
    single: Boolean,
    modifier: Modifier
) {
    Surface(
        modifier = modifier,
        onClick = onDetails,
        color = MaterialTheme.colorScheme.primaryContainer,
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(Modifier.padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AsyncImage(
                    model = episode.displayImageUrl,
                    contentDescription = null,
                    modifier = Modifier.size(32.dp).clip(RoundedCornerShape(8.dp)),
                    contentScale = ContentScale.Crop
                )
                Text(
                    episode.podcastTitle.orEmpty(),
                    modifier = Modifier.weight(1f).padding(start = 6.dp),
                    style = MaterialTheme.typography.labelMedium,
                    maxLines = 1, overflow = TextOverflow.Ellipsis
                )
                FilledIconButton(onClick = onPlay) {
                    Icon(
                        if (playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                        stringResource(if (playing) R.string.common_pause else R.string.common_play)
                    )
                }
            }
            Text(
                episode.title, style = MaterialTheme.typography.titleSmall,
                minLines = if (single) 1 else 2, maxLines = 2, overflow = TextOverflow.Ellipsis
            )
            val duration = episode.duration ?: 0
            if (duration > 0) {
                Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    val minutes = ceil((duration - (episode.currentTime ?: 0.0)) / 60).toInt().coerceAtLeast(0)
                    LinearProgressIndicator(
                        progress = { episode.progressPercent },
                        modifier = Modifier.weight(1f).height(4.dp),
                        trackColor = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.15f)
                    )
                    Text(
                        stringResource(R.string.minutes_left, minutes),
                        Modifier.padding(start = 6.dp), style = MaterialTheme.typography.labelSmall
                    )
                }
            }
        }
    }
}
