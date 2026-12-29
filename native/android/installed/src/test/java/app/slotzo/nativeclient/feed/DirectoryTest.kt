package app.slotzo.nativeclient.feed

import org.junit.Assert.*
import org.junit.Test

class DirectoryTest {
    private val id = "4ff698ed-8158-4579-bbe3-a60a706cc25d"

    @Test fun liveContract() {
        val page = directoryPage("""[{"name":"Court","id":"$id","area":"North","sport":"Tennis","photos":["$id"],"price":570,"published":true,"info":{}}]""")
        assertEquals(570, page.single().hourlyInr)
        assertTrue(page.single().matches("NORTH"))
        assertEquals("https://slotzo.in/api/venues?view=photo&venue=$id&photo=$id",page.single().coverPath)
        assertTrue(directoryPage("[]").isEmpty())
    }

    @Test(expected = IllegalArgumentException::class)
    fun invalidId() {
        directoryPage("""[{"id":"wrong","name":"Court","sport":"Tennis","area":"North","price":500}]""")
    }
}
