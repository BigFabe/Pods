package com.podcastclient.ui.screens.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.podcastclient.data.repository.AppearanceMode
import com.podcastclient.util.LogEntry
import com.podcastclient.util.LogLevel

private const val MAX_DEVICE_NAME_LENGTH = 60

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    onBackClick: () -> Unit,
    viewModel: SettingsViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val logs by viewModel.logs.collectAsState()
    var editingUrl by remember { mutableStateOf(false) }
    var urlInput by remember { mutableStateOf("") }
    val scrollState = rememberScrollState()
    val logListState = rememberLazyListState()

    LaunchedEffect(uiState.serverUrl) {
        urlInput = uiState.serverUrl
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Settings") },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                }
            )
        }
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .padding(16.dp)
                .verticalScroll(scrollState)
        ) {
            // Server URL Section
            Text(
                text = "Server",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedTextField(
                value = urlInput,
                onValueChange = {
                    urlInput = it
                    editingUrl = true
                },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Server URL") },
                placeholder = { Text("http://192.168.1.100:3001") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Done
                ),
                trailingIcon = {
                    if (editingUrl && urlInput != uiState.serverUrl) {
                        IconButton(
                            onClick = {
                                viewModel.updateServerUrl(urlInput)
                                editingUrl = false
                            }
                        ) {
                            Icon(Icons.Default.Check, contentDescription = "Save")
                        }
                    }
                }
            )

            Text(
                text = "Changes will take effect after restarting the app",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp)
            )

            Spacer(modifier = Modifier.height(24.dp))

            // Device Section
            Text(
                text = "This Device",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "This name appears in connected devices and helps identify this phone faster.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedTextField(
                value = uiState.deviceName,
                onValueChange = {
                    if (it.length <= MAX_DEVICE_NAME_LENGTH) {
                        viewModel.updateDeviceNameInput(it)
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Device Name") },
                placeholder = { Text(uiState.defaultDeviceName) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Text,
                    imeAction = ImeAction.Done
                ),
                enabled = !uiState.isLoadingDeviceName && !uiState.isSavingDeviceName
            )

            Spacer(modifier = Modifier.height(8.dp))

            Button(
                onClick = { viewModel.saveDeviceName() },
                enabled = !uiState.isLoadingDeviceName && !uiState.isSavingDeviceName,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(if (uiState.isSavingDeviceName) "Saving..." else "Save")
            }

            val deviceNameError = uiState.deviceNameError
            if (deviceNameError != null) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = deviceNameError,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Playback Section
            Text(
                text = "Playback",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedTextField(
                value = uiState.defaultPlaybackRate,
                onValueChange = { viewModel.updateDefaultPlaybackRateInput(it) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Default Playback Speed") },
                suffix = { Text("x") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Decimal,
                    imeAction = ImeAction.Done
                ),
                enabled = !uiState.isLoadingPlaybackSettings && !uiState.isSavingPlaybackSettings
            )

            Spacer(modifier = Modifier.height(8.dp))

            Button(
                onClick = { viewModel.saveDefaultPlaybackRate() },
                enabled = !uiState.isLoadingPlaybackSettings
                    && !uiState.isSavingPlaybackSettings
                    && uiState.defaultPlaybackRate.toFloatOrNull() != uiState.savedDefaultPlaybackRate,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(if (uiState.isSavingPlaybackSettings) "Saving..." else "Save")
            }

            val playbackSettingsError = uiState.playbackSettingsError
            if (playbackSettingsError != null) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = playbackSettingsError,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Appearance Section
            Text(
                text = "Appearance",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(8.dp))

            Column(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = "Theme",
                    style = MaterialTheme.typography.bodyLarge
                )
                Text(
                    text = "Choose whether the app follows the system theme or always stays light or dark",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(12.dp))

                AppearanceModeOption(
                    title = "System",
                    selected = uiState.appearanceMode == AppearanceMode.SYSTEM,
                    onClick = { viewModel.setAppearanceMode(AppearanceMode.SYSTEM) }
                )
                AppearanceModeOption(
                    title = "Light",
                    selected = uiState.appearanceMode == AppearanceMode.LIGHT,
                    onClick = { viewModel.setAppearanceMode(AppearanceMode.LIGHT) }
                )
                AppearanceModeOption(
                    title = "Dark",
                    selected = uiState.appearanceMode == AppearanceMode.DARK,
                    onClick = { viewModel.setAppearanceMode(AppearanceMode.DARK) }
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Data Section
            Text(
                text = "Data",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(8.dp))

            // Full Sync Button
            Button(
                onClick = { viewModel.performFullSync() },
                modifier = Modifier.fillMaxWidth(),
                enabled = !uiState.isSyncing
            ) {
                if (uiState.isSyncing) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(16.dp),
                        strokeWidth = 2.dp,
                        color = MaterialTheme.colorScheme.onPrimary
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Syncing...")
                } else {
                    Icon(Icons.Default.Sync, contentDescription = null)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Full Sync with Server")
                }
            }

            Text(
                text = "Completely refresh all podcasts and episodes from server",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp)
            )

            // Sync Status Messages
            if (uiState.syncSuccess) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "✓ Full sync completed successfully",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(vertical = 4.dp)
                )
                LaunchedEffect(Unit) {
                    kotlinx.coroutines.delay(3000)
                    viewModel.clearSyncStatus()
                }
            }

            if (uiState.syncError != null) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "✗ Sync failed: ${uiState.syncError}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(vertical = 4.dp)
                )
            }

            Spacer(modifier = Modifier.height(24.dp))

            // About Section
            Text(
                text = "About",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "Podsi",
                style = MaterialTheme.typography.bodyLarge
            )
            Text(
                text = "Version 1.0.0",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(24.dp))

            // Debug Section
            Text(
                text = "Debug",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary
            )

            Spacer(modifier = Modifier.height(8.dp))

            // Log Window Toggle
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    Column {
                        Text(
                            text = "App Logs",
                            style = MaterialTheme.typography.bodyLarge
                        )
                        Text(
                            text = "${logs.size} entries",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                Row {
                    if (logs.isNotEmpty()) {
                        IconButton(onClick = { viewModel.clearLogs() }) {
                            Icon(
                                Icons.Default.Delete,
                                contentDescription = "Clear logs",
                                tint = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                    IconButton(onClick = { viewModel.toggleLogWindow() }) {
                        Icon(
                            if (uiState.showLogWindow) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                            contentDescription = if (uiState.showLogWindow) "Hide logs" else "Show logs"
                        )
                    }
                }
            }

            // Log Window Content
            if (uiState.showLogWindow) {
                Spacer(modifier = Modifier.height(8.dp))

                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(400.dp), // Increased height for better visibility
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    shape = MaterialTheme.shapes.small
                ) {
                    Column {
                        // Log Window Controls
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                            horizontalArrangement = Arrangement.End
                        ) {
                            val clipboardManager = androidx.compose.ui.platform.LocalClipboardManager.current
                            
                            TextButton(
                                onClick = {
                                    val logString = viewModel.getLogsAsString()
                                    clipboardManager.setText(androidx.compose.ui.text.AnnotatedString(logString))
                                    // Optional: Show toast or feedback
                                }
                            ) {
                                Text("Copy All")
                            }
                        }
                        
                        Divider(color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.2f))

                        if (logs.isEmpty()) {
                            Box(
                                modifier = Modifier.fillMaxSize(),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "No logs yet",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        } else {
                            androidx.compose.foundation.text.selection.SelectionContainer {
                                LazyColumn(
                                    state = logListState,
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .padding(8.dp),
                                    reverseLayout = true
                                ) {
                                    items(logs.reversed()) { entry ->
                                        LogEntryItem(entry)
                                        Divider(
                                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.1f),
                                            thickness = 0.5.dp
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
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
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        RadioButton(
            selected = selected,
            onClick = null
        )
        Spacer(modifier = Modifier.width(8.dp))
        Text(
            text = title,
            style = MaterialTheme.typography.bodyLarge
        )
    }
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
        // Metadata Line
        Row(
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(
                text = "${entry.formattedTime} ${entry.levelChar}/${entry.tag}:",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = FontFamily.Monospace,
                    fontSize = 11.sp 
                ),
                color = color,
                modifier = Modifier.padding(end = 4.dp)
            )
        }
        
        // Message Body (Wraps automatically)
        Text(
            text = entry.message,
            style = MaterialTheme.typography.bodySmall.copy(
                fontFamily = FontFamily.Monospace,
                fontSize = 12.sp
            ),
            color = MaterialTheme.colorScheme.onSurface,
            softWrap = true
        )

        // Stack Trace (if present)
        if (entry.throwable != null) {
            Text(
                text = entry.throwable.stackTraceToString(),
                style = MaterialTheme.typography.bodySmall.copy(
                    fontFamily = FontFamily.Monospace,
                    fontSize = 10.sp
                ),
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier
                    .padding(start = 8.dp, top = 2.dp)
                    .background(MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.1f))
                    .padding(4.dp),
                    softWrap = true
            )
        }
    }
}
