package com.podcastclient.data.remote.api

import com.podcastclient.data.remote.dto.DeviceNameResponse
import com.podcastclient.data.remote.dto.LanguageResponse
import com.podcastclient.data.remote.dto.PlaybackResponse
import com.podcastclient.data.remote.dto.UpdateDeviceNameRequest
import com.podcastclient.data.remote.dto.UpdateLanguageRequest
import com.podcastclient.data.remote.dto.UpdatePlaybackRequest
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PUT
import retrofit2.http.Query

/** Retrofit interface for the client-relevant subset of `api/settings`. */
interface SettingsApiService {

    @GET("api/settings/language")
    suspend fun getLanguage(): LanguageResponse

    @PUT("api/settings/language")
    suspend fun updateLanguage(@Body body: UpdateLanguageRequest): LanguageResponse

    @GET("api/settings/device-name")
    suspend fun getDeviceName(
        @Query("deviceId") deviceId: String,
        @Query("clientType") clientType: String = "android"
    ): DeviceNameResponse

    @PUT("api/settings/device-name")
    suspend fun updateDeviceName(@Body body: UpdateDeviceNameRequest): DeviceNameResponse

    @GET("api/settings/playback")
    suspend fun getPlayback(): PlaybackResponse

    @PUT("api/settings/playback")
    suspend fun updatePlayback(@Body body: UpdatePlaybackRequest): PlaybackResponse
}