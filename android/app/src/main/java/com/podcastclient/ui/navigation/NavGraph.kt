package com.podcastclient.ui.navigation

import com.podcastclient.ui.theme.Motion
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.screens.addPodcast.AddPodcastScreen
import com.podcastclient.ui.screens.continueListening.ContinueListeningScreen
import com.podcastclient.ui.screens.episodeDetail.EpisodeDetailScreen
import com.podcastclient.ui.screens.home.HomeScreen
import com.podcastclient.ui.screens.listenLater.ListenLaterScreen
import com.podcastclient.ui.screens.completed.CompletedScreen
import com.podcastclient.ui.screens.player.PlayerScreen
import com.podcastclient.ui.screens.podcast.PodcastDetailScreen
import com.podcastclient.ui.screens.podcasts.PodcastsScreen
import com.podcastclient.ui.screens.recents.RecentsScreen
import com.podcastclient.ui.screens.settings.SettingsScreen
import com.podcastclient.ui.screens.settings.SetupScreen

sealed class Screen(val route: String) {
    data object Setup : Screen("setup")
    data object Home : Screen("home")
    data object Podcasts : Screen("podcasts")
    data object PodcastDetail : Screen("podcast/{podcastId}") {
        fun createRoute(podcastId: Int) = "podcast/$podcastId"
    }
    data object Player : Screen("player")
    data object AddPodcast : Screen("add_podcast")
    data object Recents : Screen("recents")
    data object ContinueListening : Screen("continue_listening")
    data object ListenLater : Screen("listen_later")
    data object Completed : Screen("completed")
    data object EpisodeDetail : Screen("episode/{episodeId}") {
        fun createRoute(episodeId: Int) = "episode/$episodeId"
    }
    data object Settings : Screen("settings")
}

private const val NAV_ENTER_DURATION_MS = 180
private const val NAV_EXIT_DURATION_MS = 140

@Composable
fun NavGraph(
    navController: NavHostController,
    startDestination: String,
    playbackController: PlaybackController,
    onMiniPlayerClick: () -> Unit
) {
    fun navigateMainSection(route: String) {
        navController.navigate(route) {
            popUpTo(Screen.Home.route) { saveState = true }
            restoreState = true
            launchSingleTop = true
        }
    }

    NavHost(
        navController = navController,
        startDestination = startDestination,
        enterTransition = {
            fadeIn(animationSpec = tween(NAV_ENTER_DURATION_MS, easing = Motion.EaseOut))
        },
        exitTransition = {
            fadeOut(animationSpec = tween(NAV_EXIT_DURATION_MS, easing = Motion.EaseOut))
        },
        popEnterTransition = {
            fadeIn(animationSpec = tween(NAV_ENTER_DURATION_MS, easing = Motion.EaseOut))
        },
        popExitTransition = {
            fadeOut(animationSpec = tween(NAV_EXIT_DURATION_MS, easing = Motion.EaseOut))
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
            HomeScreen(
                onPodcastClick = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId))
                },
                onAddPodcastClick = {
                    navController.navigate(Screen.AddPodcast.route)
                },
                onPodcastsClick = {
                    navigateMainSection(Screen.Podcasts.route)
                },
                onRecentsClick = {
                    navigateMainSection(Screen.Recents.route)
                },
                onContinueListeningClick = {
                    navigateMainSection(Screen.ContinueListening.route)
                },
                onListenLaterClick = {
                    navigateMainSection(Screen.ListenLater.route)
                },
                onCompletedClick = {
                    navController.navigate(Screen.Completed.route)
                },
                onSettingsClick = {
                    navController.navigate(Screen.Settings.route)
                },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(Screen.Podcasts.route) {
            val home = remember(it) { navController.getBackStackEntry(Screen.Home.route) }
            PodcastsScreen(
                viewModel = hiltViewModel(home),
                onHomeClick = { navController.popBackStack(Screen.Home.route, inclusive = false, saveState = true) },
                onPodcastsClick = { },
                onRecentsClick = { navigateMainSection(Screen.Recents.route) },
                onContinueListeningClick = { navigateMainSection(Screen.ContinueListening.route) },
                onListenLaterClick = { navigateMainSection(Screen.ListenLater.route) },
                onCompletedClick = { navigateMainSection(Screen.Completed.route) },
                onPodcastClick = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId))
                },
                onAddPodcastClick = {
                    navController.navigate(Screen.AddPodcast.route)
                },
                onSettingsClick = {
                    navController.navigate(Screen.Settings.route)
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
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

        composable(Screen.Recents.route) {
            val home = remember(it) { navController.getBackStackEntry(Screen.Home.route) }
            RecentsScreen(
                drawerViewModel = hiltViewModel(home),
                onHomeClick = { navController.popBackStack(Screen.Home.route, inclusive = false, saveState = true) },
                onPodcastsClick = { navigateMainSection(Screen.Podcasts.route) },
                onRecentsClick = { },
                onContinueListeningClick = { navigateMainSection(Screen.ContinueListening.route) },
                onListenLaterClick = { navigateMainSection(Screen.ListenLater.route) },
                onCompletedClick = { navigateMainSection(Screen.Completed.route) },
                onPodcastClick = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId))
                },
                onAddPodcastClick = {
                    navController.navigate(Screen.AddPodcast.route)
                },
                onSettingsClick = {
                    navController.navigate(Screen.Settings.route)
                },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(Screen.ContinueListening.route) {
            val home = remember(it) { navController.getBackStackEntry(Screen.Home.route) }
            ContinueListeningScreen(
                drawerViewModel = hiltViewModel(home),
                onHomeClick = { navController.popBackStack(Screen.Home.route, inclusive = false, saveState = true) },
                onPodcastsClick = { navigateMainSection(Screen.Podcasts.route) },
                onRecentsClick = { navigateMainSection(Screen.Recents.route) },
                onContinueListeningClick = { },
                onListenLaterClick = { navigateMainSection(Screen.ListenLater.route) },
                onCompletedClick = { navigateMainSection(Screen.Completed.route) },
                onPodcastClick = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId))
                },
                onAddPodcastClick = {
                    navController.navigate(Screen.AddPodcast.route)
                },
                onSettingsClick = {
                    navController.navigate(Screen.Settings.route)
                },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(Screen.ListenLater.route) {
            val home = remember(it) { navController.getBackStackEntry(Screen.Home.route) }
            ListenLaterScreen(
                drawerViewModel = hiltViewModel(home),
                onHomeClick = { navController.popBackStack(Screen.Home.route, inclusive = false, saveState = true) },
                onPodcastsClick = { navigateMainSection(Screen.Podcasts.route) },
                onRecentsClick = { navigateMainSection(Screen.Recents.route) },
                onContinueListeningClick = { navigateMainSection(Screen.ContinueListening.route) },
                onListenLaterClick = { },
                onCompletedClick = { navigateMainSection(Screen.Completed.route) },
                onPodcastClick = { podcastId ->
                    navController.navigate(Screen.PodcastDetail.createRoute(podcastId))
                },
                onAddPodcastClick = {
                    navController.navigate(Screen.AddPodcast.route)
                },
                onSettingsClick = {
                    navController.navigate(Screen.Settings.route)
                },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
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
