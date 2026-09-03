package com.podcastclient.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "podcasts")
data class PodcastEntity(
    @PrimaryKey @ColumnInfo(name = "id") val id: Int,
    @ColumnInfo(name = "feed_url") val feedUrl: String,
    @ColumnInfo(name = "title") val title: String,
    @ColumnInfo(name = "description") val description: String?,
    @ColumnInfo(name = "image_url") val imageUrl: String?,
    @ColumnInfo(name = "author") val author: String?,
    @ColumnInfo(name = "auto_add_listen_later", defaultValue = "0") val autoAddListenLater: Boolean = false,
    @ColumnInfo(name = "last_updated") val lastUpdated: String?
)