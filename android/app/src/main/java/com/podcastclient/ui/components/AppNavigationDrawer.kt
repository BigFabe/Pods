package com.podcastclient.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistPlay
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.Podcast
import kotlinx.coroutines.launch

enum class MainDrawerDestination {
    Home,
    Podcasts,
    Recents,
    ContinueListening,
    ListenLater,
    Completed
}

@Composable
fun AppNavigationDrawer(
    selectedDestination: MainDrawerDestination,
    podcasts: List<Podcast>,
    onHomeClick: () -> Unit,
    onPodcastsClick: () -> Unit,
    onRecentsClick: () -> Unit,
    onContinueListeningClick: () -> Unit,
    onListenLaterClick: () -> Unit,
    onCompletedClick: () -> Unit,
    onPodcastClick: (Int) -> Unit,
    onAddPodcastClick: () -> Unit,
    onSettingsClick: () -> Unit,
    content: @Composable (openDrawer: () -> Unit) -> Unit
) {
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val scope = rememberCoroutineScope()

    fun navigateFromDrawer(action: () -> Unit) {
        scope.launch {
            drawerState.close()
            action()
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(drawerContainerColor = MaterialTheme.colorScheme.surface) {
                LazyColumn {
                    item {
                        Text(
                            text = stringResource(R.string.app_name),
                            style = MaterialTheme.typography.titleLarge,
                            modifier = Modifier.padding(horizontal = 24.dp, vertical = 20.dp)
                        )
                    }
                    item {
                        DrawerItem(
                            selected = selectedDestination == MainDrawerDestination.Home,
                            icon = { Icon(Icons.Default.Home, contentDescription = null) },
                            label = stringResource(R.string.drawer_home),
                            onClick = { navigateFromDrawer(onHomeClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            selected = selectedDestination == MainDrawerDestination.Recents,
                            icon = { Icon(Icons.Default.History, contentDescription = null) },
                            label = stringResource(R.string.recents_title),
                            onClick = { navigateFromDrawer(onRecentsClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            selected = selectedDestination == MainDrawerDestination.ContinueListening,
                            icon = { Icon(Icons.AutoMirrored.Filled.PlaylistPlay, contentDescription = null) },
                            label = stringResource(R.string.home_continue_listening),
                            onClick = { navigateFromDrawer(onContinueListeningClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            selected = selectedDestination == MainDrawerDestination.ListenLater,
                            icon = { Icon(Icons.Default.Schedule, contentDescription = null) },
                            label = stringResource(R.string.home_listen_later),
                            onClick = { navigateFromDrawer(onListenLaterClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            selected = selectedDestination == MainDrawerDestination.Completed,
                            icon = { Icon(Icons.Default.CheckCircle, contentDescription = null) },
                            label = stringResource(R.string.home_completed_episodes),
                            onClick = { navigateFromDrawer(onCompletedClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            selected = selectedDestination == MainDrawerDestination.Podcasts,
                            icon = { Icon(Icons.Default.Podcasts, contentDescription = null) },
                            label = stringResource(R.string.home_your_podcasts),
                            onClick = { navigateFromDrawer(onPodcastsClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.Settings, contentDescription = null) },
                            label = stringResource(R.string.settings_title),
                            onClick = { navigateFromDrawer(onSettingsClick) }
                        )
                    }
                    item { HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp)) }
                    items(podcasts, key = { it.id }) { podcast ->
                        DrawerPodcastItem(
                            title = podcast.title,
                            imageUrl = podcast.imageUrl,
                            onClick = { navigateFromDrawer { onPodcastClick(podcast.id) } }
                        )
                    }
                    item { HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp)) }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.Add, contentDescription = null) },
                            label = stringResource(R.string.home_add_podcast),
                            onClick = { navigateFromDrawer(onAddPodcastClick) }
                        )
                    }
                }
            }
        }
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            content { scope.launch { drawerState.open() } }

            if (drawerState.isClosed) {
                Box(
                    modifier = Modifier
                        .fillMaxHeight()
                        .width(36.dp)
                        .align(Alignment.CenterStart)
                        .systemGestureExclusion()
                        .pointerInput(Unit) {
                            var totalDrag = 0f
                            detectHorizontalDragGestures(
                                onDragStart = { totalDrag = 0f },
                                onHorizontalDrag = { change, dragAmount ->
                                    totalDrag += dragAmount
                                    if (totalDrag > 10f) {
                                        change.consume()
                                        scope.launch { drawerState.open() }
                                    }
                                }
                            )
                        }
                )
            }
        }
    }
}

@Composable
private fun DrawerPodcastItem(
    title: String,
    imageUrl: String?,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 24.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        AsyncImage(
            model = imageUrl,
            contentDescription = title,
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(6.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant),
            contentScale = ContentScale.Crop
        )
        Spacer(modifier = Modifier.width(16.dp))
        Text(
            text = title,
            style = MaterialTheme.typography.bodyMedium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun DrawerItem(
    icon: @Composable () -> Unit,
    label: String,
    onClick: () -> Unit,
    selected: Boolean = false
) {
    NavigationDrawerItem(
        selected = selected,
        icon = icon,
        label = { Text(label) },
        onClick = onClick,
        modifier = Modifier.padding(horizontal = 12.dp, vertical = 2.dp)
    )
}
