package com.podcastclient.ui.navigation

import com.podcastclient.ui.theme.Motion
import androidx.activity.compose.BackHandler
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Modifier
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.AppNavigationDrawer
import com.podcastclient.ui.components.MainDrawerDestination
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
import com.podcastclient.ui.screens.addPodcast.AddPodcastScreen
import com.podcastclient.ui.screens.completed.CompletedScreen
import com.podcastclient.ui.screens.continueListening.ContinueListeningScreen
import com.podcastclient.ui.screens.episodeDetail.EpisodeDetailScreen
import com.podcastclient.ui.screens.home.HomeScreen
import com.podcastclient.ui.screens.home.HomeViewModel
import com.podcastclient.ui.screens.listenLater.ListenLaterScreen
import com.podcastclient.ui.screens.player.PlayerScreen
import com.podcastclient.ui.screens.podcast.PodcastDetailScreen
import com.podcastclient.ui.screens.podcasts.PodcastsScreen
import com.podcastclient.ui.screens.recents.RecentsScreen
import com.podcastclient.ui.screens.settings.SettingsScreen
import com.podcastclient.ui.screens.settings.SetupScreen

sealed class Screen(val route: String) {
    data object Setup : Screen("setup")
    data object Home : Screen("home")
    data object PodcastDetail : Screen("podcast/{podcastId}") {
        fun createRoute(podcastId: Int) = "podcast/$podcastId"
    }
    data object Player : Screen("player")
    data object AddPodcast : Screen("add_podcast")
    data object Completed : Screen("completed")
    data object EpisodeDetail : Screen("episode/{episodeId}") {
        fun createRoute(episodeId: Int) = "episode/$episodeId"
    }
    data object Settings : Screen("settings")
}

