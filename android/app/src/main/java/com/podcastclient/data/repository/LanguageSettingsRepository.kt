package com.podcastclient.data.repository

import com.podcastclient.data.remote.api.SettingsApiService
import com.podcastclient.data.remote.dto.UpdateLanguageRequest
import com.podcastclient.util.AppLogger
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class LanguageSettingsRepository @Inject constructor(
    private val api: SettingsApiService,
    private val settingsRepository: SettingsRepository,
    private val logger: AppLogger
) {
    private companion object {
        const val TAG = "LanguageSettingsRepository"
    }

    suspend fun refreshAppLanguage(): LanguageSettings {
        val response = api.getLanguage()
        val language = AppLanguage.fromCode(response.language)
        settingsRepository.cacheAppLanguage(language)
        return LanguageSettings(language)
    }

    suspend fun updateAppLanguage(language: AppLanguage): LanguageSettings {
        val response = api.updateLanguage(UpdateLanguageRequest(language.code))
        val resolved = AppLanguage.fromCode(response.language)
        settingsRepository.cacheAppLanguage(resolved)
        runCatching { refreshAppLanguage() }
            .onFailure { logger.w(TAG, "Background language refresh failed: ${it.message}") }
        return LanguageSettings(resolved)
    }
}