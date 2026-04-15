package com.podcastclient.media

import android.app.ForegroundServiceStartNotAllowedException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import android.view.KeyEvent

/**
 * Custom MediaButtonReceiver that ensures the PlaybackService is started
 * when media button events are received (e.g., from Bluetooth reconnection).
 *
 * This is crucial for the use case where:
 * 1. User is playing a podcast in the car
 * 2. User stops the car (BT disconnects, playback pauses)
 * 3. User starts the car again (BT reconnects)
 * 4. User presses play on the car stereo
 *
 * Without this receiver starting the service, the media button event
 * would be lost because the service might have been killed by the system.
 */
class MediaButtonReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "MediaButtonReceiver"
        private val RESUME_KEY_CODES = setOf(
            KeyEvent.KEYCODE_MEDIA_PLAY,
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
            KeyEvent.KEYCODE_HEADSETHOOK
        )
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MEDIA_BUTTON) {
            return
        }

        val keyEvent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
        }

        Log.d(TAG, "Received media button: keyCode=${keyEvent?.keyCode}, action=${keyEvent?.action}")

        // Only respond to key down events to avoid double-processing
        if (keyEvent?.action != KeyEvent.ACTION_DOWN) {
            return
        }

        if (keyEvent.keyCode !in RESUME_KEY_CODES) {
            return
        }

        // Start the PlaybackService with the media button intent
        // Media3's MediaSessionService handles foreground service automatically
        val serviceIntent = Intent(intent).apply {
            setClass(context, PlaybackService::class.java)
        }

        try {
            // Use startForegroundService - Media3 will handle the notification
            // when playback starts via onPlaybackResumption
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
            Log.d(TAG, "Started PlaybackService for media button handling")
        } catch (e: ForegroundServiceStartNotAllowedException) {
            Log.w(TAG, "Foreground service start not allowed for media button", e)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start PlaybackService", e)
        }
    }
}
