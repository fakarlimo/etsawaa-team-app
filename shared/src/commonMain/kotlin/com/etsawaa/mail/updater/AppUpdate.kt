package com.etsawaa.mail.updater

import com.etsawaa.mail.domain.AppReleaseInfo
import okio.Path

expect class InstallIntent

sealed class UpdateInstallStep {
    data class NeedsInstallPermission(val settingsIntent: InstallIntent, val verifiedApk: Path) : UpdateInstallStep()
    data class ReadyToLaunchInstaller(val installIntent: InstallIntent) : UpdateInstallStep()
    data class Failed(val message: String) : UpdateInstallStep()
}

interface AppUpdate {
    suspend fun checkForUpdate(): AppReleaseInfo?
    suspend fun downloadVerifyAndPrepareInstall(release: AppReleaseInfo, onProgress: (Float) -> Unit): UpdateInstallStep
    suspend fun reverifyForInstall(path: Path): UpdateInstallStep
}
