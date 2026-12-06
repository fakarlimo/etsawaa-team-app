package com.etsawaa.mail.data

import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.header
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.content.ByteArrayContent

internal expect fun createHttpClient(connectSeconds: Long, readSeconds: Long, writeSeconds: Long): HttpClient

internal const val JSON_MEDIA = "application/json; charset=utf-8"

internal fun HttpRequestBuilder.requestData(
    verb: String,
    authorization: String? = null,
    bytes: ByteArray? = null,
    media: String = JSON_MEDIA,
) {
    method = HttpMethod.parse(verb)
    if (authorization != null) header("Authorization", "Bearer $authorization")
    if (bytes != null) setBody(ByteArrayContent(bytes, ContentType.parse(media)))
}
