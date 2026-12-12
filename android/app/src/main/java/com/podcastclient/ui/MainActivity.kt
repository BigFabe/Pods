package com.podcastclient.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.core.content.ContextCompat
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import androidx.navigation.compose.rememberNavController
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.podcastclient.data.repository.AppearanceMode
import com.podcastclient.data.repository.EpisodeBackgroundSyncSettings
import com.podcastclient.data.repository.EpisodeSyncWorker
import com.podcastclient.data.repository.LanguageSettingsRepository
import com.podcastclient.data.repository.ProgressSyncService
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.navigation.NavGraph
import com.podcastclient.ui.navigation.Screen
import com.podcastclient.ui.theme.PodcastClientTheme
import dagger.hilt.android.AndroidEntryPoint
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch

@AndroidEntryPoint
class MainActivity : AppCompatActivity() {

    @Inject
    lateinit var playbackController: PlaybackController

    @Inject
    lateinit var settingsRepository: SettingsRepository

    @Inject
    lateinit var progressSyncService: ProgressSyncService

    @Inject
    lateinit var languageSettingsRepository: LanguageSettingsRepository

    private val requestPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        requestNotificationPermission()

        playbackController.initialize()

        observeEpisodeSyncSettings()

        lifecycleScope.launch {
            val serverUrl = settingsRepository.serverUrl.first()
            if (serverUrl.isNotBlank()) {
                runCatching { languageSettingsRepository.refreshAppLanguage() }
            }
        }

        // Start/stop progress sync based on lifecycle
        lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                progressSyncService.start()
            }

            override fun onStop(owner: LifecycleOwner) {
                progressSyncService.stop()
            }
        })

        setContent {
            val cachedLanguage by settingsRepository.appLanguage.collectAsState(initial = null)
            val appearanceMode by settingsRepository.appearanceMode.collectAsState(initial = null)
            val setupCompleted by settingsRepository.setupCompleted.collectAsState(initial = null)
            val appLanguage = cachedLanguage ?: return@setContent
            val configured = setupCompleted ?: return@setContent

            LaunchedEffect(appLanguage) {
                AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(appLanguage.code))
            }

            val darkTheme = when (appearanceMode ?: return@setContent) {
                AppearanceMode.SYSTEM -> isSystemInDarkTheme()
                AppearanceMode.LIGHT -> false
                AppearanceMode.DARK -> true
            }

            PodcastClientTheme(darkTheme = darkTheme) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    val navController = rememberNavController()
                    val startDestination = remember {
                        if (configured) Screen.Home.route else Screen.Setup.route
                    }

                    NavGraph(
                        navController = navController,
                        startDestination = startDestination,
                        playbackController = playbackController,
                        onMiniPlayerClick = {
                            navController.navigate(Screen.Player.route)
                        }
                    )
                }
            }
        }
    }

    private fun observeEpisodeSyncSettings() {
        lifecycleScope.launch {
            combine(settingsRepository.setupCompleted, settingsRepository.episodeBackgroundSyncSettings) { ready, settings ->
                if (ready) settings else settings.copy(enabled = false)
            }.distinctUntilChanged().collect(::scheduleEpisodeSync)
        }
    }

    private fun scheduleEpisodeSync(settings: EpisodeBackgroundSyncSettings) {
        val workManager = WorkManager.getInstance(applicationContext)
        if (!settings.enabled) {
            workManager.cancelUniqueWork(EpisodeSyncWorker.WORK_NAME)
            return
        }

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(if (settings.unmeteredOnly) NetworkType.UNMETERED else NetworkType.CONNECTED)
            .setRequiresBatteryNotLow(settings.requiresBatteryNotLow)
            .setRequiresCharging(settings.requiresCharging)
            .build()

        val intervalMinutes = settings.intervalMinutes.coerceAtLeast(15).toLong()
        val syncRequest = PeriodicWorkRequestBuilder<EpisodeSyncWorker>(intervalMinutes, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()

        workManager.enqueueUniquePeriodicWork(
            EpisodeSyncWorker.WORK_NAME,
            ExistingPeriodicWorkPolicy.UPDATE,
            syncRequest
        )
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            when {
                ContextCompat.checkSelfPermission(
                    this,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED -> {
                    // Permission granted
                }
                else -> {
                    requestPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
        }
    }
}
