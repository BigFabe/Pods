package com.podcastclient.ui.navigation

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.Composable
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
    data object Recents : Screen("recents")
    data object ContinueListening : Screen("continue_listening")
    data object ListenLater : Screen("listen_later")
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
            slideIntoContainer(
                AnimatedContentTransitionScope.SlideDirection.Start,
                animationSpec = tween(300)
            )
        },
        exitTransition = {
            slideOutOfContainer(
                AnimatedContentTransitionScope.SlideDirection.Start,
                animationSpec = tween(300)
            )
        },
        popEnterTransition = {
            slideIntoContainer(
                AnimatedContentTransitionScope.SlideDirection.End,
                animationSpec = tween(300)
            )
        },
        popExitTransition = {
            slideOutOfContainer(
                AnimatedContentTransitionScope.SlideDirection.End,
                animationSpec = tween(300)
            )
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
                onRecentsClick = {
                    navController.navigate(Screen.Recents.route)
                },
                onContinueListeningClick = {
                    navController.navigate(Screen.ContinueListening.route)
                },
                onListenLaterClick = {
                    navController.navigate(Screen.ListenLater.route)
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
            RecentsScreen(
                onBackClick = { navController.popBackStack() },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(Screen.ContinueListening.route) {
            ContinueListeningScreen(
                onBackClick = { navController.popBackStack() },
                onEpisodeClick = { episodeId ->
                    navController.navigate(Screen.EpisodeDetail.createRoute(episodeId))
                },
                onMiniPlayerClick = onMiniPlayerClick,
                playbackController = playbackController
            )
        }

        composable(Screen.ListenLater.route) {
            ListenLaterScreen(
                onBackClick = { navController.popBackStack() },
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
