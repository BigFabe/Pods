package com.podcastclient.ui.components

import com.podcastclient.ui.theme.Motion
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistPlay
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.NewReleases
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.ShortNavigationBar
import androidx.compose.material3.ShortNavigationBarItem
import androidx.compose.material3.ShortNavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.Podcast
import kotlinx.coroutines.launch

enum class MainDrawerDestination { Home, Recents, ListenLater, Podcasts, ContinueListening }

private val tabs = listOf(
    MainDrawerDestination.Home, MainDrawerDestination.Recents,
    MainDrawerDestination.ListenLater, MainDrawerDestination.Podcasts
)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private object DrawerMotion : MotionScheme by MotionScheme.standard() {
    override fun <T> defaultSpatialSpec(): FiniteAnimationSpec<T> = tween(380, easing = Motion.EaseDrawer)
    override fun <T> fastEffectsSpec(): FiniteAnimationSpec<T> = tween(250, easing = Motion.EaseOut)
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun AppNavigationDrawer(
    selectedDestination: MainDrawerDestination,
    podcasts: List<Podcast>,
    onSelect: (MainDrawerDestination) -> Unit,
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

    val appMotion = MaterialTheme.motionScheme
    MaterialTheme(motionScheme = DrawerMotion) {
        ModalNavigationDrawer(
            drawerState = drawerState,
            drawerContent = {
                ModalDrawerSheet(drawerState = drawerState, drawerContainerColor = MaterialTheme.colorScheme.surface) {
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
                                onClick = { navigateFromDrawer { onSelect(MainDrawerDestination.Home) } }
                            )
                        }
                        item {
                            DrawerItem(
                                selected = selectedDestination == MainDrawerDestination.Recents,
                                icon = { Icon(Icons.Default.History, contentDescription = null) },
                                label = stringResource(R.string.recents_title),
                                onClick = { navigateFromDrawer { onSelect(MainDrawerDestination.Recents) } }
                            )
                        }
                        item {
                            DrawerItem(
                                selected = selectedDestination == MainDrawerDestination.ContinueListening,
                                icon = { Icon(Icons.AutoMirrored.Filled.PlaylistPlay, contentDescription = null) },
                                label = stringResource(R.string.home_continue_listening),
                                onClick = { navigateFromDrawer { onSelect(MainDrawerDestination.ContinueListening) } }
                            )
                        }
                        item {
                            DrawerItem(
                                selected = selectedDestination == MainDrawerDestination.ListenLater,
                                icon = { Icon(Icons.Default.Schedule, contentDescription = null) },
                                label = stringResource(R.string.home_listen_later),
                                onClick = { navigateFromDrawer { onSelect(MainDrawerDestination.ListenLater) } }
                            )
                        }
                        item {
                            DrawerItem(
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
                                onClick = { navigateFromDrawer { onSelect(MainDrawerDestination.Podcasts) } }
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
            MaterialTheme(motionScheme = appMotion) {
                Column(
                    Modifier.fillMaxSize()
                        .background(MaterialTheme.colorScheme.surfaceContainer)
                        .windowInsetsPadding(WindowInsets.navigationBars.only(WindowInsetsSides.Bottom))
                ) {
                    Box(Modifier.weight(1f)) {
                        content { scope.launch { drawerState.open() } }
                    }
                    MainTabBar(selectedDestination, onSelect)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun MainTabBar(
    selectedDestination: MainDrawerDestination,
    onSelect: (MainDrawerDestination) -> Unit
) {
    val index = tabs.indexOf(selectedDestination)
    val position by animateFloatAsState(index.coerceAtLeast(0).toFloat(), tween(245, easing = Motion.EaseInOut), label = "Tab")
    val indicator = MaterialTheme.colorScheme.primaryContainer
    ShortNavigationBar(
        windowInsets = WindowInsets(0),
        containerColor = Color.Transparent,
        modifier = Modifier.drawBehind {
            if (index < 0) return@drawBehind
            val slot = size.width / tabs.size
            val center = (position + 0.5f) * slot
            val x = if (layoutDirection == LayoutDirection.Rtl) size.width - center else center
            val width = 56.dp.toPx().coerceAtMost(slot)
            drawRoundRect(
                indicator, Offset(x - width / 2, 9.dp.toPx()),
                Size(width, 26.dp.toPx()), CornerRadius(13.dp.toPx())
            )
        }
    ) {
        @Composable
        fun Tab(destination: MainDrawerDestination, label: Int, icon: ImageVector) {
            val selected = selectedDestination == destination
            ShortNavigationBarItem(
                selected = selected,
                onClick = { if (!selected) onSelect(destination) },
                icon = { Icon(icon, contentDescription = null) },
                label = { Text(stringResource(label), maxLines = 1) },
                colors = ShortNavigationBarItemDefaults.colors(
                    selectedIndicatorColor = Color.Transparent,
                    selectedIconColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    selectedTextColorTopIconPosition = MaterialTheme.colorScheme.primary
                )
            )
        }
        Tab(MainDrawerDestination.Home, R.string.nav_home, Icons.Default.Home)
        Tab(MainDrawerDestination.Recents, R.string.bottom_nav_recent, Icons.Default.NewReleases)
        Tab(MainDrawerDestination.ListenLater, R.string.bottom_nav_later, Icons.Default.Schedule)
        Tab(MainDrawerDestination.Podcasts, R.string.bottom_nav_podcasts, Icons.Default.Podcasts)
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
