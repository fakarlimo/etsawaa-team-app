package com.etsawaa.mail.ui.app

import androidx.compose.foundation.layout.fillMaxSize

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.ThemeMode
import com.etsawaa.mail.platform.AppInfo
import com.etsawaa.mail.platform.LocalAppInfo
import com.etsawaa.mail.platform.LocalStaffDevice
import com.etsawaa.mail.platform.StaffDevice
import com.etsawaa.mail.staff.StaffAuthViewModel
import com.etsawaa.mail.ui.mailbox.AdaptiveMailShell
import com.etsawaa.mail.ui.mailbox.MailViewModel
import com.etsawaa.mail.ui.theme.EtsawaaTheme
import kotlinx.coroutines.launch

@Composable
fun TeamApp(
    viewModel: MailViewModel,
    staffViewModel: StaffAuthViewModel,
    device: StaffDevice,
    info: AppInfo,
    suppressNotificationPrompt: Boolean = false,
    onStatusBarHero: (Boolean) -> Unit = {},
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val messages by viewModel.messages.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val isDark = when (uiState.prefs.themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    if (!uiState.isReady) return
    val suppressNotifPrompt = suppressNotificationPrompt
    CompositionLocalProvider(LocalAppInfo provides info, LocalStaffDevice provides device) {
        EtsawaaTheme(
            themeMode = uiState.prefs.themeMode,
            language = uiState.prefs.language,
        ) {
            val inbox = uiState.mailboxes.firstOrNull { it.role == "inbox" }
            val updateNotes = uiState.availableUpdate?.let { if (uiState.prefs.language == AppLang.AR) it.changelogAr else it.changelogEn }
            LaunchedEffect(uiState.prefs.isSignedIn) { viewModel.checkUpdatesSilently() }
            androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
            com.etsawaa.mail.ui.app.TeamRoot(
                staffVm = staffViewModel,
                arabic = uiState.prefs.language == AppLang.AR,
                isDark = isDark,
                mailLinked = uiState.prefs.isSignedIn,
                mailEmail = uiState.prefs.account?.email,
                mailBusy = uiState.loginSubmitting,
                mailError = uiState.loginError,
                mailUnread = inbox?.unreadEmails ?: 0,
                onToggleTheme = { val mode = if (isDark) ThemeMode.LIGHT else ThemeMode.DARK; viewModel.setThemeMode(mode); scope.launch { if (staffViewModel.repo.profile.value != null) runCatching { staffViewModel.repo.command("save_profile", kotlinx.serialization.json.buildJsonObject { put("theme", kotlinx.serialization.json.JsonPrimitive(if (mode == ThemeMode.DARK) "dark" else "light")) }) } } },
                onToggleLanguage = { val lang = if (uiState.prefs.language == AppLang.AR) AppLang.EN else AppLang.AR; viewModel.setLanguage(lang); scope.launch { if (staffViewModel.repo.profile.value != null) runCatching { staffViewModel.repo.command("save_profile", kotlinx.serialization.json.buildJsonObject { put("language", kotlinx.serialization.json.JsonPrimitive(lang.tag)) }) } } },
                onStatusBarHero = onStatusBarHero,
                onMailSignIn = viewModel::submitLogin,
                mailContent = {
                    AdaptiveMailShell(
                        uiState = uiState,
                        messages = messages,
                        viewModel = viewModel,
                        suppressNotificationPrompt = suppressNotifPrompt,
                    )
                },
                accountExtras = com.etsawaa.mail.ui.app.AccountExtras(
                    mailEmail = uiState.prefs.account?.email.orEmpty(),
                    mailName = uiState.prefs.account?.name.orEmpty(),
                    onMailSignOut = viewModel::signOut,
                    openMailSettings = { viewModel.openSettings() },
                    updateVersion = uiState.availableUpdate?.versionName,
                    updateNotes = updateNotes,
                    updateProgress = uiState.updateProgress,
                    updateStatus = uiState.updateStatusMessage,
                    onCheckUpdate = viewModel::checkUpdates,
                    onInstallUpdate = { uiState.availableUpdate?.let { viewModel.downloadAndInstallUpdate(it) } },
                    onStaffSignOut = staffViewModel::signOut,
                ),
            )
            KeyboardDoneBar(uiState.prefs.language == AppLang.AR, androidx.compose.ui.Modifier.align(androidx.compose.ui.Alignment.BottomCenter))
            }
        }
    }
}
