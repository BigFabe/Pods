package com.podcastclient.data.local.dao

import com.podcastclient.data.local.entity.ProgressEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProgressDaoTest {
    private val old = ProgressEntity(1, 10.0, 100.0, false, "2026-09-05T12:00:00Z", true)
    private val newer = old.copy(currentTime = 20.0, lastUpdated = "2026-09-05T12:00:05Z")

    @Test fun lateAckDoesNotOverwriteNewLocalProgress() = runTest {
        val dao = MemoryDao()
        dao.upsert(newer)
        dao.reconcileUpload(old, old.copy(dirty = false))
        assertEquals(newer, dao.getById(1))
        assertTrue(dao.getById(1)!!.dirty)
        dao.reconcileUpload(newer, newer.copy(dirty = false))
        assertEquals(newer.copy(dirty = false), dao.getById(1))
    }

    @Test fun serverDeltaAndDeletionKeepUnsyncedRows() = runTest {
        val dao = MemoryDao()
        dao.upsert(newer)
        dao.applyServerProgress(old.copy(dirty = false))
        dao.applyServerDeletion(1, "2026-09-05T12:00:10Z")
        assertEquals(newer, dao.getById(1))
    }

    @Test fun newerServerProgressCanSeekBackwards() = runTest {
        val dao = MemoryDao()
        dao.upsert(old.copy(dirty = false))
        val rewound = newer.copy(currentTime = 2.0, dirty = false)
        dao.applyServerProgress(rewound)
        assertEquals(rewound, dao.getById(1))
        dao.applyServerProgress(old.copy(dirty = false))
        assertEquals(rewound, dao.getById(1))
    }

    @Test fun resetTimestampPreventsStaleDeltaResurrectionAndComparesOffsets() = runTest {
        val dao = MemoryDao()
        dao.upsert(old.copy(dirty = false))
        dao.applyServerDeletion(1, "2026-09-05T14:00:10+02:00")
        dao.applyServerProgress(newer.copy(dirty = false))
        assertEquals(0.0, dao.getById(1)!!.currentTime, 0.0)
        val replay = newer.copy(lastUpdated = "2026-09-05T12:00:20Z", dirty = false)
        dao.applyServerProgress(replay)
        assertEquals(replay, dao.getById(1))
    }

    @Test fun resetAckDoesNotOverwritePlaybackStartedDuringRequest() = runTest {
        val dao = MemoryDao()
        dao.upsert(newer)
        dao.reconcileUpload(old, newer.copy(currentTime = 0.0, dirty = false))
        assertEquals(newer, dao.getById(1))
    }
}

// Exercises the DAO transaction bodies; Room's transaction generation is checked by the release build.
internal class MemoryDao : ProgressDao {
    private val rows = mutableMapOf<Int, ProgressEntity>()
    override suspend fun upsert(progress: ProgressEntity) { rows[progress.episodeId] = progress }
    override suspend fun getById(episodeId: Int) = rows[episodeId]
    override fun observeById(episodeId: Int): Flow<ProgressEntity?> = flowOf(rows[episodeId])
    var dirtyReads = 0
    override suspend fun getDirty(): List<ProgressEntity> {
        dirtyReads++
        return rows.values.filter { it.dirty }
    }
    override suspend fun deleteByEpisodeId(episodeId: Int) { rows.remove(episodeId) }
    override suspend fun deleteByPodcast(podcastId: Int) { error("Not used by transaction-body tests") }
    override suspend fun clearAll() { rows.clear() }
}
