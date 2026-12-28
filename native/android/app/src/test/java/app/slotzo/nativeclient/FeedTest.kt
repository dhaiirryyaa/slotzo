package app.slotzo.nativeclient

import app.slotzo.nativeclient.feed.Venue
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test

class FeedTest {
    @Test fun wireContractAndLocalSearch() {
        val venue = Json.decodeFromString<Venue>(
            """{"id":"123","name":"The Court","area":"South","sport":"Tennis","hourly_inr":450,"cover_path":null}"""
        )
        assertTrue(venue.matches(" TENNIS "))
        assertTrue(venue.matches("south"))
        assertFalse(venue.matches("cricket"))
        assertEquals(450, venue.hourlyInr)
    }
}
