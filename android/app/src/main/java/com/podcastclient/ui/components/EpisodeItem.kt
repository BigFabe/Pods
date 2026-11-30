package com.podcastclient.ui.components

import com.podcastclient.ui.theme.pressableClickable
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.Episode
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

private const val CompletedEpisodeAlpha = 0.6f
private val HomeEpisodeCardWidth = 136.dp
private val HomeEpisodeCoverSize = 128.dp
private val ListEpisodeCoverSize = 56.dp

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
    val showProgress = episode.hasVisibleProgress
    val hasActions = episode.hasOverflowActions(
        onAddToListenLater = onAddToListenLater,
        onRemoveFromListenLater = onRemoveFromListenLater,
        onMarkAsDone = onMarkAsDone,
        onResetProgress = onResetProgress
    )

    Surface(
        modifier = modifier
            .width(HomeEpisodeCardWidth)
            .alpha(if (episode.completed) CompletedEpisodeAlpha else 1f)
            .clickable(onClick = onItemClick),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceContainer
    ) {
        Column {
            Box(
                modifier = Modifier
                    .size(HomeEpisodeCoverSize)
                    .background(MaterialTheme.colorScheme.surfaceVariant)
            ) {
                AsyncImage(
                    model = episode.displayImageUrl,
                    contentDescription = episode.title,
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop
                )

                if (showProgress) {
                    LinearProgressIndicator(
                        progress = { episode.visibleProgress },
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .height(4.dp)
                    )
                }

                Surface(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(4.dp)
                        .size(48.dp)
                        .pressableClickable(pressedScale = 0.95f, onClick = onPlayClick),
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.primary
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        if (showProgress) {
                            CircularProgressIndicator(
                                progress = { episode.visibleProgress },
                                modifier = Modifier.size(48.dp),
                                color = MaterialTheme.colorScheme.onPrimary,
                                strokeWidth = 2.dp
                            )
                        }
                        Icon(
                            imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                            contentDescription = stringResource(if (isPlaying) R.string.common_pause else R.string.common_play),
                            tint = MaterialTheme.colorScheme.onPrimary,
                            modifier = Modifier.size(28.dp)
                        )
                    }
                }

                if (hasActions) {
                    Box(modifier = Modifier.align(Alignment.TopEnd)) {
                        IconButton(onClick = { showMenu = true }) {
                            Icon(
                                imageVector = Icons.Default.MoreVert,
                                contentDescription = stringResource(R.string.episode_actions_more),
                                tint = MaterialTheme.colorScheme.onPrimary
                            )
                        }
                        EpisodeActionsMenu(
                            expanded = showMenu,
                            onDismiss = { showMenu = false },
                            episode = episode,
                            onAddToListenLater = onAddToListenLater,
                            onRemoveFromListenLater = onRemoveFromListenLater,
                            onMarkAsDone = onMarkAsDone,
                            onResetProgress = onResetProgress
                        )
                    }
                }
            }

            Text(
                text = episode.title,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface,
                minLines = 2,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 6.dp)
            )
            Text(
                text = formattedDate ?: episode.podcastTitle.orEmpty(),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(start = 4.dp, end = 4.dp, bottom = 6.dp)
            )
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
    val formattedExactDuration = remember(episode.duration) { episode.duration?.let(::formatExactDuration) }
    val formattedFileSize = remember(episode.fileSizeBytes) { episode.fileSizeBytes?.let(::formatFileSize) }
    val hasActions = episode.hasOverflowActions(
        onAddToListenLater = onAddToListenLater,
        onRemoveFromListenLater = onRemoveFromListenLater,
        onMarkAsDone = onMarkAsDone,
        onResetProgress = onResetProgress
    )

    Column(
        modifier = modifier
            .fillMaxWidth()
            .alpha(if (episode.completed) CompletedEpisodeAlpha else 1f)
            .clickable(enabled = onItemClick != null) { onItemClick?.invoke() }
            .background(MaterialTheme.colorScheme.surface)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .padding(vertical = 8.dp)
                    .size(ListEpisodeCoverSize)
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

            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 12.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)
            ) {
                EpisodeStatusLine(
                    episode = episode,
                    formattedDate = formattedDate,
                    formattedFileSize = formattedFileSize
                )
                Text(
                    text = episode.title,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                EpisodeProgressLine(
                    episode = episode,
                    formattedDuration = formattedDuration,
                    formattedExactDuration = formattedExactDuration
                )
            }

            EpisodeSecondaryAction(
                isPlaying = isPlaying,
                progress = episode.progressPercent,
                onPlayClick = onPlayClick
            )

            if (hasActions) {
                Box {
                    IconButton(onClick = { showMenu = true }) {
                        Icon(
                            imageVector = Icons.Default.MoreVert,
                            contentDescription = stringResource(R.string.episode_actions_more)
                        )
                    }
                    EpisodeActionsMenu(
                        expanded = showMenu,
                        onDismiss = { showMenu = false },
                        episode = episode,
                        onAddToListenLater = onAddToListenLater,
                        onRemoveFromListenLater = onRemoveFromListenLater,
                        onMarkAsDone = onMarkAsDone,
                        onResetProgress = onResetProgress
                    )
                }
            } else {
                Spacer(modifier = Modifier.width(8.dp))
            }
        }
        HorizontalDivider(modifier = Modifier.padding(start = 80.dp))
    }
}

