package com.podcastclient.ui.screens.episodeDetail

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.Episode
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.HtmlDescription
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
import java.text.SimpleDateFormat
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EpisodeDetailScreen(
    episodeId: Int,
    onBackClick: () -> Unit,
    onPodcastClick: (Int) -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: EpisodeDetailViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    @Suppress("UNUSED_VARIABLE")
    val selectedEpisodeId = episodeId
    val uiState by viewModel.uiState.collectAsState()
    val currentEpisode by playbackController.currentEpisode.collectAsState()
    val isPlaying by playbackController.isPlaying.collectAsState()
    val episode = uiState.episode
    val showMiniPlayer = currentEpisode != null

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.episode_detail_title)) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.common_back))
                    }
                }
            )
        },
        bottomBar = {
            if (showMiniPlayer) {
                PlaybackMiniPlayerBar(
                    playbackController = playbackController,
                    onMiniPlayerClick = onMiniPlayerClick
                )
            }
        }
    ) { paddingValues ->
        when {
            uiState.isLoading -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(paddingValues),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator()
                }
            }

            episode != null -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(paddingValues)
                ) {
                    EpisodeHeader(
                        episode = episode,
                        isCurrentEpisode = currentEpisode?.id == episode.id,
                        isPlaying = currentEpisode?.id == episode.id && isPlaying,
                        isInListenLater = uiState.isInListenLater,
                        onPodcastClick = { onPodcastClick(episode.podcastId) },
                        onPlayClick = {
                            if (currentEpisode?.id == episode.id) {
                                playbackController.togglePlayPause()
                            } else {
                                playbackController.playEpisode(
                                    episode,
                                    ((episode.currentTime ?: 0.0) * 1000).toLong()
                                )
                            }
                        },
                        onToggleListenLater = { viewModel.toggleListenLater() },
                        onMarkCompleted = { viewModel.markAsCompleted() }
                    )

                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(
                            start = 16.dp,
                            end = 16.dp,
                            top = 14.dp,
                            bottom = 24.dp
                        )
                    ) {
                        item {
                            HtmlDescription(
                                html = episode.description,
                                modifier = Modifier.fillMaxWidth(),
                                onTimestampClick = { timestampMs ->
                                    if (currentEpisode?.id == episode.id) {
                                        playbackController.seekTo(timestampMs)
                                    } else {
                                        playbackController.playEpisode(episode, timestampMs)
                                    }
                                }
                            )
                        }
                    }
                }
            }

            else -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(paddingValues),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = uiState.error ?: stringResource(R.string.episode_not_found),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        }
    }
}

@Composable
private fun EpisodeHeader(
    episode: Episode,
    isCurrentEpisode: Boolean,
    isPlaying: Boolean,
    isInListenLater: Boolean,
    onPodcastClick: () -> Unit,
    onPlayClick: () -> Unit,
    onToggleListenLater: () -> Unit,
    onMarkCompleted: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .padding(start = 16.dp, end = 16.dp, top = 8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            AsyncImage(
                model = episode.displayImageUrl,
                contentDescription = episode.title,
                modifier = Modifier
                    .size(72.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant)
                    .clickable(onClick = onPodcastClick),
                contentScale = ContentScale.Crop
            )

            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 16.dp)
            ) {
                Text(
                    text = episode.podcastTitle ?: stringResource(R.string.common_unknown_podcast),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clickable(onClick = onPodcastClick)
                )
                Text(
                    text = episode.title,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 5,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = listOfNotNull(
                        episode.duration?.let(::formatDuration),
                        episode.pubDate?.let(::formatDate)
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }

        if ((episode.currentTime ?: 0.0) > 0.0 && !episode.completed) {
            Spacer(modifier = Modifier.height(8.dp))
            LinearProgressIndicator(
                progress = { episode.progressPercent },
                modifier = Modifier.fillMaxWidth()
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            EpisodeAction(
                icon = {
                    Icon(
                        imageVector = if (isInListenLater) Icons.Default.Schedule else Icons.Outlined.Schedule,
                        contentDescription = null
                    )
                },
                label = stringResource(if (isInListenLater) R.string.episode_in_list else R.string.episode_later),
                onClick = onToggleListenLater
            )
            EpisodeAction(
                icon = {
                    Icon(
                        imageVector = if (isCurrentEpisode && isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = null
                    )
                },
                label = stringResource(if ((episode.currentTime ?: 0.0) > 0.0) R.string.episode_resume else R.string.common_play),
                onClick = onPlayClick
            )
            EpisodeAction(
                icon = {
                    Icon(
                        imageVector = if (episode.completed) Icons.Default.CheckCircle else Icons.Default.Check,
                        contentDescription = null
                    )
                },
                label = stringResource(if (episode.completed) R.string.episode_completed else R.string.episode_done),
                onClick = onMarkCompleted,
                enabled = !episode.completed
            )
        }

        HorizontalDivider()
    }
}

@Composable
private fun EpisodeAction(
    icon: @Composable () -> Unit,
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true
) {
    Surface(
        modifier = Modifier
            .height(52.dp)
            .clickable(enabled = enabled, onClick = onClick),
        color = MaterialTheme.colorScheme.background
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            icon()
            Spacer(modifier = Modifier.size(8.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge,
                maxLines = 1
            )
        }
    }
}

private fun formatDate(dateString: String): String {
    return try {
        val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.getDefault())
        val formatter = SimpleDateFormat("MMM dd, yyyy", Locale.getDefault())
        val date = parser.parse(dateString)
        date?.let { formatter.format(it) } ?: dateString
    } catch (_: Exception) {
        dateString.take(10)
    }
}

private fun formatDuration(seconds: Int): String {
    val hours = seconds / 3600
    val minutes = (seconds % 3600) / 60
    return if (hours > 0) {
        "${hours}h ${minutes}m"
    } else {
        "${minutes}m"
    }
}
