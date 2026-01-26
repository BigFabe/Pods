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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.SubcomposeAsyncImage
import com.podcastclient.domain.model.Episode
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

@Composable
fun EpisodeItem(
    episode: Episode,
    isPlaying: Boolean,
    onPlayClick: () -> Unit,
    onItemClick: () -> Unit,
    onAddToListenLater: (() -> Unit)? = null,
    onShowDescription: (() -> Unit)? = null,
    onResetProgress: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    var showMenu by remember { mutableStateOf(false) }

    Card(
        modifier = modifier
            .fillMaxWidth()
            .clickable(onClick = onItemClick),
        shape = RoundedCornerShape(12.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.Top
        ) {
            SubcomposeAsyncImage(
                model = episode.displayImageUrl,
                contentDescription = episode.title,
                modifier = Modifier
                    .size(60.dp)
                    .clip(RoundedCornerShape(8.dp)),
                contentScale = ContentScale.Crop,
                loading = {
                    Box(
                        modifier = Modifier
                            .size(60.dp)
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                    )
                },
                error = {
                    Box(
                        modifier = Modifier
                            .size(60.dp)
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                    )
                }
            )

            Spacer(modifier = Modifier.width(12.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = episode.title,
                    style = MaterialTheme.typography.titleSmall,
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
                    episode.pubDate?.let { pubDate ->
                        Text(
                            text = formatDate(pubDate),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false)
                        )
                    }

                    episode.duration?.let { duration ->
                        Text(
                            text = " • ${formatDuration(duration)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Clip
                        )
                    }
                }

                // Show progress bar if episode has been started (currentTime > 0) and not completed
                if ((episode.currentTime ?: 0.0) > 0.0 && !episode.completed) {
                    Spacer(modifier = Modifier.height(4.dp))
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
                }
            }

            IconButton(onClick = onPlayClick) {
                Icon(
                    imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                    contentDescription = if (isPlaying) "Pause" else "Play"
                )
            }

            if (onAddToListenLater != null || onShowDescription != null || onResetProgress != null) {
                Box {
                    IconButton(onClick = { showMenu = true }) {
                        Icon(
                            imageVector = Icons.Default.MoreVert,
                            contentDescription = "More options"
                        )
                    }
                    DropdownMenu(
                        expanded = showMenu,
                        onDismissRequest = { showMenu = false }
                    ) {
                        onShowDescription?.let {
                            DropdownMenuItem(
                                text = { Text("Show Description") },
                                onClick = {
                                    onShowDescription()
                                    showMenu = false
                                }
                            )
                        }
                        onAddToListenLater?.let {
                            DropdownMenuItem(
                                text = { Text("Add to Listen Later") },
                                onClick = {
                                    onAddToListenLater()
                                    showMenu = false
                                }
                            )
                        }
                        onResetProgress?.let {
                            DropdownMenuItem(
                                text = { Text("Reset Progress") },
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
    onShowDescription: (() -> Unit)? = null,
    onResetProgress: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    var showMenu by remember { mutableStateOf(false) }

    ListItem(
        modifier = modifier.clickable(onClick = { onItemClick?.invoke() }),
        headlineContent = {
            Text(
                text = episode.title,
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
                    episode.pubDate?.let { pubDate ->
                        Text(
                            text = formatDate(pubDate),
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false)
                        )
                    }
                    episode.duration?.let { duration ->
                        Text(
                            text = " • ${formatDuration(duration)}",
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Clip
                        )
                    }
                }
                // Show progress bar if episode has been started (currentTime > 0) and not completed
                if ((episode.currentTime ?: 0.0) > 0.0 && !episode.completed) {
                    Spacer(modifier = Modifier.height(4.dp))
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
                }
            }
        },
        leadingContent = {
            SubcomposeAsyncImage(
                model = episode.displayImageUrl,
                contentDescription = null,
                modifier = Modifier
                    .size(56.dp)
                    .clip(RoundedCornerShape(8.dp)),
                contentScale = ContentScale.Crop,
                loading = {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                    )
                },
                error = {
                    Box(
                        modifier = Modifier
                            .size(56.dp)
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                    )
                }
            )
        },
        trailingContent = {
            Row {
                IconButton(onClick = onPlayClick) {
                    Icon(
                        imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = if (isPlaying) "Pause" else "Play"
                    )
                }
                if (onAddToListenLater != null || onShowDescription != null || onResetProgress != null) {
                    Box {
                        IconButton(onClick = { showMenu = true }) {
                            Icon(
                                imageVector = Icons.Default.MoreVert,
                                contentDescription = "More options"
                            )
                        }
                        DropdownMenu(
                            expanded = showMenu,
                            onDismissRequest = { showMenu = false }
                        ) {
                            onShowDescription?.let {
                                DropdownMenuItem(
                                    text = { Text("Show Description") },
                                    onClick = {
                                        onShowDescription()
                                        showMenu = false
                                    }
                                )
                            }
                            onAddToListenLater?.let {
                                DropdownMenuItem(
                                    text = { Text("Add to Listen Later") },
                                    onClick = {
                                        onAddToListenLater()
                                        showMenu = false
                                    }
                                )
                            }
                            onResetProgress?.let {
                                DropdownMenuItem(
                                    text = { Text("Reset Progress") },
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
        zonedDateTime.format(DateTimeFormatter.ofPattern("MMM d, yyyy"))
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
