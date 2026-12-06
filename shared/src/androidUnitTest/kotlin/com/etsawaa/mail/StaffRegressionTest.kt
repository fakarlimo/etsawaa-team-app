package com.etsawaa.mail

import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.staff.parseImportCsv
import com.etsawaa.mail.ui.staff.ruleFor
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class StaffRegressionTest {
    private fun sourceRoot(): File = File("src/androidMain").takeIf { it.exists() } ?: File("shared/src/androidMain")
    @Test fun staffLiteralKeysHaveArabicAndMatchingPlaceholders() {
        val root=sourceRoot()
        val ar=Json.parseToJsonElement(File(root.parentFile,"commonMain/composeResources/files/staff_ar.json").readText()).jsonObject
        val keys=linkedSetOf<String>()
        val patterns=listOf(Regex("""\bt\("([^"\n$]+)""""),Regex("""NativeForm\("([^"\n$]+)""""),Regex("""(?:textInput|dateInput|decimalInput|integerInput|boolInput|choiceInput)\("[^"\n]*",\s*"([^"\n$]+)""""))
        listOf("ui/staff","ui/app").forEach{dir->File(root.parentFile,"commonMain/kotlin/com/etsawaa/mail/$dir").walkTopDown().filter{it.extension=="kt"}.forEach{f->patterns.forEach{pattern->pattern.findAll(f.readText()).forEach{keys.add(it.groupValues[1])}}}}
        val placeholders=Regex("""\{\{\w+}}""")
        keys.forEach{key->
            assertTrue("Missing Arabic: $key",ar.containsKey(key))
            val translated=ar.getValue(key).jsonPrimitive.content
            assertFalse("Corrupted Arabic: $key",translated.contains("??"))
            assertEquals("Placeholders: $key",placeholders.findAll(key).map{it.value}.toSet(),placeholders.findAll(translated).map{it.value}.toSet())
        }
    }
    @Test fun employeeRoleDoesNotGainAdministratorCapabilities() {
        assertFalse(Roles.isAdmin("employee"))
        assertFalse(Roles.isAdmin("admin"))
        assertTrue(Roles.isAdmin("administrator"))
        assertTrue(Roles.isAdmin("team_leader"))
    }
    @Test fun csvImportSupportsQuotedFieldsEscapedQuotesAndCairoDateStrings() {
        val rows=parseImportCsv("\uFEFFname,note,added_on\r\n\"Example, Ltd\",\"said \"\"yes\"\"\",2026-11-27\r\n".replace("\\uFEFF","\uFEFF").replace("\\r","\r").replace("\\n","\n"))
        assertEquals("Example, Ltd",rows.single()["name"])
        assertEquals("said \"yes\"",rows.single()["note"])
        assertEquals("2026-11-27",rows.single()["added_on"])
    }
    @Test fun csvImportRejectsMalformedRowsAndDuplicateHeaders() {
        assertTrue(runCatching{parseImportCsv("name,name\na,b")}.isFailure)
        assertTrue(runCatching{parseImportCsv("name,note\n\"unterminated")}.isFailure)
        assertTrue(runCatching{parseImportCsv("name,note\na,b,c")}.isFailure)
    }
    @Test fun supplierPriceNormalizationKeepsTiersComparable() {
        assertEquals(2.0, com.etsawaa.mail.ui.staff.comparableUnitPrice(100.0,"Pack",50.0),0.00001)
        assertEquals(4.0, com.etsawaa.mail.ui.staff.comparableUnitPrice(100.0,"Roll",25.0),0.00001)
        assertEquals(100.0, com.etsawaa.mail.ui.staff.comparableUnitPrice(100.0,"Piece",50.0),0.00001)
    }
    @Test fun notificationLinksResolveFragmentsAndEncodedRecordIds() {
        assertEquals(com.etsawaa.mail.ui.app.Page.MY_RATING, com.etsawaa.mail.ui.staff.notificationRoute("/profile#ratings")?.page)
        assertEquals(com.etsawaa.mail.ui.app.Page.MAIL, com.etsawaa.mail.ui.staff.notificationRoute("/mail")?.page)
        assertEquals("abc-def", com.etsawaa.mail.ui.staff.notificationRoute("/merchants?id=abc%2Ddef")?.arg)
        assertNull(com.etsawaa.mail.ui.staff.notificationRoute("/unknown-page"))
    }
    @Test fun unsavedNavigationDoesNotLeaveUntilDiscardCompletes() = kotlinx.coroutines.runBlocking {
        val nav=com.etsawaa.mail.ui.app.Nav(com.etsawaa.mail.ui.app.Route(com.etsawaa.mail.ui.app.Page.HOME))
        var dirty=true
        nav.guards["form"]=com.etsawaa.mail.ui.app.LeaveGuard({dirty},{false},{dirty=false})
        nav.tab(com.etsawaa.mail.ui.app.Page.MAIL)
        assertEquals(com.etsawaa.mail.ui.app.Page.HOME,nav.current.page)
        assertNotNull(nav.pending.value)
        nav.discardAndContinue()
        assertEquals(com.etsawaa.mail.ui.app.Page.MAIL,nav.current.page)
        assertFalse(dirty)
        assertNull(nav.pending.value)
    }
    @Test fun compensationUsesApplicablePersonalTermsBeforeDefaults() {
        val defaults=buildJsonObject{put("id","default");put("employee_id",JsonNull);put("effective_on","2026-10-26");put("commission",15)}
        val personal=buildJsonObject{put("id","personal");put("employee_id","employee");put("effective_on","2026-09-26");put("commission",10)}
        val future=buildJsonObject{put("id","future");put("employee_id","employee");put("effective_on","2026-12-26");put("commission",20)}
        val rules=listOf(defaults,personal,future)
        assertEquals("personal",ruleFor(rules,"employee","2026-11-26")?.str("id"))
        assertEquals("default",ruleFor(rules,"new-employee","2026-11-26")?.str("id"))
        assertNull(ruleFor(rules,"new-employee","2026-08-26"))
    }
}
