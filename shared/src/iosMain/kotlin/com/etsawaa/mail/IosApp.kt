@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class, org.jetbrains.compose.resources.ExperimentalResourceApi::class)

package com.etsawaa.mail

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.ui.window.ComposeUIViewController
import androidx.room.Room
import com.etsawaa.mail.data.*
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.MessageSummary
import com.etsawaa.mail.domain.ThemeMode
import com.etsawaa.mail.platform.*
import com.etsawaa.mail.resources.Res
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.app.TeamApp
import com.etsawaa.mail.ui.mailbox.MailViewModel
import com.etsawaa.mail.ui.mailbox.UiEffect
import com.etsawaa.mail.ui.staff.PortalImages
import com.russhwolf.settings.NSUserDefaultsSettings
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.datetime.Clock
import okio.FileSystem
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import platform.Foundation.NSUserDefaults as Defaults
import okio.Path.Companion.toPath
import platform.Foundation.NSUserDefaults
import platform.UIKit.UIDevice
import platform.UIKit.UIViewController

/** The AltKeeper distribution has no APNs entitlement. */
const val IOS_REMOTE_PUSH_ENABLED = false

class IosRefresh internal constructor(private val job: Job) {
    fun cancel() = job.cancel()
}

class IosApp(
    private val services: IosServices,
    staffUrl: String,
    staffKey: String,
    version: String,
    build: Int,
) {
    /** A startup failure is shown on screen (with a copy button) instead of closing the app silently. */
    private val startupError = MutableStateFlow<String?>(Defaults.standardUserDefaults.stringForKey(LAST_CRASH_KEY))
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main + CoroutineExceptionHandler { _, error ->
        recordCrash(error)
        startupError.value = error.stackTraceToString().take(6000)
    })
    private val foreground = MutableStateFlow(false)
    private val back = IosBack()
    private val info = AppInfo(version, build, android = false)
    private val cache = services.cacheDirectory.toPath()
    private val support = services.supportDirectory.toPath()
    private val mailSession = IosMailSession(NSUserDefaultsSettings(requireNotNull(NSUserDefaults(suiteName = "com.etsawaa.team.mail"))), services)
    private val staffSession = IosStaffSession(NSUserDefaultsSettings(requireNotNull(NSUserDefaults(suiteName = "com.etsawaa.team.staff"))), services)
    private val seen = NSUserDefaultsSettings(requireNotNull(NSUserDefaults(suiteName = "com.etsawaa.team.notifications")))
    private val staffClient = StaffClient(staffSession, staffUrl, staffKey)
    private val staffCheck = Mutex()
    private val platformUi = IosPlatformUi(services)
    private val nativeTabs: com.etsawaa.mail.ui.app.NativeTabs? = if (!services.nativeTabBar) null else object : com.etsawaa.mail.ui.app.NativeTabs {
        override var onSelect: ((String) -> Unit)? = null
        override fun show(keys: List<String>, labels: List<String>, active: String, mailBadge: Int) = services.showTabs(keys, labels, active, mailBadge)
        override fun hide() = services.hideTabs()
    }

    /** Called by the native tab bar when the user taps a tab. */
    fun selectTab(key: String) { nativeTabs?.onSelect?.invoke(key) }
    private val models = MutableStateFlow<Models?>(null)
    private var pending: Triple<String, String, String>? = null

    private class Models(
        val mail: MailRepository,
        val staff: StaffRepository,
        val mailVm: MailViewModel,
        val staffVm: StaffAuthViewModel,
    )

    init {
        installCrashRecorder()
        scope.launch {
            val db = withContext(Dispatchers.IO) {
                FileSystem.SYSTEM.createDirectories(support)
                FileSystem.SYSTEM.createDirectories(cache)
                buildMailDatabase(Room.databaseBuilder<MailDatabase>(name = (support / MAIL_DATABASE_NAME).toString()))
            }
            lateinit var repository: MailRepository
            val api = MobileApiClient(mailSession, onSessionRevoked = { repository.handleSessionRevoked() })
            repository = MailRepository(mailPlatform(), mailSession, db, api)
            val translations = listOf("staff_ar.json", "staff_en.json", "staff_labels.json").associateWith {
                Res.readBytes("files/$it").decodeToString()
            }
            val staff = StaffRepository(
                staffSession, staffClient, StaffI18n { translations.getValue(it) },
                "ios", version,
                onClearAccount = {
                    PortalImages.clear()
                    services.removeNotificationsWithPrefix("staff:")
                    seen.clear()
                },
            )
            val mailVm = MailViewModel(repository, foreground, { false }, { platformUi.readFile(it, EmailUtils.MAX_ATTACHMENT_BYTES.toInt()) }, null)
            val staffVm = StaffAuthViewModel(staff, staffDevice)
            val runtime = Models(repository, staff, mailVm, staffVm)
            models.value = runtime
            pending?.let { (route, id, owner) -> openNotification(route, id, owner) }
            pending = null
        }
    }

    fun mainViewController(): UIViewController = ComposeUIViewController(configure = { enforceStrictPlistSanityCheck = false }) {
        val failure by startupError.collectAsState()
        failure?.let { text ->
            StartupErrorScreen(text, onCopy = { services.setClipboard(text, false) }, onContinue = {
                Defaults.standardUserDefaults.removeObjectForKey(LAST_CRASH_KEY)
                startupError.value = null
            })
            return@ComposeUIViewController
        }
        val runtime by models.collectAsState()
        val app = runtime
        if (app != null) {
            val prefs by mailSession.prefsFlow.collectAsState()
            val dark = prefs.themeMode == ThemeMode.DARK || (prefs.themeMode == ThemeMode.SYSTEM && isSystemInDarkTheme())
            LaunchedEffect(app) {
                app.mailVm.effects.collect { effect ->
                    when (effect) {
                        is UiEffect.OpenAttachment -> shareAttachment(effect.file.toString())
                        is UiEffect.SaveAttachment -> shareAttachment(effect.sourceFile.toString())
                        is UiEffect.HandleUpdateInstall -> Unit
                    }
                }
            }
            CompositionLocalProvider(LocalIosServices provides services, LocalIosBack provides back, com.etsawaa.mail.ui.app.LocalNativeTabs provides nativeTabs) {
                TeamApp(app.mailVm, app.staffVm, staffDevice, info, onStatusBarHero = { services.updateStatusBar(dark, it) })
            }
        }
    }

    fun usesRemotePush(): Boolean = IOS_REMOTE_PUSH_ENABLED

    fun swipeBack() = back.dispatch()

    fun foregroundChanged(active: Boolean) {
        foreground.value = active
        if (active) scope.launch {
            if (!mailSession.prefsFlow.first().askedNotificationPermission) {
                services.requestNotifications()
                mailSession.markNotificationPermissionAsked()
            }
            val runtime = models.first { it != null } ?: return@launch
            // The shared view model catches up mail. Flush drafts and outgoing work here.
            if (mailSession.prefsFlow.first().isSignedIn) runCatching { runtime.mail.flushPendingWorkAndSync() }
            checkStaff(runtime.staff)
        }
    }

    fun refreshInBackground(receiver: IosRefreshReceiver): IosRefresh {
        val job = scope.launch {
            var success = false
            try {
                val runtime = models.first { it != null } ?: return@launch
                val mailOk = if (mailSession.prefsFlow.first().isSignedIn) {
                    runCatching { runtime.mail.flushPendingWorkAndSync().getOrThrow() }.isSuccess
                } else true
                success = checkStaff(runtime.staff) && mailOk
            } finally {
                receiver.completed(success)
            }
        }
        return IosRefresh(job)
    }

    fun openNotification(route: String, id: String, owner: String) {
        val runtime = models.value
        if (runtime == null) { pending = Triple(route, id, owner); return }
        scope.launch {
            if (route == "mail") {
                if (mailSession.prefsFlow.first().account?.email != owner) return@launch
                runtime.staff.pendingMailOpen.value = true
                runtime.mailVm.handleNotificationDeepLink(null, id)
            } else {
                if (staffSession.userId() != owner) return@launch
                runtime.staff.pendingHrefOwner.value = owner
                runtime.staff.pendingHref.value = route.ifBlank { "/notifications" }
            }
        }
    }

    private fun shareAttachment(path: String) {
        services.share(path, object : IosPermissionReceiver { override fun received(allowed: Boolean) = Unit })
    }

    private val staffDevice = object : StaffDevice {
        override suspend fun registerStaffPush(repo: StaffRepository) = Unit
        override suspend fun onStaffForeground(repo: StaffRepository) { checkStaff(repo) }
    }

    private suspend fun checkStaff(repo: StaffRepository): Boolean = staffCheck.withLock {
        val owner = staffSession.userId() ?: return@withLock true
        if (repo.client.currentAal() != "aal2") return@withLock true
        try {
            val unread = repo.client.select("notifications", "recipient_id=eq.$owner&read_at=is.null")
            if (staffSession.userId() != owner) return@withLock true
            val previous = seen.getString("staff:$owner", "").split(',').filter(String::isNotBlank).toSet()
            val ids = unread.map { it.str("id") }.filter(String::isNotBlank).toSet()
            services.removeNotifications((previous - ids).map { "staff:$it" })
            unread.filter { it.str("id").isNotBlank() && it.str("id") !in previous }.forEach {
                val arabic = mailSession.prefsFlow.value.language.tag == "ar"
                    services.postNotification(
                        "staff:${it.str("id")}", repo.i18n.t(it.str("title"), arabic),
                        it.strOrNull("body")?.let { body -> repo.i18n.t(body, arabic) }.orEmpty(),
                        it.str("href"), owner,
                    )
            }
            seen.putString("staff:$owner", ids.joinToString(","))
            true
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            false
        }
    }

    private fun mailPlatform(): MailPlatform = object : MailPlatform {
        override val deviceName = UIDevice.currentDevice.model
        override val cache = this@IosApp.cache
        override suspend fun syncPush() = Unit
        override suspend fun unregisterPush() = Unit
        override fun scheduleSync() = Unit
        override fun enqueueFlush() = Unit
        override fun cancelWork() = Unit
        override fun cancelNotifications() = services.removeNotificationsWithPrefix("mail:")

        override suspend fun clearNotifications(dao: MailDao, ids: List<String>) {
            dao.markNotificationsCleared(ids)
            services.removeNotifications(ids.map { "mail:$it" })
        }

        override suspend fun processIncomingMessages(
            dao: MailDao,
            inboxMailboxId: String,
            newUnreadInboxMessages: List<MessageSummary>,
            seedOnlyWithoutShowing: Boolean,
        ) {
            val owner = mailSession.prefsFlow.first().account?.email ?: return
            val known = dao.getAllNotified().map { it.messageId }.toSet()
            val fresh = newUnreadInboxMessages.filter { it.isUnread && it.id !in known }
            val show = !seedOnlyWithoutShowing
            val now = Clock.System.now().toEpochMilliseconds()
            val arabic = mailSession.prefsFlow.first().language.tag == "ar"
            dao.upsertNotified(fresh.map { message ->
                val sender = message.from?.firstOrNull()?.displayFull().orEmpty()
                if (show) {
                    val title = message.subject.orEmpty().ifBlank { if (arabic) "(بلا موضوع)" else "(No subject)" }
                    services.postNotification("mail:${message.id}", title, listOf(sender, message.preview).filter(String::isNotBlank).joinToString("\n"), "mail", owner)
                }
                NotifiedMessageEntity(message.id, sender, message.subject.orEmpty(), message.preview, now, show)
            })
        }
    }
}

