package com.podcastclient.media

import android.app.PendingIntent
import android.content.Intent
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.SettableFuture
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.ui.MainActivity
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import javax.inject.Inject

@AndroidEntryPoint
class PlaybackService : MediaSessionService() {

    @Inject
    lateinit var progressRepository: ProgressRepository

    @Inject
    lateinit var settingsRepository: SettingsRepository

    @Inject
    lateinit var podcastRepository: PodcastRepository

    private var mediaSession: MediaSession? = null
    private var player: ExoPlayer? = null

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var progressSaveJob: Job? = null
    private var currentEpisodeId: Int? = null
    private var hasSuccessfullyStartedPlayback = false
    // Flag to prevent saving progress until initial seek is complete
    private var isInitializingPlayback = false
    private var pendingSeekPosition: Long = 0

    companion object {
        private const val TAG = "PlaybackService"
        private const val PROGRESS_SAVE_INTERVAL = 5000L // 5 seconds
        private const val COMPLETION_THRESHOLD = 0.95
        const val SESSION_COMMAND_SEEK_FORWARD = "SEEK_FORWARD_30"
        const val SESSION_COMMAND_SEEK_BACKWARD = "SEEK_BACKWARD_10"
    }

    @OptIn(UnstableApi::class)
    override fun onCreate() {
        super.onCreate()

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
                addListener(playerListener)
            }

