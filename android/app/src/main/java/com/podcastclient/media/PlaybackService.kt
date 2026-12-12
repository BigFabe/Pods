package com.podcastclient.media

import android.app.PendingIntent
import android.content.Intent
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.TrackSelectionParameters.AudioOffloadPreferences
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import com.podcastclient.R
import com.podcastclient.data.repository.PlaybackSettings
import com.podcastclient.data.repository.PlaybackSettingsRepository
import com.podcastclient.data.repository.ProgressSyncService
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.ui.MainActivity
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import java.util.UUID
import javax.inject.Inject

@AndroidEntryPoint
class PlaybackService : MediaSessionService() {

    @Inject
    lateinit var progressRepository: ProgressRepository

    @Inject
    lateinit var settingsRepository: SettingsRepository

    @Inject
    lateinit var playbackSettingsRepository: PlaybackSettingsRepository

    @Inject
    lateinit var podcastRepository: PodcastRepository

    @Inject
    lateinit var progressSyncService: ProgressSyncService

    private var mediaSession: MediaSession? = null
    private var player: ExoPlayer? = null
    private var sessionPlayer: Player? = null

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var progressSaveJob: Job? = null
    private var currentEpisodeId: Int? = null
    private var currentEpisodeAudioUrl: String? = null
    private var currentEpisodeTitle: String? = null
    private var currentEpisodePodcastTitle: String? = null
    private var currentEpisodeArtworkUrl: String? = null
    private var currentPlaybackSessionId: String? = null
    private var hasSuccessfullyStartedPlayback = false
    private var defaultPlaybackSpeed = 1.0f
    private var completionThresholdPercent = 95
    // Flag to prevent saving progress until initial seek is complete
    private var isInitializingPlayback = false
    private var pendingInitialPositionMs: Long? = null

    companion object {
        private const val TAG = "PlaybackService"
        private const val PROGRESS_SAVE_INTERVAL = 5000L // 5 seconds
        private const val DEFAULT_COMPLETION_THRESHOLD_PERCENT = 95
        private const val SEEK_FORWARD_MS = 30_000L
        private const val SEEK_BACKWARD_MS = 10_000L
        const val SESSION_COMMAND_SEEK_FORWARD = "SEEK_FORWARD_30"
        const val SESSION_COMMAND_SEEK_BACKWARD = "SEEK_BACKWARD_10"
        const val SESSION_COMMAND_SEEK_TO_POSITION = "SEEK_TO_POSITION"
        const val SESSION_COMMAND_ARG_POSITION_MS = "position_ms"
    }

