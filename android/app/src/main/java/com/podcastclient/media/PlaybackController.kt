package com.podcastclient.media

import android.content.ComponentName
import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import com.podcastclient.data.repository.ProgressSyncService
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

data class PlaybackState(
    val isPlaying: Boolean = false,
    val currentEpisode: Episode? = null,
    val currentPositionMs: Long = 0,
    val durationMs: Long = 0,
    val playbackState: Int = Player.STATE_IDLE
) {
    val progress: Float
        get() = if (durationMs > 0) currentPositionMs.toFloat() / durationMs else 0f
}

@Singleton
class PlaybackController @Inject constructor(
    @ApplicationContext private val context: Context,
    private val progressRepository: ProgressRepository,
    private val progressSyncService: ProgressSyncService,
    private val podcastRepository: PodcastRepository,
    private val logger: AppLogger
) {
    private companion object {
        const val TAG = "PlaybackController"
    }
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var mediaController: MediaController? = null

    private val _playbackState = MutableStateFlow(PlaybackState())
    val playbackState: StateFlow<PlaybackState> = _playbackState.asStateFlow()

    private val _currentEpisode = MutableStateFlow<Episode?>(null)
    val currentEpisode: StateFlow<Episode?> = _currentEpisode.asStateFlow()

    private var positionUpdateRunnable: Runnable? = null
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    fun initialize() {
        val sessionToken = SessionToken(context, ComponentName(context, PlaybackService::class.java))
        controllerFuture = MediaController.Builder(context, sessionToken).buildAsync()

        controllerFuture?.addListener({
            mediaController = controllerFuture?.get()
            mediaController?.addListener(playerListener)
            startPositionUpdates()
        }, MoreExecutors.directExecutor())
    }

    fun release() {
        stopPositionUpdates()
        mediaController?.removeListener(playerListener)
        controllerFuture?.let { MediaController.releaseFuture(it) }
        mediaController = null
        controllerFuture = null
    }

    fun playEpisode(episode: Episode, startPositionMs: Long = 0) {
        _currentEpisode.value = episode
        progressSyncService.onPlaybackStarted()

        // Fetch latest progress - compare local, server, and UI-provided position
        scope.launch {
            // Get local progress first
            val localProgress = try {
                progressRepository.getProgress(episode.id)
            } catch (e: Exception) {
                logger.e(TAG, "Error getting local progress", e)
                null
            }
            val localPositionMs = ((localProgress?.currentTime ?: 0.0) * 1000).toLong()

            // Try to fetch from server (this also updates local DB if server is ahead)
            val serverProgress = try {
                progressRepository.fetchProgressFromServer(episode.id)
            } catch (e: Exception) {
                logger.e(TAG, "Error fetching server progress", e)
                null
            }
            val serverPositionMs = ((serverProgress?.currentTime ?: 0.0) * 1000).toLong()

            // Use the maximum of all three positions (UI, local, server)
            val actualStartPosition = maxOf(startPositionMs, localPositionMs, serverPositionMs)
            logger.d(TAG, "Playing episode ${episode.id}: UI=$startPositionMs, local=$localPositionMs, server=$serverPositionMs, actual=$actualStartPosition")

            val mediaMetadata = MediaMetadata.Builder()
                .setTitle(episode.title)
                .setArtist(episode.podcastTitle ?: "Unknown Podcast")
                .setArtworkUri(episode.displayImageUrl?.let { android.net.Uri.parse(it) })
                .build()

            // Use mediaId to pass the episode ID to the service for progress tracking
            val mediaItem = MediaItem.Builder()
                .setMediaId(episode.id.toString())
                .setUri(episode.audioUrl)
                .setMediaMetadata(mediaMetadata)
                .build()

            mediaController?.apply {
                // Set media item with initial position to avoid race condition
                // The second parameter is the start position in milliseconds
                setMediaItem(mediaItem, actualStartPosition)
                prepare()
                play()
            }
        }
    }

    fun play() {
        mediaController?.play()
    }

    fun pause() {
        mediaController?.pause()
    }

    fun togglePlayPause() {
        mediaController?.let {
            if (it.isPlaying) {
                it.pause()
            } else {
                it.play()
            }
        }
    }

    fun seekTo(positionMs: Long) {
        mediaController?.seekTo(positionMs)
    }

    fun seekForward(ms: Long = 30000) {
        mediaController?.let {
            val newPosition = (it.currentPosition + ms).coerceAtMost(it.duration)
            it.seekTo(newPosition)
        }
    }

    fun seekBackward(ms: Long = 10000) {
        mediaController?.let {
            val newPosition = (it.currentPosition - ms).coerceAtLeast(0)
            it.seekTo(newPosition)
        }
    }

    fun stop() {
        mediaController?.stop()
        _currentEpisode.value = null
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            updatePlaybackState()
            if (isPlaying) {
                progressSyncService.onPlaybackStarted()
            } else {
                progressSyncService.onPlaybackStopped()
            }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            updatePlaybackState()
        }

        override fun onMediaMetadataChanged(mediaMetadata: MediaMetadata) {
            updatePlaybackState()
        }

        override fun onMediaItemTransition(mediaItem: androidx.media3.common.MediaItem?, reason: Int) {
            // When media item changes (e.g., from Bluetooth resumption), load the episode
            val episodeId = mediaItem?.mediaId?.toIntOrNull()
            if (episodeId != null && _currentEpisode.value?.id != episodeId) {
                scope.launch {
                    try {
                        val episode = podcastRepository.getEpisode(episodeId)
                        if (episode != null) {
                            _currentEpisode.value = episode
                            logger.d(TAG, "Episode loaded from media item: ${episode.title}")
                        }
                    } catch (e: Exception) {
                        logger.e(TAG, "Error loading episode $episodeId", e)
                    }
                }
            }
            updatePlaybackState()
        }
    }

    private fun updatePlaybackState() {
        mediaController?.let { controller ->
            _playbackState.value = PlaybackState(
                isPlaying = controller.isPlaying,
                currentEpisode = _currentEpisode.value,
                currentPositionMs = controller.currentPosition,
                durationMs = controller.duration.coerceAtLeast(0),
                playbackState = controller.playbackState
            )
        }
    }

    private fun startPositionUpdates() {
        positionUpdateRunnable = object : Runnable {
            override fun run() {
                updatePlaybackState()
                handler.postDelayed(this, 1000)
            }
        }
        handler.post(positionUpdateRunnable!!)
    }

    private fun stopPositionUpdates() {
        positionUpdateRunnable?.let { handler.removeCallbacks(it) }
        positionUpdateRunnable = null
    }
}