@Composable
private fun EpisodeStatusLine(
    episode: Episode,
    formattedDate: String?,
    formattedFileSize: String?
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (episode.inListenLater) {
            Icon(
                imageVector = Icons.Default.Schedule,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(13.dp)
            )
            Text(
                text = "·",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Text(
            text = listOfNotNull(formattedDate, formattedFileSize).joinToString(" · "),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun EpisodeProgressLine(
    episode: Episode,
    formattedDuration: String?,
    formattedExactDuration: String?
) {
    if (episode.hasVisibleProgress) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = formatPosition(episode.currentTime ?: 0.0),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            LinearProgressIndicator(
                progress = { episode.visibleProgress },
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = 4.dp)
                    .height(3.dp)
            )
            Text(
                text = formattedDuration.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    } else if (formattedExactDuration != null) {
        Text(
            text = formattedExactDuration,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 2.dp)
        )
    } else {
        Spacer(modifier = Modifier.height(18.dp))
    }
}

@Composable
private fun EpisodeSecondaryAction(
    isPlaying: Boolean,
    progress: Float,
    onPlayClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(48.dp)
            .pressableClickable(pressedScale = 0.95f, onClick = onPlayClick),
        contentAlignment = Alignment.Center
    ) {
        if (progress > 0f) {
            CircularProgressIndicator(
                progress = { progress },
                modifier = Modifier.size(40.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.onSurface
            )
        }
        Icon(
            imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
            contentDescription = stringResource(if (isPlaying) R.string.common_pause else R.string.common_play),
            tint = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.size(26.dp)
        )
    }
}

@Composable
private fun EpisodeActionsMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    episode: Episode,
    onAddToListenLater: (() -> Unit)?,
    onRemoveFromListenLater: (() -> Unit)?,
    onMarkAsDone: (() -> Unit)?,
    onResetProgress: (() -> Unit)?
) {
    DropdownMenu(
        expanded = expanded,
        onDismissRequest = onDismiss
    ) {
        onMarkAsDone?.let {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.episode_actions_mark_done)) },
                onClick = {
                    onMarkAsDone()
                    onDismiss()
                }
            )
        }
        if (episode.inListenLater && onRemoveFromListenLater != null) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.episode_actions_remove_listen_later)) },
                onClick = {
                    onRemoveFromListenLater()
                    onDismiss()
                }
            )
        } else if (onAddToListenLater != null) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.episode_actions_add_listen_later)) },
                onClick = {
                    onAddToListenLater()
                    onDismiss()
                }
            )
        }
        onResetProgress?.let {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.episode_actions_reset_progress)) },
                onClick = {
                    onResetProgress()
                    onDismiss()
                }
            )
        }
    }
}

private fun Episode.hasOverflowActions(
    onAddToListenLater: (() -> Unit)?,
    onRemoveFromListenLater: (() -> Unit)?,
    onMarkAsDone: (() -> Unit)?,
    onResetProgress: (() -> Unit)?
): Boolean {
    val hasListenLaterAction = if (inListenLater) {
        onRemoveFromListenLater != null
    } else {
        onAddToListenLater != null
    }
    return hasListenLaterAction || onMarkAsDone != null || onResetProgress != null
}

private val Episode.hasVisibleProgress: Boolean
    get() = (currentTime ?: 0.0) > 0.0 && !completed

private val Episode.visibleProgress: Float
    get() = progressPercent.takeIf { it > 0f } ?: 0.5f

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

private fun formatExactDuration(seconds: Int): String {
    val totalSeconds = seconds.coerceAtLeast(0)
    val hours = totalSeconds / 3600
    val minutes = (totalSeconds % 3600) / 60
    val secs = totalSeconds % 60
    return if (hours > 0) {
        "%d:%02d:%02d".format(Locale.US, hours, minutes, secs)
    } else {
        "%d:%02d".format(Locale.US, minutes, secs)
    }
}

private fun formatFileSize(bytes: Long): String {
    if (bytes <= 0L) return ""
    val megabytes = bytes / (1024.0 * 1024.0)
    return if (megabytes >= 100) {
        "%.0f MB".format(Locale.US, megabytes)
    } else {
        "%.1f MB".format(Locale.US, megabytes)
    }
}

private fun formatPosition(seconds: Double): String {
    val totalSeconds = seconds.toLong().coerceAtLeast(0L)
    val hours = totalSeconds / 3600
    val minutes = (totalSeconds % 3600) / 60
    val secs = totalSeconds % 60
    return if (hours > 0) {
        "%d:%02d:%02d".format(Locale.US, hours, minutes, secs)
    } else {
        "%d:%02d".format(Locale.US, minutes, secs)
    }
}
