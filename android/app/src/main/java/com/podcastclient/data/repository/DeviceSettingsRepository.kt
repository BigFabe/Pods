package com.podcastclient.data.repository

import com.podcastclient.data.remote.api.SettingsApiService
import com.podcastclient.data.remote.dto.UpdateDeviceNameRequest
import com.podcastclient.util.AppLogger
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DeviceSettingsRepository @Inject constructor(
    private val api: SettingsApiService,
    private val settingsRepository: SettingsRepository,
    private val logger: AppLogger
) {
    private companion object {
        const val TAG = "DeviceSettingsRepository"
    }

    suspend fun getDeviceNameSettings(): DeviceNameSettings {
        val deviceId = settingsRepository.getOrCreateDeviceId()
        val response = api.getDeviceName(deviceId)
        return DeviceNameSettings(
            deviceName = response.deviceName,
            defaultDeviceName = response.defaultDeviceName,
            isCustom = response.isCustom
        )
    }

    suspend fun updateDeviceName(deviceName: String): DeviceNameSettings {
        val deviceId = settingsRepository.getOrCreateDeviceId()
        runCatching {
            api.updateDeviceName(
                UpdateDeviceNameRequest(
                    deviceId = deviceId,
                    clientType = "android",
                    deviceName = deviceName
                )
            )
        }.onFailure { logger.w(TAG, "Failed to update device name: ${it.message}") }
        return getDeviceNameSettings()
    }
}