package com.podcastclient.ui.screens.podcast

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.Episode
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.EpisodeListItem
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
import com.podcastclient.ui.components.SearchTopAppBar
import com.podcastclient.ui.components.searchScore

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PodcastDetailScreen(
    podcastId: Int,
    onBackClick: () -> Unit,
    onEpisodeClick: (Int) -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: PodcastDetailViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    val uiState by viewModel.uiState.collectAsState()
    val currentEpisode by playbackController.currentEpisode.collectAsState()
    val isPlaying by playbackController.isPlaying.collectAsState()
    val hasActiveEpisode = currentEpisode != null
    var searchActive by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    val filteredEpisodes = remember(uiState.episodes, searchQuery) {
        if (searchQuery.isBlank()) {
            uiState.episodes
        } else {
            uiState.episodes
                .mapNotNull { episode -> episode.searchScore(searchQuery)?.let { it to episode } }
                .sortedBy { it.first }
                .map { it.second }
        }
    }
    val listState = rememberLazyListState()
    val scrollBehavior = TopAppBarDefaults.enterAlwaysScrollBehavior()

    LaunchedEffect(searchActive, searchQuery) {
        if (searchActive) {
            listState.scrollToItem(0)
        }
    }

    var showMenu by remember { mutableStateOf(false) }
    var showDeleteDialog by remember { mutableStateOf(false) }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text(stringResource(R.string.podcast_unsubscribe_title)) },
            text = { Text(stringResource(R.string.podcast_unsubscribe_message)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showDeleteDialog = false
                        viewModel.unsubscribe { onBackClick() }
                    }
                ) {
                    Text(stringResource(R.string.podcast_unsubscribe_confirm))
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) {
                    Text(stringResource(R.string.common_cancel))
                }
            }
        )
    }

    Scaffold(
        topBar = {
            SearchTopAppBar(
                title = uiState.podcast?.title ?: stringResource(R.string.common_podcast),
                searchActive = searchActive,
                query = searchQuery,
                onQueryChange = { searchQuery = it },
                onSearchClick = { searchActive = true },
                onCloseSearch = {
                    searchQuery = ""
                    searchActive = false
                },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.common_back))
                    }
                },
                actions = {
                    if (uiState.isLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(24.dp),
                            strokeWidth = 2.dp
                        )
                    }
                    Box {
                        IconButton(onClick = { showMenu = true }) {
                            Icon(Icons.Default.MoreVert, contentDescription = stringResource(R.string.podcast_more))
                        }
                        DropdownMenu(
                            expanded = showMenu,
                            onDismissRequest = { showMenu = false }
                        ) {
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.podcast_unsubscribe_title)) },
                                onClick = {
                                    showMenu = false
                                    showDeleteDialog = true
                                },
                                leadingIcon = {
                                    Icon(Icons.Default.Delete, contentDescription = null)
                                }
                            )
                        }
                    }
                },
                scrollBehavior = scrollBehavior
            )
        },
        bottomBar = {
            PlaybackMiniPlayerBar(
                playbackController = playbackController,
                onMiniPlayerClick = onMiniPlayerClick
            )
        }
    ) { paddingValues ->
        PullToRefreshBox(
            isRefreshing = uiState.isLoading,
            onRefresh = { viewModel.refresh() },
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
        ) {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxSize()
                    .nestedScroll(scrollBehavior.nestedScrollConnection),
                contentPadding = PaddingValues(bottom = if (hasActiveEpisode) 80.dp else 16.dp)
            ) {
                // Podcast Header
                item {
                    PodcastHeader(
                        imageUrl = uiState.podcast?.imageUrl,
                        author = uiState.podcast?.author,
                        description = uiState.podcast?.description,
                        autoAddListenLater = uiState.podcast?.autoAddListenLater ?: false,
                        onAutoAddListenLaterChange = { viewModel.setAutoAddListenLater(it) }
                    )
                }

                // Episodes Header
                item {
                    Text(
                        text = stringResource(R.string.podcast_episodes_count, filteredEpisodes.size),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                    )
                }

                // Episodes List
                if (filteredEpisodes.isEmpty() && searchQuery.isNotBlank()) {
                    item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(32.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = stringResource(R.string.common_no_search_results),
                                style = MaterialTheme.typography.bodyLarge
                            )
                        }
                    }
                }

                items(filteredEpisodes, key = { it.id }) { episode ->
                    EpisodeListItem(
                        episode = episode,
                        isPlaying = currentEpisode?.id == episode.id && isPlaying,
                        onPlayClick = {
                            if (currentEpisode?.id == episode.id) {
                                playbackController.togglePlayPause()
                            } else {
                                playbackController.playEpisode(
                                    episode.copy(
                                        podcastTitle = uiState.podcast?.title,
                                        podcastImageUrl = uiState.podcast?.imageUrl
                                    ),
                                    ((episode.currentTime ?: 0.0) * 1000).toLong()
                                )
                            }
                        },
                        onItemClick = {
                            onEpisodeClick(episode.id)
                        },
                        onAddToListenLater = { viewModel.addToListenLater(episode.id) },
                        onRemoveFromListenLater = { viewModel.removeFromListenLater(episode.id) },
                        onMarkAsDone = {
                            viewModel.markAsDone(
                                episode.id,
                                episode.duration?.toDouble() ?: episode.currentTime ?: 0.0
                            )
                        },
                        onResetProgress = { viewModel.resetProgress(episode.id) }
                    )
                }
            }
        }
    }
}

@Composable
private fun PodcastHeader(
    imageUrl: String?,
    author: String?,
    description: String?,
    autoAddListenLater: Boolean,
    onAutoAddListenLaterChange: (Boolean) -> Unit
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainer
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Row(
                verticalAlignment = Alignment.Top
            ) {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = null,
                    modifier = Modifier
                        .size(104.dp)
                        .clip(RoundedCornerShape(6.dp)),
                    contentScale = ContentScale.Crop
                )

                Spacer(modifier = Modifier.width(16.dp))

                Column {
                    author?.let {
                        Text(
                            text = it,
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                    }

                    description?.let {
                        Text(
                            text = it,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 5,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            HorizontalDivider(
                modifier = Modifier.padding(top = 12.dp, bottom = 8.dp),
                color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 12.dp)
                ) {
                    Text(
                        text = stringResource(R.string.podcast_auto_add_listen_later),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium
                    )
                    Text(
                        text = stringResource(R.string.podcast_auto_add_listen_later_subtitle),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                Switch(
                    checked = autoAddListenLater,
                    onCheckedChange = onAutoAddListenLaterChange
                )
            }
        }
    }
}