@Composable
fun NavGraph(
    navController: NavHostController,
    startDestination: String,
    playbackController: PlaybackController,
    onMiniPlayerClick: () -> Unit
) {
    NavHost(
        navController = navController,
        startDestination = startDestination,
        enterTransition = {
            when {
                targetState.destination.route == Screen.Player.route ->
                    slideInVertically(tween(350, easing = Motion.EaseDrawer)) { it }
                else -> slideInHorizontally(tween(260, easing = Motion.EaseOut)) { it / 3 } + fadeIn(tween(180, easing = Motion.EaseOut))
            }
        },
        exitTransition = {
            when {
                targetState.destination.route == Screen.Player.route ->
                    scaleOut(tween(350, easing = Motion.EaseDrawer), targetScale = 0.94f) + fadeOut(tween(350, easing = Motion.EaseDrawer), targetAlpha = 0.65f)
                else -> slideOutHorizontally(tween(210, easing = Motion.EaseOut)) { -it / 8 } + fadeOut(tween(170))
            }
        },
        popEnterTransition = {
            when {
                initialState.destination.route == Screen.Player.route ->
                    scaleIn(tween(280, easing = Motion.EaseDrawer), initialScale = 0.94f) + fadeIn(tween(280, easing = Motion.EaseDrawer), initialAlpha = 0.65f)
                else -> slideInHorizontally(tween(210, easing = Motion.EaseOut)) { -it / 8 } + fadeIn(tween(170))
            }
        },
        popExitTransition = {
            when {
                initialState.destination.route == Screen.Player.route -> slideOutVertically(tween(280, easing = Motion.EaseDrawer)) { it }
                else -> slideOutHorizontally(tween(210, easing = Motion.EaseOut)) { it / 3 } + fadeOut(tween(170))
            }
        }
    ) {
        composable(Screen.Setup.route) {
            SetupScreen(
                onSetupComplete = {
                    navController.navigate(Screen.Home.route) {
                        popUpTo(Screen.Setup.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.Home.route) {
            MainSections(navController, playbackController, onMiniPlayerClick)
        }

        composable(
            route = Screen.PodcastDetail.route,
            arguments = listOf(
                navArgument("podcastId") { type = NavType.IntType }
            )
        ) { backStackEntry ->
            val podcastId = backStackEntry.arguments?.getInt("podcastId") ?: return@composable
            PodcastDetailScreen(
                podcastId = podcastId,
                onBackClick = { navController.popBackStack() },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(Screen.Player.route) {
            PlayerScreen(
                onBackClick = { navController.popBackStack() },
                onPodcastClick = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId))
                },
                playbackController = playbackController
            )
        }

        composable(Screen.AddPodcast.route) {
            AddPodcastScreen(
                onBackClick = { navController.popBackStack() },
                onPodcastAdded = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId)) {
                        popUpTo(Screen.AddPodcast.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.Completed.route) {
            CompletedScreen(
                onBackClick = { navController.popBackStack() },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(
            route = Screen.EpisodeDetail.route,
            arguments = listOf(
                navArgument("episodeId") { type = NavType.IntType }
            )
        ) { backStackEntry ->
            val episodeId = backStackEntry.arguments?.getInt("episodeId") ?: return@composable
            EpisodeDetailScreen(
                episodeId = episodeId,
                onBackClick = { navController.popBackStack() },
                onPodcastClick = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(Screen.Settings.route) {
            SettingsScreen(
                onBackClick = { navController.popBackStack() }
            )
        }
    }
}

@Composable
private fun MainSections(
    navController: NavHostController,
    playbackController: PlaybackController,
    onMiniPlayerClick: () -> Unit,
    home: HomeViewModel = hiltViewModel()
) {
    var selected by rememberSaveable { mutableStateOf(MainDrawerDestination.Home) }
    val state by home.uiState.collectAsStateWithLifecycle()
    val saved = rememberSaveableStateHolder()
    val episode: (Int) -> Unit = { navController.navigate(Screen.EpisodeDetail.createRoute(it)) }
    val podcast: (Int) -> Unit = { navController.navigate(Screen.PodcastDetail.createRoute(it)) }
    val add = { navController.navigate(Screen.AddPodcast.route) }
    val settings = { navController.navigate(Screen.Settings.route) }

    BackHandler(selected != MainDrawerDestination.Home) { selected = MainDrawerDestination.Home }
    AppNavigationDrawer(
        selectedDestination = selected,
        podcasts = state.podcasts,
        onSelect = { selected = it },
        onCompletedClick = { navController.navigate(Screen.Completed.route) },
        onPodcastClick = podcast,
        onAddPodcastClick = add,
        onSettingsClick = settings
    ) { openDrawer ->
        Column(Modifier.fillMaxSize()) {
            AnimatedContent(
                targetState = selected,
                modifier = Modifier.weight(1f),
                transitionSpec = {
                    val direction = targetState.ordinal.compareTo(initialState.ordinal)
                    (slideInHorizontally(tween(230, easing = Motion.EaseOut)) { direction * it / 12 } + fadeIn(tween(170))) togetherWith
                        (slideOutHorizontally(tween(180, easing = Motion.EaseOut)) { -direction * it / 18 } + fadeOut(tween(130)))
                },
                label = "Section"
            ) { section ->
                saved.SaveableStateProvider(section.name) {
                    val list = rememberLazyListState()
                    when (section) {
                        MainDrawerDestination.Home -> HomeScreen(
                            list, openDrawer, podcast, add,
                            onPodcastsClick = { selected = MainDrawerDestination.Podcasts },
                            onRecentsClick = { selected = MainDrawerDestination.Recents },
                            onContinueListeningClick = { selected = MainDrawerDestination.ContinueListening },
                            onListenLaterClick = { selected = MainDrawerDestination.ListenLater },
                            onSettingsClick = settings,
                            onEpisodeClick = episode,
                            viewModel = home,
                            playbackController = playbackController
                        )
                        MainDrawerDestination.Podcasts -> PodcastsScreen(list, openDrawer, podcast, add, home)
                        MainDrawerDestination.Recents -> RecentsScreen(
                            list, openDrawer, episode, playbackController = playbackController
                        )
                        MainDrawerDestination.ListenLater -> ListenLaterScreen(
                            list, openDrawer, episode, playbackController = playbackController
                        )
                        MainDrawerDestination.ContinueListening -> ContinueListeningScreen(
                            list, openDrawer, episode, playbackController = playbackController
                        )
                    }
                }
            }
            PlaybackMiniPlayerBar(playbackController, onMiniPlayerClick)
        }
    }
}
