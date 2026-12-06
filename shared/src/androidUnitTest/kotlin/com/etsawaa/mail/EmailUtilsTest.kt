package com.etsawaa.mail

import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.EmailUtils
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlinx.datetime.Instant

class EmailUtilsTest {

    @Test
    fun normalizeLoginEmail_appendsDefaultDomainAndLowercases() {
        assertEquals("sara@etsawaa.com", EmailUtils.normalizeLoginEmail("  Sara "))
        assertEquals("omar@etsawaa.com", EmailUtils.normalizeLoginEmail("OMAR@ETSAWAA.COM"))
        assertEquals("partner@vendor.org", EmailUtils.normalizeLoginEmail("partner@vendor.org"))
        assertEquals("", EmailUtils.normalizeLoginEmail("   "))
    }

    @Test
    fun parseRecipientList_handlesDisplayNamesAndDetectsInvalidTokens() {
        val parsed = EmailUtils.parseRecipientList(
            "Sara Hassan <sara@etsawaa.com>; \"Omar Ali\" <omar@etsawaa.com>, ops@etsawaa.com"
        )
        assertNull(parsed.badToken)
        assertEquals(3, parsed.list.size)
        assertEquals("Sara Hassan", parsed.list[0].name)
        assertEquals("sara@etsawaa.com", parsed.list[0].email)
        assertEquals("Omar Ali", parsed.list[1].name)
        assertEquals("omar@etsawaa.com", parsed.list[1].email)
        assertNull(parsed.list[2].name)
        assertEquals("ops@etsawaa.com", parsed.list[2].email)

        val invalid = EmailUtils.parseRecipientList("sara@etsawaa.com, not-an-email")
        assertNotNull(invalid.badToken)
        assertEquals("not-an-email", invalid.badToken)
    }

    @Test
    fun isDangerousAttachmentName_blocksExecutablesAndAllowsDocuments() {
        assertTrue(EmailUtils.isDangerousAttachmentName("installer.APK"))
        assertTrue(EmailUtils.isDangerousAttachmentName("invoice.pdf.exe"))
        assertTrue(EmailUtils.isDangerousAttachmentName("script.bat"))
        assertTrue(EmailUtils.isDangerousAttachmentName("payload.js"))
        assertTrue(EmailUtils.isDangerousAttachmentName("setup.msi"))

        assertFalse(EmailUtils.isDangerousAttachmentName("Q4-Report.pdf"))
        assertFalse(EmailUtils.isDangerousAttachmentName("catalog.csv"))
        assertFalse(EmailUtils.isDangerousAttachmentName("photo.png"))
        assertFalse(EmailUtils.isDangerousAttachmentName("archive.zip"))
    }

    @Test
    fun extractInitials_supportsEnglishAndArabicNames() {
        assertEquals("SH", EmailUtils.extractInitials("Sara Hassan", "sara@etsawaa.com"))
        assertEquals("OA", EmailUtils.extractInitials(null, "omar.ali@etsawaa.com"))
        assertEquals("سح", EmailUtils.extractInitials("سارة حسن", "sara@etsawaa.com"))
    }

    @Test
    fun formatShortDate_usesAfricaCairoTimezone() {
        val now = Instant.parse("2026-05-15T12:00:00Z")
        // 08:30Z in Cairo (UTC+3 during DST or UTC+2 standard) -> same date in Cairo
        val sameDayIso = "2026-05-15T08:30:00Z"
        val formattedSameDay = EmailUtils.formatShortDate(sameDayIso, AppLang.EN, now)
        assertTrue("Expected HH:mm format, got $formattedSameDay", formattedSameDay.contains(":"))

        val earlierMonthIso = "2026-02-10T10:00:00Z"
        val formattedMonth = EmailUtils.formatShortDate(earlierMonthIso, AppLang.EN, now)
        assertTrue("Expected day and month, got $formattedMonth", formattedMonth.contains("Feb"))
    }
}
