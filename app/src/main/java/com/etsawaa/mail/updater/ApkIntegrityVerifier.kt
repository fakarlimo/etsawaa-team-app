package com.etsawaa.mail.updater

import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.util.Locale

sealed class ApkVerificationResult {
    data object Verified : ApkVerificationResult()
    data class Rejected(val reason: String) : ApkVerificationResult()
}

/**
 * Pure & testable 3-layer APK update verifier:
 * 1. Constant-time SHA-256 file digest check against release metadata.
 * 2. Package name & strictly increasing versionCode check (anti-downgrade).
 * 3. Pinned signing certificate SHA-256 fingerprint match.
 */
object ApkIntegrityVerifier {

    fun computeFileSha256Hex(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(16 * 1024)
        FileInputStream(file).use { input ->
            var read = input.read(buffer)
            while (read > 0) {
                digest.update(buffer, 0, read)
                read = input.read(buffer)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(Locale.ROOT, it) }
    }

    fun sha256BytesHex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(Locale.ROOT, it) }
    }

    fun constantTimeEqualsHex(a: String, b: String): Boolean {
        val cleanA = a.trim().lowercase(Locale.ROOT).replace(":", "")
        val cleanB = b.trim().lowercase(Locale.ROOT).replace(":", "")
        if (cleanA.isEmpty() || cleanA.length != cleanB.length) return false
        return MessageDigest.isEqual(cleanA.toByteArray(Charsets.UTF_8), cleanB.toByteArray(Charsets.UTF_8))
    }

    fun verifyDownloadedPackage(
        actualFileSha256: String,
        expectedSha256: String,
        archivePackageName: String,
        expectedPackageName: String,
        archiveVersionCode: Long,
        installedVersionCode: Long,
        archiveCertSha256s: List<String>,
        pinnedCertSha256: String,
    ): ApkVerificationResult {
        if (!constantTimeEqualsHex(actualFileSha256, expectedSha256)) {
            return ApkVerificationResult.Rejected("SHA-256 digest mismatch")
        }
        if (archivePackageName != expectedPackageName) {
            return ApkVerificationResult.Rejected("Package name mismatch: $archivePackageName")
        }
        if (archiveVersionCode <= installedVersionCode) {
            return ApkVerificationResult.Rejected("Downgrade or identical versionCode rejected: $archiveVersionCode <= $installedVersionCode")
        }
        if (archiveCertSha256s.isEmpty()) {
            return ApkVerificationResult.Rejected("Archive has no signing certificates")
        }
        if (pinnedCertSha256.isBlank()) return ApkVerificationResult.Rejected("Trusted signing certificate unavailable")
        if (pinnedCertSha256.isNotBlank()) {
            val certMatches = archiveCertSha256s.any { constantTimeEqualsHex(it, pinnedCertSha256) }
            if (!certMatches) {
                return ApkVerificationResult.Rejected("Signing certificate fingerprint mismatch")
            }
        }
        return ApkVerificationResult.Verified
    }
}
