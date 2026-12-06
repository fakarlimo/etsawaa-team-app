package com.etsawaa.mail.staff

import kotlinx.coroutines.flow.Flow

interface StaffSession {
    val generation: Long
    val linked: Flow<Boolean>
    val email: Flow<String?>
    suspend fun save(tokens: StaffTokens, expected: Long = generation)
    suspend fun setEmail(email: String)
    suspend fun access(): String?
    suspend fun refresh(): String?
    suspend fun expiresAt(): Long
    suspend fun userId(): String?
    suspend fun pushToken(): String?
    suspend fun setPushToken(token: String?)
    suspend fun cachedProfile(): String?
    suspend fun cacheProfile(json: String, userId: String)
    suspend fun clear()
}
