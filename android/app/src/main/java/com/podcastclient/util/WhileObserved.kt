package com.podcastclient.util

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** Keep cached rows, but release Room observers when a tab or the app is hidden. */
internal fun MutableStateFlow<*>.whileObserved(scope: CoroutineScope, observe: suspend () -> Unit) {
    scope.launch {
        subscriptionCount.map { it > 0 }.distinctUntilChanged().collectLatest { visible ->
            if (visible) observe()
        }
    }
}
