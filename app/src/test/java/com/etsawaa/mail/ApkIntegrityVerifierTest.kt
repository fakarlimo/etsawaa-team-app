package com.etsawaa.mail

import com.etsawaa.mail.updater.ApkIntegrityVerifier
import com.etsawaa.mail.updater.ApkVerificationResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ApkIntegrityVerifierTest {

    @get:Rule
    val tempFolder = TemporaryFolder()

    private val sampleFileHash = "a3f5c8e91029384756abcdef0123456789abcdef0123456789abcdef01234567"
    private val sampleCertHash = "11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff"

    @Test
    fun computeFileSha256Hex_matchesMessageDigest() {
        val f = tempFolder.newFile("sample.apk")
        f.writeBytes("etsawaa-apk-binary-payload".toByteArray(Charsets.UTF_8))
        val fileHex = ApkIntegrityVerifier.computeFileSha256Hex(f)
        val memHex = ApkIntegrityVerifier.sha256BytesHex("etsawaa-apk-binary-payload".toByteArray(Charsets.UTF_8))
        assertEquals(64, fileHex.length)
        assertEquals(memHex, fileHex)
    }

    @Test
    fun verifyDownloadedPackage_acceptsValidSignedUpgrade() {
        val colonizedCert = sampleCertHash.chunked(2).joinToString(":").uppercase()
        val res = ApkIntegrityVerifier.verifyDownloadedPackage(
            actualFileSha256 = sampleFileHash,
            expectedSha256 = sampleFileHash.uppercase(),
            archivePackageName = "com.etsawaa.mail",
            expectedPackageName = "com.etsawaa.mail",
            archiveVersionCode = 2L,
            installedVersionCode = 1L,
            archiveCertSha256s = listOf(sampleCertHash),
            pinnedCertSha256 = colonizedCert,
        )
        assertEquals(ApkVerificationResult.Verified, res)
    }

    @Test
    fun verifyDownloadedPackage_rejectsTamperedSha256() {
        val res = ApkIntegrityVerifier.verifyDownloadedPackage(
            actualFileSha256 = "00".repeat(32),
            expectedSha256 = sampleFileHash,
            archivePackageName = "com.etsawaa.mail",
            expectedPackageName = "com.etsawaa.mail",
            archiveVersionCode = 2L,
            installedVersionCode = 1L,
            archiveCertSha256s = listOf(sampleCertHash),
            pinnedCertSha256 = sampleCertHash,
        )
        assertTrue(res is ApkVerificationResult.Rejected)
    }

    @Test
    fun verifyDownloadedPackage_rejectsDowngradeAndPackageMismatchAndCertMismatch() {
        val downgrade = ApkIntegrityVerifier.verifyDownloadedPackage(
            actualFileSha256 = sampleFileHash,
            expectedSha256 = sampleFileHash,
            archivePackageName = "com.etsawaa.mail",
            expectedPackageName = "com.etsawaa.mail",
            archiveVersionCode = 1L,
            installedVersionCode = 1L,
            archiveCertSha256s = listOf(sampleCertHash),
            pinnedCertSha256 = sampleCertHash,
        )
        assertTrue(downgrade is ApkVerificationResult.Rejected)

        val wrongPkg = ApkIntegrityVerifier.verifyDownloadedPackage(
            actualFileSha256 = sampleFileHash,
            expectedSha256 = sampleFileHash,
            archivePackageName = "com.evil.mail",
            expectedPackageName = "com.etsawaa.mail",
            archiveVersionCode = 2L,
            installedVersionCode = 1L,
            archiveCertSha256s = listOf(sampleCertHash),
            pinnedCertSha256 = sampleCertHash,
        )
        assertTrue(wrongPkg is ApkVerificationResult.Rejected)

        val wrongCert = ApkIntegrityVerifier.verifyDownloadedPackage(
            actualFileSha256 = sampleFileHash,
            expectedSha256 = sampleFileHash,
            archivePackageName = "com.etsawaa.mail",
            expectedPackageName = "com.etsawaa.mail",
            archiveVersionCode = 2L,
            installedVersionCode = 1L,
            archiveCertSha256s = listOf("ff".repeat(32)),
            pinnedCertSha256 = sampleCertHash,
        )
        assertTrue(wrongCert is ApkVerificationResult.Rejected)
    }
    @Test
    fun verifyDownloadedPackage_rejectsMissingTrustAnchor() {
        val result = ApkIntegrityVerifier.verifyDownloadedPackage(sampleFileHash, sampleFileHash, "com.etsawaa.mail", "com.etsawaa.mail", 2, 1, listOf(sampleCertHash), "")
        assertTrue(result is ApkVerificationResult.Rejected)
    }
}