        val sessionActivityPendingIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        mediaSession = MediaSession.Builder(this, player!!)
            .setSessionActivity(sessionActivityPendingIntent)
            .setCallback(mediaSessionCallback)
            .build()
    }

    private val mediaSessionCallback = object : MediaSession.Callback {
        override fun onConnect(
            session: MediaSession,
            controller: MediaSession.ControllerInfo
        ): MediaSession.ConnectionResult {
            Log.d(TAG, "onConnect from ${controller.packageName}")
            // Allow all controllers to connect and use all available commands
            val sessionCommands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon()
                .add(SessionCommand(SESSION_COMMAND_SEEK_FORWARD, android.os.Bundle.EMPTY))
                .add(SessionCommand(SESSION_COMMAND_SEEK_BACKWARD, android.os.Bundle.EMPTY))
                .build()

            return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(sessionCommands)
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
                    player?.let { it.seekTo(it.currentPosition + 30_000) }
                    SettableFuture.create<SessionResult>().apply { set(SessionResult(SessionResult.RESULT_SUCCESS)) }
                }
                SESSION_COMMAND_SEEK_BACKWARD -> {
                    player?.let { it.seekTo((it.currentPosition - 10_000).coerceAtLeast(0)) }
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

            serviceScope.launch(Dispatchers.IO) {
                try {
                    val episodeId = settingsRepository.getLastPlayedEpisodeIdSync()
                    val positionMs = settingsRepository.getLastPlayedPositionSync()

                    Log.d(TAG, "Resuming playback: episodeId=$episodeId, position=$positionMs")

                    if (episodeId != null) {
                        val episode = podcastRepository.getEpisode(episodeId)
                        if (episode != null) {
                            currentEpisodeId = episodeId
                            isInitializingPlayback = true

                            val mediaMetadata = MediaMetadata.Builder()
                                .setTitle(episode.title)
                                .setArtist(episode.podcastTitle ?: "Unknown Podcast")
                                .setArtworkUri(episode.displayImageUrl?.let { android.net.Uri.parse(it) })
                                .build()

                            val mediaItem = MediaItem.Builder()
                                .setMediaId(episode.id.toString())
                                .setUri(episode.audioUrl)
                                .setMediaMetadata(mediaMetadata)
                                .build()

                            future.set(
                                MediaSession.MediaItemsWithStartPosition(
                                    listOf(mediaItem),
                                    0,
                                    positionMs
                                )
                            )
                            return@launch
                        }
                    }

                    // No episode to resume - return empty
                    future.set(MediaSession.MediaItemsWithStartPosition(emptyList(), 0, 0))
                } catch (e: Exception) {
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
        mediaSession?.run {
            player.release()
            release()
            mediaSession = null
        }
        progressSaveJob?.cancel()
        serviceScope.cancel()
        super.onDestroy()
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (isPlaying) {
                hasSuccessfullyStartedPlayback = true
                startProgressSaving()
            } else {
                stopProgressSaving()
                // Only save progress if we actually started playing successfully
                if (hasSuccessfullyStartedPlayback) {
                    saveProgressNow()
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
                }
                Player.STATE_READY -> {
                    hasSuccessfullyStartedPlayback = true
                    // If still initializing, wait a bit for any pending seeks to complete
                    // This handles the case where seekTo() was called before prepare() completed
                    if (isInitializingPlayback) {
                        serviceScope.launch {
                            delay(500) // Give time for the seek to be processed
                            if (isInitializingPlayback) {
                                Log.d(TAG, "STATE_READY: Clearing initialization flag after delay")
                                isInitializingPlayback = false
                            }
                        }
                    }
                    checkCompletionThreshold()
                }
                Player.STATE_IDLE -> {
                    // Reset when player goes to idle (e.g., after error or stop)
                    hasSuccessfullyStartedPlayback = false
                }
                else -> {}
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            Log.e(TAG, "Playback error for episode $currentEpisodeId: ${error.message}")
            // Don't save progress on error - the episode didn't play successfully
            hasSuccessfullyStartedPlayback = false
            stopProgressSaving()
        }

        override fun onPositionDiscontinuity(
            oldPosition: Player.PositionInfo,
            newPosition: Player.PositionInfo,
            reason: Int
        ) {
            if (reason == Player.DISCONTINUITY_REASON_SEEK) {
                // If we were initializing and this is the initial seek, clear the flag
                if (isInitializingPlayback) {
                    Log.d(TAG, "Initial seek completed: position=${newPosition.positionMs}ms, clearing initialization flag")
                    isInitializingPlayback = false
                } else if (hasSuccessfullyStartedPlayback) {
                    // Only save progress for user-initiated seeks (not the initial seek)
                    saveProgressNow()
                }
            }
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            // Reset playback state when switching episodes
            hasSuccessfullyStartedPlayback = false
            // Mark as initializing - we'll clear this after the initial seek completes
            isInitializingPlayback = true
            // Extract episode ID from mediaId when media item changes
            currentEpisodeId = mediaItem?.mediaId?.toIntOrNull()
            Log.d(TAG, "Media item transition: episodeId=$currentEpisodeId, isInitializing=true")
        }
    }

    private fun startProgressSaving() {
        progressSaveJob?.cancel()
        progressSaveJob = serviceScope.launch {
            while (true) {
                delay(PROGRESS_SAVE_INTERVAL)
                saveProgressNow()
                checkCompletionThreshold()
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

        val currentTime = p.currentPosition.toDouble() / 1000.0
        val currentPositionMs = p.currentPosition
        val duration = p.duration.toDouble() / 1000.0

        if (duration <= 0) return

        val completed = forceCompleted ||
                (duration > 0 && currentTime / duration >= COMPLETION_THRESHOLD)

        serviceScope.launch {
            progressRepository.saveProgress(
                episodeId = episodeId,
                currentTime = currentTime,
                duration = duration,
                completed = completed
            )

            // Save last played episode for playback resumption (Bluetooth, Android Auto, etc.)
            settingsRepository.setLastPlayedEpisode(episodeId, currentPositionMs)
        }
    }

    private fun checkCompletionThreshold() {
        val p = player ?: return
        val duration = p.duration
        val position = p.currentPosition

        if (duration > 0 && position.toDouble() / duration >= COMPLETION_THRESHOLD) {
            saveProgressNow(forceCompleted = true)
        }
    }

    fun playEpisode(episode: Episode, startPosition: Long = 0) {
        currentEpisodeId = episode.id

        val mediaMetadata = MediaMetadata.Builder()
            .setTitle(episode.title)
            .setArtist(episode.podcastTitle ?: "Unknown Podcast")
            .setArtworkUri(episode.displayImageUrl?.let { android.net.Uri.parse(it) })
            .build()

        val mediaItem = MediaItem.Builder()
            .setUri(episode.audioUrl)
            .setMediaMetadata(mediaMetadata)
            .build()

        player?.apply {
            setMediaItem(mediaItem)
            prepare()
            seekTo(startPosition)
            play()
        }
    }
}
