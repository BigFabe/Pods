package com.podcastclient.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.emptyPreferences
import com.podcastclient.data.local.dao.MemoryDao
import com.podcastclient.data.remote.api.ProgressApiService
import com.podcastclient.data.remote.dto.ProgressMutationAck
import com.podcastclient.data.remote.dto.SaveProgressRequest
import com.podcastclient.data.repository.ProgressRepositoryImpl
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.util.AppLogger
import com.podcastclient.util.whileObserved
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class EnergyTest {
    private val settings = SettingsRepository(object : DataStore<Preferences> {
        override val data = MutableStateFlow(emptyPreferences())
        override suspend fun updateData(transform: suspend (Preferences) -> Preferences): Preferences {
            data.value = transform(data.value)
            return data.value
        }
    })

    @Test fun positionWritesDoNotRescheduleWork() = runTest {
        val intervals = mutableListOf<Int>()
        backgroundScope.launch {
            settings.episodeBackgroundSyncSettings.collect { intervals.add(it.intervalMinutes) }
        }
        runCurrent()
        repeat(12) {
            settings.setLastPlayedEpisode(3, it * 5000L, "audio", "title", null, null)
            runCurrent()
        }
        assertEquals(listOf(60), intervals)
        settings.setEpisodeBackgroundSyncIntervalMinutes(120)
        runCurrent()
        assertEquals(listOf(60, 120), intervals)
    }

    @Test fun observersOnlyRunWhileVisibleAndShareOneSubscription() = runTest {
        val state = MutableStateFlow(0)
        var active = 0
        state.whileObserved(backgroundScope) {
            active++
            try { awaitCancellation() } finally { active-- }
        }
        runCurrent()
        assertEquals(0, active)
        val first = backgroundScope.launch { state.collect {} }
        val second = backgroundScope.launch { state.collect {} }
        runCurrent()
        assertEquals(1, active)
        first.cancelAndJoin()
        runCurrent()
        assertEquals(1, active)
        second.cancelAndJoin()
        runCurrent()
        assertEquals(0, active)
        backgroundScope.launch { state.collect {} }
        runCurrent()
        assertEquals(1, active)
    }

    @Test fun interruptedUploadRetriesOnceAndCleanChecksAvoidRoom() = runTest {
        val dao = MemoryDao()
        val started = CompletableDeferred<Unit>()
        var attempts = 0
        val api = object : ProgressApiService {
            override suspend fun saveProgress(body: SaveProgressRequest): ProgressMutationAck {
                if (++attempts == 1) {
                    started.complete(Unit)
                    awaitCancellation()
                }
                return ProgressMutationAck(episodeId = body.episodeId, currentTime = body.currentTime, duration = body.duration)
            }
            override suspend fun getProgress(episodeId: Int) = null
            override suspend fun resetProgress(episodeId: Int, clientMutationId: String?, clientUpdatedAt: String?) =
                error("Unexpected reset")
        }
        val repository = ProgressRepositoryImpl(dao, api, settings, AppLogger())
        val upload = launch { repository.saveProgress(7, 45.0, 60.0) }
        started.await()
        repository.syncUnsyncedProgress()
        assertEquals(1, attempts)
        upload.cancelAndJoin()
        assertTrue(repository.needsRetry.value)
        repository.syncUnsyncedProgress()
        assertEquals(2, attempts)
        assertFalse(repository.needsRetry.value)
        assertFalse(dao.getById(7)!!.dirty)
        val reads = dao.dirtyReads
        repeat(100) { repository.syncUnsyncedProgress() }
        assertEquals(reads, dao.dirtyReads)
    }
}
