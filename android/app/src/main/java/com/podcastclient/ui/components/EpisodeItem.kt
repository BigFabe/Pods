package com.podcastclient.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.Episode
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

private const val CompletedEpisodeAlpha = 0.6f

@Composable
fun EpisodeItem(
    episode: Episode,
    isPlaying: Boolean,
    onPlayClick: () -> Unit,
    onItemClick: () -> Unit,
    onAddToListenLater: (() -> Unit)? = null,
    onRemoveFromListenLater: (() -> Unit)? = null,
    onMarkAsDone: (() -> Unit)? = null,
    onResetProgress: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    var showMenu by remember { mutableStateOf(false) }
    val formattedDate = remember(episode.pubDate) { episode.pubDate?.let(::formatDate) }
    val formattedDuration = remember(episode.duration) { episode.duration?.let(::formatDuration) }
    val showProgress = (episode.currentTime ?: 0.0) > 0.0 && !episode.completed
    val hasListenLaterAction = if (episode.inListenLater) {
        onRemoveFromListenLater != null
    } else {
        onAddToListenLater != null
    }

    Card(
        modifier = modifier
            .fillMaxWidth()
            .alpha(if (episode.completed) CompletedEpisodeAlpha else 1f)
            .clickable(onClick = onItemClick),
        shape = RoundedCornerShape(12.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.Top
        ) {
            Box(
                modifier = Modifier
                    .size(60.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant)
            ) {
                AsyncImage(
                    model = episode.displayImageUrl,
                    contentDescription = episode.title,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop
                )
            }

            Spacer(modifier = Modifier.width(12.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = episode.title,
                    style = MaterialTheme.typography.titleSmall,
                    minLines = 2,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )

                episode.podcastTitle?.let { podcastTitle ->
                    Text(
                        text = podcastTitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                Spacer(modifier = Modifier.height(4.dp))

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    formattedDate?.let { pubDate ->
                        Text(
                            text = pubDate,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false)
                        )
                    }

                    formattedDuration?.let { duration ->
                        Text(
                            text = " • $duration",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Clip
                        )
                    }
                }

                Spacer(modifier = Modifier.height(4.dp))
                if (showProgress) {
                    LinearProgressIndicator(
                        progress = {
                            if (episode.progressPercent > 0f) {
                                episode.progressPercent
                            } else {
                                // If duration is unknown, show indeterminate progress
                                0.5f
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(2.dp),
                    )
                } else {
                    Spacer(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(2.dp)
                    )
                }
            }

            IconButton(onClick = onPlayClick) {
                Icon(
                    imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                    contentDescription = stringResource(if (isPlaying) R.string.common_pause else R.string.common_play)
                )
            }

            if (hasListenLaterAction || onMarkAsDone != null || onResetProgress != null) {
                Box {
                    IconButton(onClick = { showMenu = true }) {
                        Icon(
                            imageVector = Icons.Default.MoreVert,
                            contentDescription = stringResource(R.string.episode_actions_more)
                        )
                    }
                    DropdownMenu(
                        expanded = showMenu,
                        onDismissRequest = { showMenu = false }
                    ) {
                        onMarkAsDone?.let {
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.episode_actions_mark_done)) },
                                onClick = {
                                    onMarkAsDone()
                                    showMenu = false
                                }
                            )
                        }
                        if (episode.inListenLater && onRemoveFromListenLater != null) {
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.episode_actions_remove_listen_later)) },
                                onClick = {
                                    onRemoveFromListenLater()
                                    showMenu = false
                                }
                            )
                        } else if (onAddToListenLater != null) {
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.episode_actions_add_listen_later)) },
                                onClick = {
                                    onAddToListenLater()
                                    showMenu = false
                                }
                            )
                        }
                        onResetProgress?.let {
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.episode_actions_reset_progress)) },
                                onClick = {
                                    onResetProgress()
                                    showMenu = false
                                }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun EpisodeListItem(
    episode: Episode,
    isPlaying: Boolean,
    onPlayClick: () -> Unit,
    onItemClick: (() -> Unit)? = null,
    onAddToListenLater: (() -> Unit)? = null,
    onRemoveFromListenLater: (() -> Unit)? = null,
    onMarkAsDone: (() -> Unit)? = null,
    onResetProgress: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    var showMenu by remember { mutableStateOf(false) }
    val formattedDate = remember(episode.pubDate) { episode.pubDate?.let(::formatDate) }
    val formattedDuration = remember(episode.duration) { episode.duration?.let(::formatDuration) }
    val showProgress = (episode.currentTime ?: 0.0) > 0.0 && !episode.completed
    val hasListenLaterAction = if (episode.inListenLater) {
        onRemoveFromListenLater != null
    } else {
        onAddToListenLater != null
    }

    ListItem(
        modifier = modifier
            .alpha(if (episode.completed) CompletedEpisodeAlpha else 1f)
            .clickable(onClick = { onItemClick?.invoke() }),
        headlineContent = {
            Text(
                text = episode.title,
                minLines = 2,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        },
        supportingContent = {
            Column {
                episode.podcastTitle?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodySmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth()
                ) {
                    formattedDate?.let { pubDate ->
                        Text(
                            text = pubDate,
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false)
                        )
                    }
                    formattedDuration?.let { duration ->
                        Text(
                            text = " • $duration",
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Clip
                        )
                    }
                }
                Spacer(modifier = Modifier.height(4.dp))
                if (showProgress) {
                    LinearProgressIndicator(
                        progress = {
                            if (episode.progressPercent > 0f) {
                                episode.progressPercent
                            } else {
                                // If duration is unknown, show indeterminate progress
                                0.5f
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(2.dp),
                    )
                } else {
                    Spacer(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(2.dp)
                    )
                }
            }
        },
        leadingContent = {
            Box(
                modifier = Modifier
                    .size(56.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant)
            ) {
                AsyncImage(
                    model = episode.displayImageUrl,
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop
                )
            }
        },
        trailingContent = {
            Row {
                IconButton(onClick = onPlayClick) {
                    Icon(
                        imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = stringResource(if (isPlaying) R.string.common_pause else R.string.common_play)
                    )
                }
                if (hasListenLaterAction || onMarkAsDone != null || onResetProgress != null) {
                    Box {
                        IconButton(onClick = { showMenu = true }) {
                            Icon(
                                imageVector = Icons.Default.MoreVert,
                                contentDescription = stringResource(R.string.episode_actions_more)
                            )
                        }
                        DropdownMenu(
                            expanded = showMenu,
                            onDismissRequest = { showMenu = false }
                        ) {
                            onMarkAsDone?.let {
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.episode_actions_mark_done)) },
                                    onClick = {
                                        onMarkAsDone()
                                        showMenu = false
                                    }
                                )
                            }
                            if (episode.inListenLater && onRemoveFromListenLater != null) {
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.episode_actions_remove_listen_later)) },
                                    onClick = {
                                        onRemoveFromListenLater()
                                        showMenu = false
                                    }
                                )
                            } else if (onAddToListenLater != null) {
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.episode_actions_add_listen_later)) },
                                    onClick = {
                                        onAddToListenLater()
                                        showMenu = false
                                    }
                                )
                            }
                            onResetProgress?.let {
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.episode_actions_reset_progress)) },
                                    onClick = {
                                        onResetProgress()
                                        showMenu = false
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    )
}

private fun formatDate(dateString: String): String {
    return try {
        val zonedDateTime = ZonedDateTime.parse(dateString)
        zonedDateTime.format(DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.getDefault()))
    } catch (e: Exception) {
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
