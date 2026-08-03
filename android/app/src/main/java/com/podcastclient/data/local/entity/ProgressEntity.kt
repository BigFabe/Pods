package com.podcastclient.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "progress")
data class ProgressEntity(
    @PrimaryKey @ColumnInfo(name = "episode_id") val episodeId: Int,
    @ColumnInfo(name = "current_time") val currentTime: Double,
    @ColumnInfo(name = "duration") val duration: Double,
    @ColumnInfo(name = "completed") val completed: Boolean,
    @ColumnInfo(name = "last_updated") val lastUpdated: String?,
    /** True when the local row has not yet been acknowledged by the server. */
    @ColumnInfo(name = "dirty") val dirty: Boolean
)