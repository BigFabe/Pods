package com.podcastclient.media

import org.junit.Assert.assertEquals
import org.junit.Test

class StartPositionTest {
    @Test fun explicitTimestampWinsEvenForCompletedEpisodes() {
        assertEquals(42_000L, resolveStartPosition(42_000L, 915.0, true))
        assertEquals(0L, resolveStartPosition(0L, 5.0, false))
    }

    @Test fun resumePreservesFractionalSeconds() {
        assertEquals(12_750L, resolveStartPosition(null, 12.75, false))
    }

    @Test fun completedOrInvalidProgressStartsAtBeginning() {
        assertEquals(0L, resolveStartPosition(null, 920.0, true))
        assertEquals(0L, resolveStartPosition(null, null, false))
        assertEquals(0L, resolveStartPosition(null, -5.0, false))
        assertEquals(0L, resolveStartPosition(null, Double.NaN, false))
    }
}
