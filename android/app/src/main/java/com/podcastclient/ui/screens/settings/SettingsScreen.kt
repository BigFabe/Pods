package com.podcastclient.ui.screens.settings

import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import com.podcastclient.BuildConfig
import com.podcastclient.R
import com.podcastclient.data.repository.AppLanguage
import com.podcastclient.data.repository.AppearanceMode
import com.podcastclient.util.LogEntry
import com.podcastclient.util.LogLevel
import kotlinx.coroutines.delay

private const val MAX_DEVICE_NAME_LENGTH = 60

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    onBackClick: () -> Unit,
    viewModel: SettingsViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val logs by viewModel.logs.collectAsStateWithLifecycle()
    var editingUrl by remember { mutableStateOf(false) }
    var urlInput by remember { mutableStateOf("") }
    var languageMenuExpanded by remember { mutableStateOf(false) }
    var backgroundSyncIntervalMenuExpanded by remember { mutableStateOf(false) }
    val logListState = rememberLazyListState()
    val clipboardManager = LocalClipboardManager.current
    val languageSelectionEnabled = uiState.serverUrl.isNotBlank() && !uiState.isSavingAppLanguage
    val selectedLanguageLabel = when (uiState.appLanguage) {
        AppLanguage.DE -> stringResource(R.string.language_german)
        AppLanguage.EN -> stringResource(R.string.language_english)
    }

    LaunchedEffect(uiState.serverUrl) {
        urlInput = uiState.serverUrl
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.settings_title)) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.common_back))
                    }
                }
            )
        }
    ) { paddingValues ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .background(MaterialTheme.colorScheme.background),
            contentPadding = PaddingValues(bottom = 24.dp)
        ) {
            item { PreferenceSectionTitle(stringResource(R.string.settings_server)) }
            item {
                PreferenceTextFieldRow(
                    title = stringResource(R.string.setup_server_url),
                    summary = stringResource(R.string.settings_restart_required),
                    value = urlInput,
                    onValueChange = {
                        urlInput = it
                        editingUrl = true
                    },
                    placeholder = stringResource(R.string.setup_server_placeholder),
                    keyboardType = KeyboardType.Uri,
                    trailing = {
                        if (editingUrl && urlInput != uiState.serverUrl) {
                            IconButton(
                                onClick = {
                                    viewModel.updateServerUrl(urlInput)
                                    editingUrl = false
                                }
                            ) {
                                Icon(Icons.Default.Check, contentDescription = stringResource(R.string.common_save))
                            }
                        }
                    }
                )
            }

            item { PreferenceSectionTitle(stringResource(R.string.language_title)) }
            item {
                PreferenceRow(
                    title = selectedLanguageLabel,
                    summary = stringResource(R.string.language_copy),
                    enabled = languageSelectionEnabled,
                    trailing = {
                        Box {
                            IconButton(
                                onClick = { languageMenuExpanded = true },
                                enabled = languageSelectionEnabled
                            ) {
                                if (uiState.isSavingAppLanguage) {
                                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                } else {
                                    Icon(Icons.Default.ArrowDropDown, contentDescription = null)
                                }
                            }
                            DropdownMenu(
                                expanded = languageMenuExpanded,
                                onDismissRequest = { languageMenuExpanded = false }
                            ) {
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.language_german)) },
                                    onClick = {
                                        languageMenuExpanded = false
                                        viewModel.setAppLanguage(AppLanguage.DE)
                                    }
                                )
                                DropdownMenuItem(
                                    text = { Text(stringResource(R.string.language_english)) },
                                    onClick = {
                                        languageMenuExpanded = false
                                        viewModel.setAppLanguage(AppLanguage.EN)
                                    }
                                )
                            }
                        }
                    },
                    onClick = { languageMenuExpanded = true }
                )
                uiState.appLanguageError?.let { PreferenceError(it) }
            }

            item { PreferenceSectionTitle(stringResource(R.string.settings_this_device)) }
            item {
                PreferenceTextFieldRow(
                    title = stringResource(R.string.settings_device_name),
                    summary = stringResource(R.string.settings_this_device_copy),
                    value = uiState.deviceName,
                    onValueChange = {
                        if (it.length <= MAX_DEVICE_NAME_LENGTH) {
                            viewModel.updateDeviceNameInput(it)
                        }
                    },
                    placeholder = uiState.defaultDeviceName,
                    enabled = !uiState.isLoadingDeviceName && !uiState.isSavingDeviceName,
                    trailing = {
                        TextButton(
                            onClick = { viewModel.saveDeviceName() },
                            enabled = !uiState.isLoadingDeviceName && !uiState.isSavingDeviceName
                        ) {
                            Text(if (uiState.isSavingDeviceName) stringResource(R.string.common_saving) else stringResource(R.string.common_save))
                        }
                    }
                )
                uiState.deviceNameError?.let { PreferenceError(it) }
            }

            item { PreferenceSectionTitle(stringResource(R.string.settings_playback)) }
            item {
                PreferenceTextFieldRow(
                    title = stringResource(R.string.settings_default_playback_speed),
                    summary = "",
                    value = uiState.defaultPlaybackRate,
                    onValueChange = { viewModel.updateDefaultPlaybackRateInput(it) },
                    keyboardType = KeyboardType.Decimal,
                    suffix = "x",
                    enabled = !uiState.isLoadingPlaybackSettings && !uiState.isSavingPlaybackSettings,
                    trailing = {
                        TextButton(
                            onClick = { viewModel.saveDefaultPlaybackRate() },
                            enabled = !uiState.isLoadingPlaybackSettings
                                && !uiState.isSavingPlaybackSettings
                                && uiState.defaultPlaybackRate.toFloatOrNull() != uiState.savedDefaultPlaybackRate
                        ) {
                            Text(if (uiState.isSavingPlaybackSettings) stringResource(R.string.common_saving) else stringResource(R.string.common_save))
                        }
                    }
                )
                uiState.playbackSettingsError?.let { PreferenceError(it) }
            }

            item { PreferenceSectionTitle(stringResource(R.string.settings_appearance)) }
            item {
                PreferenceRow(
                    title = stringResource(R.string.settings_theme),
                    summary = stringResource(R.string.settings_theme_copy)
                )
                AppearanceModeOption(
                    title = stringResource(R.string.settings_theme_system),
                    selected = uiState.appearanceMode == AppearanceMode.SYSTEM,
                    onClick = { viewModel.setAppearanceMode(AppearanceMode.SYSTEM) }
                )
                AppearanceModeOption(
                    title = stringResource(R.string.settings_theme_light),
                    selected = uiState.appearanceMode == AppearanceMode.LIGHT,
                    onClick = { viewModel.setAppearanceMode(AppearanceMode.LIGHT) }
                )
                AppearanceModeOption(
                    title = stringResource(R.string.settings_theme_dark),
                    selected = uiState.appearanceMode == AppearanceMode.DARK,
                    onClick = { viewModel.setAppearanceMode(AppearanceMode.DARK) }
                )
            }

            item { PreferenceSectionTitle(stringResource(R.string.settings_data)) }
            item {
                PreferenceRow(
                    title = stringResource(R.string.settings_background_episode_sync),
                    summary = stringResource(R.string.settings_background_episode_sync_copy),
                    trailing = {
                        Switch(
                            checked = uiState.episodeBackgroundSyncSettings.enabled,
                            onCheckedChange = viewModel::setEpisodeBackgroundSyncEnabled
                        )
                    },
                    onClick = {
                        viewModel.setEpisodeBackgroundSyncEnabled(!uiState.episodeBackgroundSyncSettings.enabled)
                    }
                )
                PreferenceRow(
                    title = stringResource(R.string.settings_background_episode_sync_interval),
                    summary = backgroundSyncIntervalLabel(uiState.episodeBackgroundSyncSettings.intervalMinutes),
                    enabled = uiState.episodeBackgroundSyncSettings.enabled,
                    trailing = {
                        Box {
                            IconButton(
                                onClick = { backgroundSyncIntervalMenuExpanded = true },
                                enabled = uiState.episodeBackgroundSyncSettings.enabled
                            ) {
                                Icon(Icons.Default.ArrowDropDown, contentDescription = null)
                            }
                            DropdownMenu(
                                expanded = backgroundSyncIntervalMenuExpanded,
                                onDismissRequest = { backgroundSyncIntervalMenuExpanded = false }
                            ) {
                                backgroundSyncIntervalOptions().forEach { option ->
                                    DropdownMenuItem(
                                        text = { Text(option.label) },
                                        onClick = {
                                            backgroundSyncIntervalMenuExpanded = false
                                            viewModel.setEpisodeBackgroundSyncIntervalMinutes(option.minutes)
                                        }
                                    )
                                }
                            }
                        }
                    },
                    onClick = { backgroundSyncIntervalMenuExpanded = true }
                )
                PreferenceRow(
                    title = stringResource(R.string.settings_background_episode_sync_wifi_only),
                    summary = stringResource(R.string.settings_background_episode_sync_wifi_only_copy),
                    enabled = uiState.episodeBackgroundSyncSettings.enabled,
                    trailing = {
                        Switch(
                            checked = uiState.episodeBackgroundSyncSettings.unmeteredOnly,
                            enabled = uiState.episodeBackgroundSyncSettings.enabled,
                            onCheckedChange = viewModel::setEpisodeBackgroundSyncUnmeteredOnly
                        )
                    },
                    onClick = { viewModel.setEpisodeBackgroundSyncUnmeteredOnly(!uiState.episodeBackgroundSyncSettings.unmeteredOnly) }
                )
                PreferenceRow(
                    title = stringResource(R.string.settings_background_episode_sync_charging),
                    summary = stringResource(R.string.settings_background_episode_sync_charging_copy),
                    enabled = uiState.episodeBackgroundSyncSettings.enabled,
                    trailing = {
                        Switch(
                            checked = uiState.episodeBackgroundSyncSettings.requiresCharging,
                            enabled = uiState.episodeBackgroundSyncSettings.enabled,
                            onCheckedChange = viewModel::setEpisodeBackgroundSyncRequiresCharging
                        )
                    },
                    onClick = { viewModel.setEpisodeBackgroundSyncRequiresCharging(!uiState.episodeBackgroundSyncSettings.requiresCharging) }
                )
                PreferenceRow(
                    title = stringResource(R.string.settings_background_episode_sync_battery_not_low),
                    summary = stringResource(R.string.settings_background_episode_sync_battery_not_low_copy),
                    enabled = uiState.episodeBackgroundSyncSettings.enabled,
                    trailing = {
                        Switch(
                            checked = uiState.episodeBackgroundSyncSettings.requiresBatteryNotLow,
                            enabled = uiState.episodeBackgroundSyncSettings.enabled,
                            onCheckedChange = viewModel::setEpisodeBackgroundSyncRequiresBatteryNotLow
                        )
                    },
                    onClick = { viewModel.setEpisodeBackgroundSyncRequiresBatteryNotLow(!uiState.episodeBackgroundSyncSettings.requiresBatteryNotLow) }
                )
            }
            item {
                PreferenceRow(
                    title = stringResource(R.string.settings_full_sync),
                    summary = stringResource(R.string.settings_full_sync_copy),
                    leading = {
                        if (uiState.isSyncing) {
                            CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Default.Sync, contentDescription = null)
                        }
                    },
                    onClick = { if (!uiState.isSyncing) viewModel.performFullSync() }
                )
                if (uiState.syncSuccess) {
                    PreferenceSuccess(stringResource(R.string.settings_full_sync_success))
                    LaunchedEffect(Unit) {
                        delay(3000)
                        viewModel.clearSyncStatus()
                    }
                }
                uiState.syncError?.let { PreferenceError(stringResource(R.string.settings_full_sync_error, it)) }
            }

            item { PreferenceSectionTitle(stringResource(R.string.settings_about)) }
            item {
                PreferenceRow(
                    title = stringResource(R.string.app_name),
                    summary = stringResource(R.string.settings_version, BuildConfig.VERSION_NAME)
                )
            }

            item { PreferenceSectionTitle(stringResource(R.string.settings_debug)) }
            item {
                PreferenceRow(
                    title = stringResource(R.string.settings_app_logs),
                    summary = stringResource(R.string.settings_entries, logs.size),
                    trailing = {
                        Row {
                            if (logs.isNotEmpty()) {
                                IconButton(onClick = { viewModel.clearLogs() }) {
                                    Icon(
                                        Icons.Default.Delete,
                                        contentDescription = stringResource(R.string.settings_clear_logs),
                                        tint = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                            IconButton(onClick = { viewModel.toggleLogWindow() }) {
                                Icon(
                                    if (uiState.showLogWindow) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                                    contentDescription = stringResource(
                                        if (uiState.showLogWindow) R.string.settings_hide_logs else R.string.settings_show_logs
                                    )
                                )
                            }
                        }
                    },
                    onClick = { viewModel.toggleLogWindow() }
                )
            }

            if (uiState.showLogWindow) {
                item {
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(400.dp)
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        color = MaterialTheme.colorScheme.surfaceContainer,
                        shape = MaterialTheme.shapes.small
                    ) {
                        Column {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 8.dp, vertical = 4.dp),
                                horizontalArrangement = Arrangement.End
                            ) {
                                TextButton(
                                    onClick = {
                                        clipboardManager.setText(AnnotatedString(viewModel.getLogsAsString()))
                                    }
                                ) {
                                    Text(stringResource(R.string.settings_copy_all))
                                }
                            }
                            HorizontalDivider()
                            if (logs.isEmpty()) {
                                Box(
                                    modifier = Modifier.fillMaxSize(),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        text = stringResource(R.string.settings_no_logs_yet),
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            } else {
                                LazyColumn(
                                    state = logListState,
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .padding(8.dp),
                                    reverseLayout = true
                                ) {
                                    items(logs.reversed()) { entry ->
                                        LogEntryItem(entry)
                                        HorizontalDivider(thickness = 0.5.dp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PreferenceSectionTitle(title: String) {
    Text(
        text = title,
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 18.dp, bottom = 6.dp)
    )
}

@Composable
private fun PreferenceRow(
    title: String,
    summary: String? = null,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .clickable(enabled = enabled && onClick != null) { onClick?.invoke() }
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 8.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (leading != null) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .padding(end = 16.dp),
                    contentAlignment = Alignment.Center
                ) {
                    leading()
                }
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (enabled) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (!summary.isNullOrBlank()) {
                    Text(
                        text = summary,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            trailing?.invoke()
        }
        HorizontalDivider(modifier = Modifier.padding(start = if (leading == null) 16.dp else 72.dp))
    }
}

@Composable
private fun PreferenceTextFieldRow(
    title: String,
    summary: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String = "",
    keyboardType: KeyboardType = KeyboardType.Text,
    suffix: String? = null,
    enabled: Boolean = true,
    trailing: (@Composable () -> Unit)? = null
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 16.dp, vertical = 10.dp)
    ) {
        Text(text = title, style = MaterialTheme.typography.bodyLarge)
        if (summary.isNotBlank()) {
            Text(
                text = summary,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(8.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = value,
                onValueChange = onValueChange,
                modifier = Modifier.weight(1f),
                placeholder = if (placeholder.isNotBlank()) {
                    { Text(placeholder) }
                } else {
                    null
                },
                suffix = suffix?.let { { Text(it) } },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    keyboardType = keyboardType,
                    imeAction = ImeAction.Done
                ),
                enabled = enabled
            )
            trailing?.invoke()
        }
    }
    HorizontalDivider(modifier = Modifier.padding(start = 16.dp))
}

@Composable
private fun PreferenceError(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.error,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
    )
}

@Composable
private fun PreferenceSuccess(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
    )
}

@Composable
private fun AppearanceModeOption(
    title: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .selectable(
                selected = selected,
                onClick = onClick,
                role = Role.RadioButton
            )
            .padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        RadioButton(selected = selected, onClick = null)
        Spacer(modifier = Modifier.size(12.dp))
        Text(text = title, style = MaterialTheme.typography.bodyLarge)
    }
}

private data class BackgroundSyncIntervalOption(
    val minutes: Int,
    val label: String
)

@Composable
private fun backgroundSyncIntervalOptions(): List<BackgroundSyncIntervalOption> = listOf(
    BackgroundSyncIntervalOption(30, stringResource(R.string.settings_background_episode_sync_interval_30m)),
    BackgroundSyncIntervalOption(60, stringResource(R.string.settings_background_episode_sync_interval_1h)),
    BackgroundSyncIntervalOption(2 * 60, stringResource(R.string.settings_background_episode_sync_interval_2h)),
    BackgroundSyncIntervalOption(4 * 60, stringResource(R.string.settings_background_episode_sync_interval_4h)),
    BackgroundSyncIntervalOption(6 * 60, stringResource(R.string.settings_background_episode_sync_interval_6h)),
    BackgroundSyncIntervalOption(12 * 60, stringResource(R.string.settings_background_episode_sync_interval_12h)),
    BackgroundSyncIntervalOption(24 * 60, stringResource(R.string.settings_background_episode_sync_interval_24h))
)

@Composable
private fun backgroundSyncIntervalLabel(minutes: Int): String {
    return backgroundSyncIntervalOptions().firstOrNull { it.minutes == minutes }?.label
        ?: stringResource(R.string.settings_background_episode_sync_interval_12h)
}

@Composable
private fun LogEntryItem(entry: LogEntry) {
    val color = when (entry.level) {
        LogLevel.DEBUG -> MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
        LogLevel.INFO -> MaterialTheme.colorScheme.primary
        LogLevel.WARN -> MaterialTheme.colorScheme.tertiary
        LogLevel.ERROR -> MaterialTheme.colorScheme.error
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
    ) {
        Text(
            text = "${entry.formattedTime} ${entry.levelChar}/${entry.tag}:",
            style = MaterialTheme.typography.labelSmall.copy(
                fontFamily = FontFamily.Monospace,
                fontSize = 11.sp
            ),
            color = color
        )
        Text(
            text = entry.message,
            style = MaterialTheme.typography.bodySmall.copy(
                fontFamily = FontFamily.Monospace,
                fontSize = 12.sp
            ),
            color = MaterialTheme.colorScheme.onSurface
        )
        entry.throwable?.let { throwable ->
            Text(
                text = throwable.stackTraceToString(),
                style = MaterialTheme.typography.bodySmall.copy(
                    fontFamily = FontFamily.Monospace,
                    fontSize = 10.sp
                ),
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier
                    .padding(top = 2.dp)
                    .background(MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.1f))
                    .padding(4.dp)
            )
        }
    }
}
