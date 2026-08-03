package com.podcastclient.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Append-only outbox of mutations that need to be replayed to the server once connectivity
 * is available (e.g. listen-later toggles queued while offline). Currently the live code paths
 * push mutations eagerly, but the table remains available for offline retry/forward-sync work.
 */
@Entity(tableName = "sync_outbox")
data class SyncOutboxEntity(
    @PrimaryKey(autoGenerate = true) @ColumnInfo(name = "id") val id: Int = 0,
    @ColumnInfo(name = "episode_id") val episodeId: Int,
    @ColumnInfo(name = "type") val type: String,
    @ColumnInfo(name = "payload") val payload: String?,
    @ColumnInfo(name = "created_at") val createdAt: String
)