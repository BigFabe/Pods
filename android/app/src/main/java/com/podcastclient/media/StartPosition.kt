package com.podcastclient.media

internal fun resolveStartPosition(explicitMs: Long?, savedSeconds: Double?, completed: Boolean): Long {
    if (explicitMs != null) return explicitMs.coerceAtLeast(0)
    if (completed || savedSeconds == null || !savedSeconds.isFinite()) return 0
    return (savedSeconds * 1000).toLong().coerceAtLeast(0)
}
