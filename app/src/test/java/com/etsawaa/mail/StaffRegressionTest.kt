package com.etsawaa.mail

import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.staff.parseImportCsv
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class StaffRegressionTest {
    private fun sourceRoot(): File = File("src/main").takeIf { it.exists() } ?: File("app/src/main")
    @Test fun staffLiteralKeysHaveArabicAndMatchingPlaceholders() {
        val root=sourceRoot()
        val ar=Json.parseToJsonElement(File(root,"assets/staff_ar.json").readText()).jsonObject
        val keys=linkedSetOf<String>()
        val patterns=listOf(Regex("""\bt\("([^"\n$]+)""""),Regex("""NativeForm\("([^"\n$]+)""""),Regex("""(?:textInput|dateInput|decimalInput|integerInput|boolInput|choiceInput)\("[^"\n]*",\s*"([^"\n$]+)""""))
        listOf("ui/staff","ui/app").forEach{dir->File(root,"java/com/etsawaa/mail/$dir").walkTopDown().filter{it.extension=="kt"}.forEach{f->patterns.forEach{pattern->pattern.findAll(f.readText()).forEach{keys.add(it.groupValues[1])}}}}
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
}
