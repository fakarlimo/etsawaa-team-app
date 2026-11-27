package com.etsawaa.mail

import android.content.ActivityNotFoundException
import android.content.ContextWrapper
import android.content.Intent
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.Color as AndroidColor
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.ThemeMode
import com.etsawaa.mail.notifications.AppNotificationHelper
import com.etsawaa.mail.ui.auth.LoginScreen
import com.etsawaa.mail.ui.mailbox.AdaptiveMailShell
import com.etsawaa.mail.ui.mailbox.MailViewModel
import com.etsawaa.mail.ui.mailbox.UiEffect
import com.etsawaa.mail.ui.theme.EtsawaaTheme
import com.etsawaa.mail.updater.UpdateInstallStep
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.io.File
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private val viewModel: MailViewModel by viewModels()
    private val staffViewModel: com.etsawaa.mail.staff.StaffAuthViewModel by viewModels()

    private var pendingSaveSourceFile: File? = null
    private var pendingVerifiedUpdateApk: File? = null

    private val saveAttachmentLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("*/*")
    ) { targetUri ->
        val src = pendingSaveSourceFile
        pendingSaveSourceFile = null
        if (targetUri != null && src != null && src.exists()) {
            lifecycleScope.launch(Dispatchers.IO) {
                runCatching {
                    contentResolver.openOutputStream(targetUri)?.use { out ->
                        src.inputStream().use { input -> input.copyTo(out) }
                    }
                }
            }
        }
    }

    private val installPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        val apk = pendingVerifiedUpdateApk
        if (packageManager.canRequestPackageInstalls()) pendingVerifiedUpdateApk = null
        if (packageManager.canRequestPackageInstalls() && apk != null && apk.exists()) {
            viewModel.resumePendingApkInstall(apk)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        splash.setKeepOnScreenCondition { !viewModel.uiState.value.isReady }

        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        pendingSaveSourceFile = savedInstanceState?.getString("pendingSave")?.let(::File)
        pendingVerifiedUpdateApk = savedInstanceState?.getString("pendingApk")?.let(::File)
        consumeDeepLinkIntent(intent)
        val suppressNotifPrompt = intent?.getBooleanExtra("suppress_notif_prompt", false) == true

        lifecycleScope.launch {
            viewModel.effects.collect { effect ->
                when (effect) {
                    is UiEffect.OpenAttachment -> openCachedAttachment(effect.file, effect.mimeType)
                    is UiEffect.SaveAttachment -> {
                        pendingSaveSourceFile = effect.sourceFile
                        saveAttachmentLauncher.launch(effect.fileName)
                    }
                    is UiEffect.HandleUpdateInstall -> {
                        when (val step = effect.step) {
                            is UpdateInstallStep.NeedsInstallPermission -> {
                                pendingVerifiedUpdateApk = step.verifiedApk
                                runCatching { installPermissionLauncher.launch(step.settingsIntent) }
                            }
                            is UpdateInstallStep.ReadyToLaunchInstaller -> {
                                runCatching { startActivity(step.installIntent) }
                            }
                            is UpdateInstallStep.Failed -> Unit
                        }
                    }
                }
            }
        }

        setContent {
            val uiState by viewModel.uiState.collectAsStateWithLifecycle()
            val messages by viewModel.messages.collectAsStateWithLifecycle()

            val isDark = when (uiState.prefs.themeMode) {
                ThemeMode.LIGHT -> false
                ThemeMode.DARK -> true
                ThemeMode.SYSTEM -> isSystemInDarkTheme()
            }

            var heroStatusBar by remember { androidx.compose.runtime.mutableStateOf(true) }
            LaunchedEffect(isDark, heroStatusBar) {
                enableEdgeToEdge(
                    statusBarStyle = if (isDark || heroStatusBar) {
                        SystemBarStyle.dark(AndroidColor.TRANSPARENT)
                    } else {
                        SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT)
                    },
                    navigationBarStyle = if (isDark) {
                        SystemBarStyle.dark(AndroidColor.TRANSPARENT)
                    } else {
                        SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT)
                    },
                )
            }

            if (uiState.isReady) {
                ProvideAppLocale(lang = uiState.prefs.language) {
                    EtsawaaTheme(
                        themeMode = uiState.prefs.themeMode,
                        language = uiState.prefs.language,
                    ) {
                        val inbox = uiState.mailboxes.firstOrNull { it.role == "inbox" }
                        val updateNotes = uiState.availableUpdate?.let { if (uiState.prefs.language == AppLang.AR) it.changelogAr else it.changelogEn }
                        LaunchedEffect(uiState.prefs.isSignedIn) { viewModel.checkUpdatesSilently() }
                        com.etsawaa.mail.ui.app.TeamRoot(
                            staffVm = staffViewModel,
                            arabic = uiState.prefs.language == AppLang.AR,
                            isDark = isDark,
                            mailLinked = uiState.prefs.isSignedIn,
                            mailEmail = uiState.prefs.account?.email,
                            mailBusy = uiState.loginSubmitting,
                            mailError = uiState.loginError,
                            mailUnread = inbox?.unreadEmails ?: 0,
                            onToggleTheme = { val mode = if (isDark) ThemeMode.LIGHT else ThemeMode.DARK; viewModel.setThemeMode(mode); lifecycleScope.launch { if (staffViewModel.repo.profile.value != null) runCatching { staffViewModel.repo.command("save_profile", kotlinx.serialization.json.buildJsonObject { put("theme", kotlinx.serialization.json.JsonPrimitive(if (mode == ThemeMode.DARK) "dark" else "light")) }) } } },
                            onToggleLanguage = { val lang = if (uiState.prefs.language == AppLang.AR) AppLang.EN else AppLang.AR; viewModel.setLanguage(lang); lifecycleScope.launch { if (staffViewModel.repo.profile.value != null) runCatching { staffViewModel.repo.command("save_profile", kotlinx.serialization.json.buildJsonObject { put("language", kotlinx.serialization.json.JsonPrimitive(lang.tag)) }) } } },
                            onStatusBarHero = { heroStatusBar=it },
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
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val apk = pendingVerifiedUpdateApk
        if (apk != null && apk.exists() && packageManager.canRequestPackageInstalls()) {
            pendingVerifiedUpdateApk = null
            viewModel.resumePendingApkInstall(apk)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("pendingSave", pendingSaveSourceFile?.absolutePath)
        outState.putString("pendingApk", pendingVerifiedUpdateApk?.absolutePath)
        super.onSaveInstanceState(outState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        consumeDeepLinkIntent(intent)
    }

    private fun consumeDeepLinkIntent(intent: Intent?) {
        if (intent == null) return
        if (BuildConfig.DEBUG && intent.hasExtra("debug_view")) {
            val langTag = intent.getStringExtra("debug_lang")
            val themeName = intent.getStringExtra("debug_theme")
            val authAction = intent.getStringExtra("debug_auth")
            val email = intent.getStringExtra("debug_email")
            val pass = intent.getStringExtra("debug_pass")
            val viewName = intent.getStringExtra("debug_view")
            intent.removeExtra("debug_view")
            intent.removeExtra("debug_pass")
            viewModel.applyDebugShowcaseCommand(langTag, themeName, authAction, email, pass, viewName)
            return
        }
        intent.getStringExtra(com.etsawaa.mail.notifications.StaffNotifications.EXTRA_HREF)?.let { href ->
            intent.removeExtra(com.etsawaa.mail.notifications.StaffNotifications.EXTRA_HREF)
            (application as EtsawaaMailApp).staff.pendingHrefOwner.value = intent.getStringExtra(com.etsawaa.mail.notifications.StaffNotifications.EXTRA_ACCOUNT)
            intent.removeExtra(com.etsawaa.mail.notifications.StaffNotifications.EXTRA_ACCOUNT)
            (application as EtsawaaMailApp).staff.pendingHref.value = href
            return
        }
        val messageId = intent.getStringExtra(AppNotificationHelper.EXTRA_OPEN_MESSAGE_ID)
        val mailboxId = intent.getStringExtra(AppNotificationHelper.EXTRA_OPEN_MAILBOX_ID)
        if (!messageId.isNullOrBlank()) {
            intent.removeExtra(AppNotificationHelper.EXTRA_OPEN_MESSAGE_ID)
            intent.removeExtra(AppNotificationHelper.EXTRA_OPEN_MAILBOX_ID)
            (application as EtsawaaMailApp).staff.pendingMailOpen.value = true
            viewModel.handleNotificationDeepLink(mailboxId, messageId)
        }
    }

    private fun openCachedAttachment(file: File, mimeType: String) {
        if (!file.exists()) return
        val uri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", file)
        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mimeType.ifBlank { "application/octet-stream" })
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            startActivity(Intent.createChooser(viewIntent, file.name))
        } catch (_: ActivityNotFoundException) {
            // Fallback to save-as if no viewer app is installed
            pendingSaveSourceFile = file
            saveAttachmentLauncher.launch(file.name)
        }
    }
}

@Composable
private fun ProvideAppLocale(
    lang: AppLang,
    content: @Composable () -> Unit,
) {
    val baseContext = LocalContext.current
    val baseConfig = LocalConfiguration.current

    val (localizedConfig, wrappedContext) = remember(baseContext, baseConfig, lang) {
        val locale = Locale.forLanguageTag(lang.tag)
        val config = Configuration(baseConfig).apply {
            setLocale(locale)
            setLayoutDirection(locale)
        }
        val configCtx = baseContext.createConfigurationContext(config)
        val wrapper = object : ContextWrapper(baseContext) {
            override fun getResources(): Resources = configCtx.resources
        }
        config to wrapper
    }

    CompositionLocalProvider(
        LocalConfiguration provides localizedConfig,
        LocalContext provides wrappedContext,
        content = content,
    )
}
