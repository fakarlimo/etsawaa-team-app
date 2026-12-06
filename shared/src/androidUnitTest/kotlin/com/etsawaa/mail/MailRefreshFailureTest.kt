package com.etsawaa.mail

import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import com.etsawaa.mail.data.*
import kotlinx.coroutines.runBlocking
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

/** Interceptors return fixtures before any socket is opened. These tests use no network. */
class MailRefreshFailureTest {
    private class Credentials : MailCredentials {
        var access = "old-access"
        var refresh = "saved-refresh"
        override suspend fun getAccessToken() = access
        override suspend fun getRefreshToken() = refresh
        override suspend fun getServerUrl() = "https://offline.invalid"
        override suspend fun updateTokens(accessToken:String,refreshToken:String){access=accessToken;refresh=refreshToken}
    }
    private fun scenario(refreshCode: Int?, refreshBody: String = "{}", expectedRevocations: Int = 0) = runBlocking {
        val credentials=Credentials()
        var revoked=0
        val http=OkHttpClient.Builder().addInterceptor{chain->
            val req=chain.request()
            val isRefresh=req.url.encodedPath.endsWith("/auth/refresh")
            if(isRefresh && refreshCode==null)throw IOException("offline fixture")
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(if(isRefresh)refreshCode!! else 401).message("fixture").body((if(isRefresh)refreshBody else "{\"ok\":false,\"code\":\"UNAUTHORIZED\"}").toResponseBody("application/json".toMediaType())).build()
        }.build()
        val client=MobileApiClient(credentials,{revoked++}, HttpClient(OkHttp) { engine { preconfigured = http } })
        assertTrue(runCatching{client.bootstrap()}.isFailure)
        assertEquals(expectedRevocations,revoked)
        if(expectedRevocations==0 && refreshCode!=200)assertEquals("saved-refresh",credentials.refresh)
    }
    @Test fun refreshNetworkFailurePreservesSession(){scenario(null)}
    @Test fun refreshServerFailurePreservesSession(){scenario(503)}
    @Test fun refreshRateLimitPreservesSession(){scenario(429)}
    @Test fun malformedSuccessfulRefreshPreservesSession(){scenario(200,"not json")}
    @Test fun explicitRefreshRejectionRevokesSession(){scenario(401,expectedRevocations=1)}
    @Test fun resourceRejectAfterSuccessfulRefreshDoesNotRevoke(){scenario(200,"{\"ok\":true,\"accessToken\":\"new-access\",\"refreshToken\":\"new-refresh\"}")}
}
