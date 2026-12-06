package com.etsawaa.mail.updater

import okio.Path.Companion.toOkioPath
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.etsawaa.mail.BuildConfig
import com.etsawaa.mail.data.MobileApiClient
import com.etsawaa.mail.domain.AppReleaseInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

sealed class UpdateInstallStep {
    data class NeedsInstallPermission(val settingsIntent: Intent, val verifiedApk: File) : UpdateInstallStep()
    data class ReadyToLaunchInstaller(val installIntent: Intent) : UpdateInstallStep()
    data class Failed(val message: String) : UpdateInstallStep()
}

class ApkUpdateManager(
    private val context: Context,
    private val apiClient: MobileApiClient,
) {
    private val updatesDir: File get() = File(context.cacheDir, "updates").apply { mkdirs() }

    suspend fun checkForUpdate(): AppReleaseInfo? {
        val release = apiClient.checkAppUpdate() ?: return null
        return if (release.versionCode > BuildConfig.VERSION_CODE) release else null
    }

    suspend fun downloadVerifyAndPrepareInstall(
        release: AppReleaseInfo,
        onProgress: (Float) -> Unit = {},
    ): UpdateInstallStep =
        withContext(Dispatchers.IO) {
            cleanupCachedApks()
            val targetFile = File(updatesDir, "etsawaa-mail-v${release.versionCode}.apk")
            runCatching {
                apiClient.downloadUpdateApk(targetFile.toOkioPath(), onProgress)
            }.onFailure { err ->
                targetFile.delete()
                return@withContext UpdateInstallStep.Failed(err.message ?: "Download failed")
            }

            val result = verifyForInstall(targetFile, release.sha256)
            if (result !is UpdateInstallStep.Failed) context.getSharedPreferences("verified_updates", Context.MODE_PRIVATE).edit().putString(targetFile.name, release.sha256).apply()
            result
        }

    suspend fun reverifyForInstall(file: File): UpdateInstallStep {
        if (file.canonicalFile.parentFile != updatesDir.canonicalFile) return UpdateInstallStep.Failed("Invalid update path")
        val digest = context.getSharedPreferences("verified_updates", Context.MODE_PRIVATE).getString(file.name, null)
            ?: return UpdateInstallStep.Failed("Update verification metadata unavailable")
        return verifyForInstall(file, digest)
    }

    private suspend fun verifyForInstall(targetFile: File, expectedSha: String): UpdateInstallStep = withContext(Dispatchers.IO) {
            val actualSha = ApkIntegrityVerifier.computeFileSha256Hex(targetFile)
            val pm = context.packageManager

            @Suppress("DEPRECATION")
            val archiveInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageArchiveInfo(
                    targetFile.absolutePath,
                    PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
                )
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pm.getPackageArchiveInfo(targetFile.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES)
            } else {
                pm.getPackageArchiveInfo(targetFile.absolutePath, PackageManager.GET_SIGNATURES)
            }

            if (archiveInfo == null) {
                targetFile.delete()
                return@withContext UpdateInstallStep.Failed("Invalid APK archive")
            }

            val certDigests: List<String> = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val signingInfo = archiveInfo.signingInfo
                val sigs = if (signingInfo == null) emptyArray()
                else if (signingInfo.hasMultipleSigners()) signingInfo.apkContentsSigners
                else signingInfo.signingCertificateHistory
                sigs.map { ApkIntegrityVerifier.sha256BytesHex(it.toByteArray()) }
            } else {
                @Suppress("DEPRECATION")
                archiveInfo.signatures?.map { ApkIntegrityVerifier.sha256BytesHex(it.toByteArray()) }.orEmpty()
            }

            val archiveVersion = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                archiveInfo.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                archiveInfo.versionCode.toLong()
            }

            if (Build.VERSION.SDK_INT >= 28) {
                val installedSigning = pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo
                if (installedSigning?.hasMultipleSigners() == true) {
                    val expectedSet = installedSigning.apkContentsSigners.map { ApkIntegrityVerifier.sha256BytesHex(it.toByteArray()) }.toSet()
                    val actualSet = archiveInfo.signingInfo?.apkContentsSigners?.map { ApkIntegrityVerifier.sha256BytesHex(it.toByteArray()) }?.toSet().orEmpty()
                    if (actualSet != expectedSet) return@withContext UpdateInstallStep.Failed("Signing certificate set mismatch")
                }
            }
            val pinnedExpected = BuildConfig.PINNED_SIGNING_CERT_SHA256.ifBlank {
                val installed = if (Build.VERSION.SDK_INT >= 28) context.packageManager.getPackageInfo(context.packageName, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners else @Suppress("DEPRECATION") context.packageManager.getPackageInfo(context.packageName, android.content.pm.PackageManager.GET_SIGNATURES).signatures
                installed?.firstOrNull()?.let { ApkIntegrityVerifier.sha256BytesHex(it.toByteArray()) }.orEmpty()
            }

            val verification = ApkIntegrityVerifier.verifyDownloadedPackage(
                actualFileSha256 = actualSha,
                expectedSha256 = expectedSha,
                archivePackageName = archiveInfo.packageName.orEmpty(),
                expectedPackageName = context.packageName,
                archiveVersionCode = archiveVersion,
                installedVersionCode = BuildConfig.VERSION_CODE.toLong(),
                archiveCertSha256s = certDigests,
                pinnedCertSha256 = pinnedExpected,
            )

            if (verification is ApkVerificationResult.Rejected) {
                targetFile.delete()
                return@withContext UpdateInstallStep.Failed(verification.reason)
            }

            return@withContext buildInstallOrPermissionStep(targetFile)
    }

    fun buildInstallOrPermissionStep(verifiedApk: File): UpdateInstallStep {
        if (!context.packageManager.canRequestPackageInstalls()) {
            val settingsIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
            )
            return UpdateInstallStep.NeedsInstallPermission(settingsIntent, verifiedApk)
        }

        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            verifiedApk,
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return UpdateInstallStep.ReadyToLaunchInstaller(installIntent)
    }

    fun cleanupCachedApks() {
        updatesDir.listFiles()?.forEach { it.delete() }
    }
}
