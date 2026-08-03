package com.podcastclient.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "listen_later")
data class ListenLaterEntity(
    @PrimaryKey @ColumnInfo(name = "episode_id") val episodeId: Int,
    @ColumnInfo(name = "added_at") val addedAt: String?
)