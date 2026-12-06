package com.etsawaa.mail

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class I18nStringsParityTest {

    private val placeholderRegex = Regex("%(\\d+\\$)?[sd]")

    private fun resolveResFile(relPath: String): File {
        val direct = File("src/androidMain/res/$relPath")
        if (direct.exists()) return direct
        val fromRoot = File("shared/src/androidMain/res/$relPath")
        if (fromRoot.exists()) return fromRoot
        error("Could not locate resource file: $relPath")
    }

    private fun parseStringsXml(file: File): Map<String, String> {
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
        val nodes = doc.getElementsByTagName("string")
        val map = linkedMapOf<String, String>()
        for (i in 0 until nodes.length) {
            val el = nodes.item(i)
            val name = el.attributes?.getNamedItem("name")?.nodeValue.orEmpty()
            val text = el.textContent.orEmpty()
            map[name] = text
        }
        return map
    }

    private fun containsEmoji(text: String): Boolean {
        var i = 0
        while (i < text.length) {
            val cp = Character.codePointAt(text, i)
            val isEmojiBlock =
                (cp in 0x1F300..0x1FAFF) ||
                    (cp in 0x2600..0x27BF) ||
                    (cp in 0xFE00..0xFE0F) ||
                    (cp == 0x200D)
            if (isEmojiBlock) return true
            i += Character.charCount(cp)
        }
        return false
    }

    @Test
    fun englishAndArabicStrings_haveExactKeyAndPlaceholderParityAndZeroEmojis() {
        val enMap = parseStringsXml(resolveResFile("values/strings.xml"))
        val arMap = parseStringsXml(resolveResFile("values-ar/strings.xml"))

        assertTrue("Expected at least 120 localized strings", enMap.size >= 120)
        assertEquals("Missing keys in Arabic: ${enMap.keys - arMap.keys}", emptySet<String>(), enMap.keys - arMap.keys)
        assertEquals("Extra keys in Arabic: ${arMap.keys - enMap.keys}", emptySet<String>(), arMap.keys - enMap.keys)

        for ((key, enVal) in enMap) {
            val arVal = arMap.getValue(key)
            assertTrue("Blank EN value for $key", enVal.isNotBlank())
            assertTrue("Blank AR value for $key", arVal.isNotBlank())

            assertFalse("Emoji found in EN string '$key': $enVal", containsEmoji(enVal))
            assertFalse("Emoji found in AR string '$key': $arVal", containsEmoji(arVal))

            val enPlaceholders = placeholderRegex.findAll(enVal).map { it.value }.toSet()
            val arPlaceholders = placeholderRegex.findAll(arVal).map { it.value }.toSet()
            assertEquals("Placeholder mismatch on key '$key'", enPlaceholders, arPlaceholders)
        }
    }
}
