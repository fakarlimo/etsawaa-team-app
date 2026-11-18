package com.etsawaa.mail

import com.etsawaa.mail.data.ApiHttpException
import com.etsawaa.mail.data.LoginResponse
import com.etsawaa.mail.data.MobileApiClient
import kotlinx.serialization.json.Json
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class MobileApiContractTest {

    private lateinit var server: MockWebServer
    private val json = Json { ignoreUnknownKeys = true }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun loginResponse_deserializesSessionMailboxesAndPushFlag() {
        val raw = """
            {
              "ok": true,
              "accessToken": "acc_tok_123",
              "refreshToken": "ref_tok_456",
              "expiresAt": 1900000000000,
              "pushConfigured": false,
              "account": {
                "email": "sara@etsawaa.com",
                "name": "Sara Hassan",
                "signature": "Operations Team"
              },
              "mailboxes": [
                { "id": "mb_inbox", "name": "Inbox", "role": "inbox", "totalEmails": 4, "unreadEmails": 2, "sortOrder": 1 }
              ]
            }
        """.trimIndent()

        val parsed = json.decodeFromString(LoginResponse.serializer(), raw)
        assertTrue(parsed.ok)
        assertEquals("acc_tok_123", parsed.accessToken)
        assertEquals("ref_tok_456", parsed.refreshToken)
        assertNotNull(parsed.account)
        assertEquals("sara@etsawaa.com", parsed.account?.email)
        assertEquals(1, parsed.mailboxes.size)
        assertEquals("inbox", parsed.mailboxes[0].role)
        assertEquals(2, parsed.mailboxes[0].unreadEmails)
    }

    @Test
    fun apiHttpException_preservesStatusCodeAndErrorCode() {
        server.enqueue(
            MockResponse()
                .setResponseCode(429)
                .setBody("""{"ok":false,"code":"RATE_LIMITED","error":"Too many login attempts"}""")
        )
        val ex = ApiHttpException(429, "RATE_LIMITED", "Too many login attempts")
        assertEquals(429, ex.statusCode)
        assertEquals("RATE_LIMITED", ex.errorCode)
    }
}