    @OptIn(UnstableApi::class)
    override fun onCreate() {
        super.onCreate()

        defaultPlaybackSpeed = runCatching {
            runBlocking {
                playbackSettingsRepository.getCachedDefaultPlaybackRate()
            }
        }.getOrElse {
            Log.w(TAG, "Failed to read cached playback speed during startup, defaulting to 1.0x", it)
            1.0f
        }
        completionThresholdPercent = runCatching {
            runBlocking {
                playbackSettingsRepository.getCachedCompletionThresholdPercent()
            }
        }.getOrElse {
            Log.w(TAG, "Failed to read cached completion threshold during startup, defaulting to 95%", it)
            DEFAULT_COMPLETION_THRESHOLD_PERCENT
        }

        val audioAttributes = AudioAttributes.Builder()
            .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
            .setUsage(C.USAGE_MEDIA)
            .build()

        // Configure HTTP data source to follow redirects (including cross-protocol)
        val httpDataSourceFactory = DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(30_000)
            .setReadTimeoutMs(30_000)
            .setUserAgent("PodcastClient/1.0")

        val mediaSourceFactory = DefaultMediaSourceFactory(this)
            .setDataSourceFactory(httpDataSourceFactory)

        player = ExoPlayer.Builder(this)
            .setMediaSourceFactory(mediaSourceFactory)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .build()
            .apply {
                // Keep software decoding available on devices without variable-speed offload.
                trackSelectionParameters = trackSelectionParameters.buildUpon()
                    .setAudioOffloadPreferences(
                        AudioOffloadPreferences.Builder()
                            .setAudioOffloadMode(AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_ENABLED)
                            .setIsSpeedChangeSupportRequired(true)
                            .build()
                    ).build()
                setPlaybackSpeed(defaultPlaybackSpeed)
                addListener(playerListener)
            }

        sessionPlayer = ControllerAwarePlayer(player!!)

        serviceScope.launch {
            settingsRepository.defaultPlaybackRate.collectLatest { cachedDefaultPlaybackRate ->
                defaultPlaybackSpeed = cachedDefaultPlaybackRate
            }
        }

        serviceScope.launch {
            settingsRepository.completionThresholdPercent.collectLatest { cachedCompletionThresholdPercent ->
                completionThresholdPercent = cachedCompletionThresholdPercent
            }
        }

        serviceScope.launch(Dispatchers.IO) {
            val initialPlaybackSettings = runCatching {
                playbackSettingsRepository.getPlaybackSettings()
            }.getOrElse {
                Log.w(TAG, "Failed to load playback settings, using cached values", it)
                PlaybackSettings(
                    completionThresholdPercent = runCatching {
                        playbackSettingsRepository.getCachedCompletionThresholdPercent()
                    }.getOrElse { cacheError ->
                        Log.w(TAG, "Failed to read cached completion threshold, defaulting to 95%", cacheError)
                        DEFAULT_COMPLETION_THRESHOLD_PERCENT
                    },
                    defaultPlaybackRate = runCatching {
                        playbackSettingsRepository.getCachedDefaultPlaybackRate()
                    }.getOrElse { cacheError ->
                        Log.w(TAG, "Failed to read cached playback speed, defaulting to 1.0x", cacheError)
                        1.0f
                    }
                )
            }

            withContext(Dispatchers.Main) {
                defaultPlaybackSpeed = initialPlaybackSettings.defaultPlaybackRate
                completionThresholdPercent = initialPlaybackSettings.completionThresholdPercent
                player?.setPlaybackSpeed(initialPlaybackSettings.defaultPlaybackRate)
            }
        }

        val sessionActivityPendingIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        mediaSession = MediaSession.Builder(this, sessionPlayer!!)
            .setSessionActivity(sessionActivityPendingIntent)
            .setCallback(mediaSessionCallback)
            .build()
    }