private const val LAST_CRASH_KEY = "etsawaa.lastCrash"

private fun recordCrash(error: Throwable) {
    Defaults.standardUserDefaults.setObject(error.stackTraceToString().take(6000), LAST_CRASH_KEY)
    Defaults.standardUserDefaults.synchronize()
}

/** Saves any uncaught Kotlin error so the next launch can show it instead of a silent crash. */
@OptIn(kotlin.experimental.ExperimentalNativeApi::class)
private fun installCrashRecorder() {
    val previous = setUnhandledExceptionHook { error ->
        recordCrash(error)
        terminateWithUnhandledException(error)
    }
}

@androidx.compose.runtime.Composable
private fun StartupErrorScreen(text: String, onCopy: () -> Unit, onContinue: () -> Unit) {
    Column(
        Modifier.fillMaxSize().background(Color(0xFFF5F6F8)).padding(horizontal = 16.dp, vertical = 56.dp).verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("حدث خطأ أثناء تشغيل التطبيق", fontSize = 20.sp, color = Color(0xFF20232C))
        Text("انسخ تفاصيل الخطأ وأرسلها للدعم، ثم اضغط «متابعة» لإعادة المحاولة.", fontSize = 14.sp, color = Color(0xFF626875))
        Button(onClick = onCopy) { Text("نسخ تفاصيل الخطأ") }
        OutlinedButton(onClick = onContinue) { Text("متابعة") }
        Text(text, fontSize = 11.sp, color = Color(0xFF626875))
    }
}
