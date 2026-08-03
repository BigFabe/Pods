package com.podcastclient.data.repository

import javax.inject.Inject
import javax.inject.Singleton

/**
 * Tracks when the last server sync completed so background callers can throttle redundant work.
 * In-memory by design: after a cold start we always allow one fresh sync, then throttle within
 * the running session.
 */
@Singleton
class SyncManager @Inject constructor() {

    private var lastSyncAtMillis: Long = 0L

    fun shouldSync(minIntervalMillis: Long = DEFAULT_MIN_INTERVAL_MILLIS): Boolean {
        val now = System.currentTimeMillis()
        if (lastSyncAtMillis == 0L) {
            return true
        }
        return (now - lastSyncAtMillis) >= minIntervalMillis
    }

    fun markSynced() {
        lastSyncAtMillis = System.currentTimeMillis()
    }

    companion object {
        const val DEFAULT_MIN_INTERVAL_MILLIS: Long = 5 * 60 * 1000L
    }
}