    private val mediaSessionCallback = object : MediaSession.Callback {
        @OptIn(UnstableApi::class)
        override fun onConnect(
            session: MediaSession,
            controller: MediaSession.ControllerInfo
        ): MediaSession.ConnectionResult {
            Log.d(TAG, "onConnect from ${controller.packageName}")
            // Remove the standard seek command globally so Android's lockscreen/system
            // UI no longer advertises a scrubber. The app uses a custom seek command instead.
            val sessionCommands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon()
                .add(SessionCommand(SESSION_COMMAND_SEEK_FORWARD, android.os.Bundle.EMPTY))
                .add(SessionCommand(SESSION_COMMAND_SEEK_BACKWARD, android.os.Bundle.EMPTY))
                .add(SessionCommand(SESSION_COMMAND_SEEK_TO_POSITION, android.os.Bundle.EMPTY))
                .build()
            val playerCommands = MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS.buildUpon()
                .remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                .build()

            return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(sessionCommands)
                .setAvailablePlayerCommands(playerCommands)
                .build()
        }

        @OptIn(UnstableApi::class)
        override fun onCustomCommand(
            session: MediaSession,
            controller: MediaSession.ControllerInfo,
            customCommand: SessionCommand,
            args: android.os.Bundle
        ): ListenableFuture<SessionResult> {
            return when (customCommand.customAction) {
                SESSION_COMMAND_SEEK_FORWARD -> {
                    player?.let { it.seekTo((it.currentPosition + SEEK_FORWARD_MS).coerceAtMost(it.duration.takeIf { durationMs -> durationMs > 0 } ?: Long.MAX_VALUE)) }
                    SettableFuture.create<SessionResult>().apply { set(SessionResult(SessionResult.RESULT_SUCCESS)) }
                }
                SESSION_COMMAND_SEEK_BACKWARD -> {
                    player?.let { it.seekTo((it.currentPosition - SEEK_BACKWARD_MS).coerceAtLeast(0)) }
                    SettableFuture.create<SessionResult>().apply { set(SessionResult(SessionResult.RESULT_SUCCESS)) }
                }
                SESSION_COMMAND_SEEK_TO_POSITION -> {
                    val positionMs = args.getLong(SESSION_COMMAND_ARG_POSITION_MS, 0L).coerceAtLeast(0L)
                    player?.seekTo(positionMs)
                    SettableFuture.create<SessionResult>().apply { set(SessionResult(SessionResult.RESULT_SUCCESS)) }
                }
                else -> super.onCustomCommand(session, controller, customCommand, args)
            }
        }

        @OptIn(UnstableApi::class)
        override fun onPlaybackResumption(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
            Log.d(TAG, "onPlaybackResumption called from ${controller.packageName}")
            val future = SettableFuture.create<MediaSession.MediaItemsWithStartPosition>()
            player?.setPlaybackSpeed(defaultPlaybackSpeed)

            serviceScope.launch(Dispatchers.IO) {
                try {
                    val snapshot = settingsRepository.getLastPlayedSnapshotSync()
                    Log.d(TAG, "Resuming playback: snapshot=$snapshot")

                    if (snapshot != null) {
                        val episode = runCatching {
                            podcastRepository.getEpisode(snapshot.episodeId)
                        }.getOrNull()

                        val mediaItem = if (episode != null) {
                            updateCurrentEpisodeMetadata(
                                episodeId = episode.id,
                                audioUrl = episode.audioUrl,
                                title = episode.title,
                                podcastTitle = episode.podcastTitle,
                                artworkUrl = episode.displayImageUrl
                            )
                            createMediaItem(
                                episodeId = episode.id,
                                audioUrl = episode.audioUrl,
                                title = episode.title,
                                podcastTitle = episode.podcastTitle,
                                artworkUrl = episode.displayImageUrl
                            )
                        } else if (!snapshot.audioUrl.isNullOrBlank()) {
                            updateCurrentEpisodeMetadata(
                                episodeId = snapshot.episodeId,
                                audioUrl = snapshot.audioUrl,
                                title = snapshot.title,
                                podcastTitle = snapshot.podcastTitle,
                                artworkUrl = snapshot.artworkUrl
                            )
                            createMediaItem(
                                episodeId = snapshot.episodeId,
                                audioUrl = snapshot.audioUrl,
                                title = snapshot.title,
                                podcastTitle = snapshot.podcastTitle,
                                artworkUrl = snapshot.artworkUrl
                            )
                        } else {
                            null
                        }

                        if (mediaItem != null) {
                            isInitializingPlayback = true
                            pendingInitialPositionMs = snapshot.positionMs.coerceAtLeast(0L)
                            future.set(
                                MediaSession.MediaItemsWithStartPosition(
                                    listOf(mediaItem),
                                    0,
                                    snapshot.positionMs
                                )
                            )
                            return@launch
                        }
                    }

                    pendingInitialPositionMs = null
                    // No episode to resume - return empty
                    future.set(MediaSession.MediaItemsWithStartPosition(emptyList(), 0, 0))
                } catch (e: Exception) {
                    pendingInitialPositionMs = null
                    Log.e(TAG, "Error during playback resumption", e)
                    future.set(MediaSession.MediaItemsWithStartPosition(emptyList(), 0, 0))
                }
            }

            return future
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    override fun onDestroy() {
        progressSyncService.onPlaybackStopped()
        flushLastPlayedEpisodeSync()
        mediaSession?.run {
            player.release()
            release()
            mediaSession = null
        }
        progressSaveJob?.cancel()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        flushLastPlayedEpisodeSync()
        super.onTaskRemoved(rootIntent)
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (isPlaying) {
                hasSuccessfullyStartedPlayback = true
                startProgressSaving()
                progressSyncService.onPlaybackStarted()
            } else {
                stopProgressSaving()
                progressSyncService.onPlaybackStopped()
                // Only save progress if we actually started playing successfully
                if (player?.playbackState != Player.STATE_ENDED) {
                    if (hasSuccessfullyStartedPlayback) saveProgressNow()
                    else persistLastPlayedEpisodeAsync()
                }
            }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            when (playbackState) {
                Player.STATE_ENDED -> {
                    if (hasSuccessfullyStartedPlayback) {
                        saveProgressNow(forceCompleted = true)
                    }
                    hasSuccessfullyStartedPlayback = false
                    pendingInitialPositionMs = null
                }
                Player.STATE_READY -> {
                    // If still initializing, wait a bit for any pending seeks to complete.
                    // This handles the case where seekTo() was called before prepare() completed.
                    if (isInitializingPlayback) {
                        serviceScope.launch {
                            delay(500)
                            clearInitializationState("STATE_READY timeout")
                        }
                    }
                }
                Player.STATE_IDLE -> {
                    // Reset when player goes to idle (e.g., after error or stop)
                    hasSuccessfullyStartedPlayback = false
                    currentPlaybackSessionId = null
                    isInitializingPlayback = false
                    pendingInitialPositionMs = null
                }
                else -> {}
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            Log.e(TAG, "Playback error for episode $currentEpisodeId: ${error.message}")
            // Don't save progress on error - the episode didn't play successfully
            hasSuccessfullyStartedPlayback = false
            stopProgressSaving()
            progressSyncService.onPlaybackStopped()
        }

        override fun onPositionDiscontinuity(
            oldPosition: Player.PositionInfo,
            newPosition: Player.PositionInfo,
            reason: Int
        ) {
            if (reason == Player.DISCONTINUITY_REASON_SEEK) {
                // If we were initializing and this is the initial seek, clear the flag.
                if (isInitializingPlayback) {
                    clearInitializationState("Initial seek completed: position=${newPosition.positionMs}ms")
                } else if (hasSuccessfullyStartedPlayback) {
                    // Only save progress for user-initiated seeks (not the initial seek).
                    saveProgressNow()
                }
            }
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            // Reset playback state when switching episodes.
            hasSuccessfullyStartedPlayback = false
            // Mark as initializing only when a new item still needs its initial seek.
            isInitializingPlayback = mediaItem != null
            if (mediaItem == null) {
                pendingInitialPositionMs = null
            }
            updateCurrentEpisodeMetadata(mediaItem)
            Log.d(TAG, "Media item transition: episodeId=$currentEpisodeId, isInitializing=$isInitializingPlayback, pendingStart=$pendingInitialPositionMs")
        }

        override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
            // Manual speed changes should not overwrite the server-wide default.
        }
    }

    private fun startProgressSaving() {
        progressSaveJob?.cancel()
        progressSaveJob = serviceScope.launch {
            while (true) {
                delay(PROGRESS_SAVE_INTERVAL)
                saveProgressNow()
            }
        }
    }

    private fun stopProgressSaving() {
        progressSaveJob?.cancel()
        progressSaveJob = null
    }

    private fun saveProgressNow(forceCompleted: Boolean = false) {
        // Don't save progress while we're still initializing playback (waiting for initial seek)
        if (isInitializingPlayback) {
            Log.d(TAG, "Skipping progress save - still initializing playback")
            return
        }

        val episodeId = currentEpisodeId ?: return
        val p = player ?: return

        val currentPositionMs = p.currentPosition
        val currentTime = currentPositionMs / 1000.0
        val duration = p.duration.toDouble() / 1000.0

        // Capture the resumption snapshot before a slow upload can outlive the episode.
        persistLastPlayedEpisodeAsync(currentPositionMs)
        if (duration <= 0) return

        val completed = forceCompleted || isCompletionThresholdReached(currentTime, duration)

        val sessionId = currentPlaybackSessionId
        serviceScope.launch {
            progressRepository.saveProgress(
                episodeId = episodeId,
                currentTime = currentTime,
                duration = duration,
                completed = completed,
                playbackSessionId = sessionId
            )
        }
    }

    private fun isCompletionThresholdReached(currentPosition: Double, duration: Double): Boolean {
        if (duration <= 0) return false
        if (currentPosition >= duration) return true
        return currentPosition / duration >= completionThresholdPercent / 100.0
    }

    private fun clearInitializationState(reason: String) {
        if (!isInitializingPlayback) return
        Log.d(TAG, "$reason, clearing initialization flag")
        isInitializingPlayback = false
        pendingInitialPositionMs = null
    }

    fun playEpisode(episode: Episode, startPosition: Long = 0) {
        currentPlaybackSessionId = UUID.randomUUID().toString()
        pendingInitialPositionMs = startPosition.coerceAtLeast(0L)
        updateCurrentEpisodeMetadata(
            episodeId = episode.id,
            audioUrl = episode.audioUrl,
            title = episode.title,
            podcastTitle = episode.podcastTitle,
            artworkUrl = episode.displayImageUrl
        )

        val mediaItem = createMediaItem(
            episodeId = episode.id,
            audioUrl = episode.audioUrl,
            title = episode.title,
            podcastTitle = episode.podcastTitle,
            artworkUrl = episode.displayImageUrl
        )

        player?.apply {
            setPlaybackSpeed(defaultPlaybackSpeed)
            setMediaItem(mediaItem)
            prepare()
            seekTo(startPosition)
            play()
        }

        persistLastPlayedEpisodeAsync(startPosition)
    }

    private fun createMediaItem(
        episodeId: Int,
        audioUrl: String,
        title: String?,
        podcastTitle: String?,
        artworkUrl: String?
    ): MediaItem {
        val mediaMetadata = MediaMetadata.Builder()
            .setTitle(title ?: getString(R.string.media_unknown_episode))
            .setArtist(podcastTitle ?: getString(R.string.media_unknown_podcast))
            .setArtworkUri(artworkUrl?.let { android.net.Uri.parse(it) })
            .build()

        return MediaItem.Builder()
            .setMediaId(episodeId.toString())
            .setUri(audioUrl)
            .setMediaMetadata(mediaMetadata)
            .build()
    }

    private fun updateCurrentEpisodeMetadata(
        episodeId: Int,
        audioUrl: String?,
        title: String?,
        podcastTitle: String?,
        artworkUrl: String?
    ) {
        if (currentEpisodeId != episodeId || currentPlaybackSessionId == null) {
            currentPlaybackSessionId = UUID.randomUUID().toString()
        }
        currentEpisodeId = episodeId
        currentEpisodeAudioUrl = audioUrl
        currentEpisodeTitle = title
        currentEpisodePodcastTitle = podcastTitle
        currentEpisodeArtworkUrl = artworkUrl
    }

    private fun updateCurrentEpisodeMetadata(mediaItem: MediaItem?) {
        val nextEpisodeId = mediaItem?.mediaId?.toIntOrNull()
        if (nextEpisodeId == null) {
            currentPlaybackSessionId = null
        } else if (currentEpisodeId != nextEpisodeId || currentPlaybackSessionId == null) {
            currentPlaybackSessionId = UUID.randomUUID().toString()
        }
        currentEpisodeId = nextEpisodeId
        currentEpisodeAudioUrl = mediaItem?.localConfiguration?.uri?.toString()
        currentEpisodeTitle = mediaItem?.mediaMetadata?.title?.toString()
        currentEpisodePodcastTitle = mediaItem?.mediaMetadata?.artist?.toString()
        currentEpisodeArtworkUrl = mediaItem?.mediaMetadata?.artworkUri?.toString()
    }

    private fun persistLastPlayedEpisodeAsync(positionMs: Long? = null) {
        val resolvedPosition = resolveLastPlayedPosition(positionMs) ?: return
        serviceScope.launch(Dispatchers.Main.immediate) {
            persistLastPlayedEpisode(resolvedPosition)
        }
    }

    private fun shouldDisableExternalScrubbing(controller: MediaSession.ControllerInfo): Boolean {
        return controller.packageName != packageName
    }

    @OptIn(UnstableApi::class)
    private inner class ControllerAwarePlayer(player: Player) : ForwardingPlayer(player) {
        private fun currentRequestController(): MediaSession.ControllerInfo? {
            return mediaSession?.controllerForCurrentRequest
        }

        override fun getAvailableCommands(): Player.Commands {
            return super.getAvailableCommands().buildUpon()
                .remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                .build()
        }

        override fun seekTo(positionMs: Long) {
            if (currentRequestController()?.let(::shouldDisableExternalScrubbing) == true) {
                currentRequestController()?.let {
                    Log.d(TAG, "Blocked external seekTo from ${it.packageName}")
                }
                return
            }
            super.seekTo(positionMs)
        }

        override fun seekTo(mediaItemIndex: Int, positionMs: Long) {
            if (currentRequestController()?.let(::shouldDisableExternalScrubbing) == true) {
                currentRequestController()?.let {
                    Log.d(TAG, "Blocked external indexed seekTo from ${it.packageName}")
                }
                return
            }
            super.seekTo(mediaItemIndex, positionMs)
        }

        override fun seekBack() {
            seekBy(-SEEK_BACKWARD_MS)
        }

        override fun seekForward() {
            seekBy(SEEK_FORWARD_MS)
        }

        override fun seekToPrevious() {
            seekBy(-SEEK_BACKWARD_MS)
        }

        override fun seekToPreviousMediaItem() {
            seekBy(-SEEK_BACKWARD_MS)
        }

        override fun seekToNext() {
            seekBy(SEEK_FORWARD_MS)
        }

        override fun seekToNextMediaItem() {
            seekBy(SEEK_FORWARD_MS)
        }

        private fun seekBy(deltaMs: Long) {
            val duration = duration.takeIf { it > 0 } ?: Long.MAX_VALUE
            val targetPositionMs = (currentPosition + deltaMs)
                .coerceAtLeast(0L)
                .coerceAtMost(duration)
            super.seekTo(targetPositionMs)
        }
    }

    private suspend fun persistLastPlayedEpisode(positionMs: Long) {
        val episodeId = currentEpisodeId ?: return
        settingsRepository.setLastPlayedEpisode(
            episodeId = episodeId,
            positionMs = positionMs.coerceAtLeast(0L),
            audioUrl = currentEpisodeAudioUrl,
            title = currentEpisodeTitle,
            podcastTitle = currentEpisodePodcastTitle,
            artworkUrl = currentEpisodeArtworkUrl
        )
    }

    private fun resolveLastPlayedPosition(positionMs: Long? = null): Long? {
        return when {
            positionMs != null -> positionMs.coerceAtLeast(0L)
            isInitializingPlayback -> pendingInitialPositionMs?.coerceAtLeast(0L)
            else -> player?.currentPosition?.coerceAtLeast(0L)
        }
    }

    private fun flushLastPlayedEpisodeSync() {
        val positionMs = resolveLastPlayedPosition() ?: return
        runCatching {
            runBlocking {
                withContext(Dispatchers.IO + NonCancellable) {
                    persistLastPlayedEpisode(positionMs)
                }
            }
        }.onFailure {
            Log.w(TAG, "Failed to flush last played episode", it)
        }
    }
}
