package com.podcastclient.ui

import com.podcastclient.domain.model.Podcast
import com.podcastclient.ui.components.searchScore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SearchTest {
    private val podcast = Podcast(1, "feed", "Museen & Bücher", "Neue Kunst", null, "Julia", lastUpdated = null)

    @Test fun normalizationKeepsUmlautsAndCollapsesPunctuation() {
        assertEquals(0, podcast.searchScore("  museen -- bücher! "))
        assertEquals(0, podcast.searchScore(" "))
    }

    @Test fun matchesSupportingFieldsAndRejectsMissingWords() {
        assertEquals(60, podcast.searchScore("Julia"))
        assertEquals(100, podcast.searchScore("Neue Kunst"))
        assertNull(podcast.searchScore("Astronomie"))
    }
}
