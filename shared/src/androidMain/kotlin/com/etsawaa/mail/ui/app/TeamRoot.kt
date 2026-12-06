package com.etsawaa.mail.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.staff.LocalTr
import com.etsawaa.mail.staff.StaffAuthViewModel
import com.etsawaa.mail.staff.StaffStage
import com.etsawaa.mail.staff.Tr
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import com.etsawaa.mail.ui.staff.LocalStaff
import com.etsawaa.mail.ui.staff.LocalToast
import com.etsawaa.mail.ui.staff.PageHost
import com.etsawaa.mail.ui.staff.rows
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/**
 * Root of the team app: the linking flow until both accounts are linked, then the shell with every page.
 * [mailContent] draws the mail (existing mail UI, restyled by the theme).
 */
@Composable
fun TeamRoot(
    staffVm: StaffAuthViewModel,
    arabic: Boolean,
    isDark: Boolean,
    mailLinked: Boolean,
    mailEmail: String?,
    mailBusy: Boolean,
    mailError: String?,
    mailUnread: Int,
    onToggleTheme: () -> Unit,
    onToggleLanguage: () -> Unit,
    onStatusBarHero: (Boolean) -> Unit = {},
    onMailSignIn: (String, String) -> Unit,
    mailContent: @Composable () -> Unit,
    accountExtras: AccountExtras,
) {
    val staff by staffVm.state.collectAsState()
    val repoContext = androidx.compose.ui.platform.LocalContext.current
    val repo = staffVm.repo
    val tr = remember(arabic) { Tr(repo.i18n, arabic) }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val toast: (String) -> Unit = { msg -> scope.launch { snackbar.currentSnackbarHostState().showSnackbar(msg) } }
    CompositionLocalProvider(
        LocalTr provides tr,
        LocalStaff provides repo,
        LocalToast provides toast,
        LocalAppActions provides AppActions(isDark, arabic, onToggleTheme, onToggleLanguage, onStatusBarHero),
        LocalAccountExtras provides accountExtras,
    ) {
        Box(Modifier.fillMaxSize().background(pal.surfaceBackground)) {
            val staffReady = staff.stage == StaffStage.READY
            when {
                staff.stage == StaffStage.CHECKING -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Loading(); Box(Modifier.align(Alignment.TopEnd).padding(16.dp)) { ThemeLangButtons() } }
                !(staffReady && mailLinked) -> LinkingFlow(
                    staff = staff,
                    staffLinked = staffReady,
                    mailLinked = mailLinked,
                    mailEmail = mailEmail,
                    mailBusy = mailBusy,
                    mailError = mailError,
                    cb = LinkingCallbacks(
                        staffSignIn = staffVm::signIn,
                        staffStartSetup = staffVm::startSetup,
                        staffToCode = staffVm::toCode,
                        staffVerify = staffVm::verify,
                        staffSaveQuestion = staffVm::saveQuestion,
                        staffStartRecovery = staffVm::startRecovery,
                        staffResend = staffVm::sendRecoveryCode,
                        staffCheckRecovery = staffVm::checkRecoveryCode,
                        staffFinishRecovery = staffVm::finishRecovery,
                        staffCancelRecovery = staffVm::cancelRecovery,
                        staffSignOut = staffVm::signOut,
                        staffClearError = staffVm::clearError,
                        mailSignIn = onMailSignIn,
                    ),
                )
                else -> {
                    val nav = androidx.compose.runtime.saveable.rememberSaveable(saver = androidx.compose.runtime.saveable.listSaver<Nav, String>(
                        save = { n -> n.stack.map { it.page.name + "|" + it.arg.orEmpty() } },
                        restore = { saved -> Nav(Route(Page.HOME)).apply { stack.clear(); saved.forEach { entry -> val parts = entry.split("|", limit = 2); stack.add(Route(Page.valueOf(parts[0]), parts.getOrNull(1)?.ifBlank { null })) } } }
                    )) { Nav(Route(Page.HOME)) }
                    val pageState = androidx.compose.runtime.saveable.rememberSaveableStateHolder()
                    val profile by repo.profile.collectAsState()
                    val hidden by repo.hiddenPages.collectAsState()
                    val settings = rows("system_settings")
                    val me = profile?.str("id")
                    val primary = settings.rows.firstOrNull { it.str("key") == "primary_admin" }?.strOrNull("value")?.trim('"')
                    val notifications = rows("notifications")
                    val notifUnread = notifications.rows.count { it.str("recipient_id") == me && it.strOrNull("read_at") == null }
                    val role = profile?.str("role")
                    val hasEmployeeRecord = if (com.etsawaa.mail.staff.Roles.isAdmin(role)) {
                        rows("employees").rows.any { it.str("id") == me }
                    } else false
                    val viewer = Viewer(role, me != null && me == primary, hidden, hasEmployeeRecord)
                    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
                    androidx.compose.runtime.DisposableEffect(owner) {
                        val catchUp = {
                            scope.launch { runCatching {
                                repo.command("ensure_cycle", kotlinx.serialization.json.buildJsonObject { put("day", kotlinx.serialization.json.JsonPrimitive(java.time.LocalDate.now(java.time.ZoneId.of("Africa/Cairo")).toString())) })
                                if (com.etsawaa.mail.notifications.PushManager.isFirebaseAvailable(repoContext)) com.etsawaa.mail.notifications.PushRegistrationWorker.enqueue(repoContext, com.google.firebase.messaging.FirebaseMessaging.getInstance().token.await())
                            }; repo.refreshAll() }
                            scope.launch { runCatching { val id = repo.client.userId(); if (id != null) repo.client.select("notifications", "recipient_id=eq.$id&read_at=is.null").forEach { com.etsawaa.mail.notifications.StaffNotificationWorker.enqueue(repoContext, it.str("id"), id) } } }
                        }
                        if (owner.lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) catchUp()
                        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
                            if (event == androidx.lifecycle.Lifecycle.Event.ON_RESUME) catchUp()
                        }
                        owner.lifecycle.addObserver(observer)
                        onDispose { owner.lifecycle.removeObserver(observer) }
                    }
                    LaunchedEffect(Unit) { repo.refreshAllAsync() }
                    val pendingMail by repo.pendingMailOpen.collectAsState()
                    LaunchedEffect(pendingMail) { if(pendingMail){nav.tab(Page.MAIL);repo.pendingMailOpen.value=false} }
                    val pending by repo.pendingHref.collectAsState()
                    LaunchedEffect(pending) {
                        pending?.let { href ->
                            if(repo.pendingHrefOwner.value==null || repo.pendingHrefOwner.value==me) com.etsawaa.mail.ui.staff.openHref(nav, href)
                            repo.pendingHref.value = null;repo.pendingHrefOwner.value=null
                        }
                    }
                    ProvideNav(nav, viewer) {
                        MainShell(mailUnread, notifUnread) { route ->
                            if (route.page == Page.MAIL) {
                                // Leave room for the floating bar on phones; the rail sits beside the mail on wide screens.
                                val bottom = if (isWide()) 0.dp else BottomBarSpace - 24.dp
                                Box(Modifier.fillMaxSize().background(pal.surfaceCard).padding(bottom = bottom)) { mailContent() }
                            }
                            else pageState.SaveableStateProvider(route.page.name + route.arg.orEmpty()) {
                                val requiresSiteLink = com.etsawaa.mail.ui.staff.needsSiteLink(profile)
                                if (requiresSiteLink && route.page !in setOf(Page.ACCOUNT, Page.PROFILE_SETTINGS)) {
                                    com.etsawaa.mail.ui.staff.SiteLinkRequired()
                                } else PageHost(route, notifUnread)
                            }
                        }
                    }
                }
            }
            SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).windowInsetsPadding(WindowInsets.navigationBars).padding(bottom = 96.dp)) { data ->
                Snackbar(containerColor = pal.hero, contentColor = pal.heroText) { T(data.visuals.message, color = pal.heroText) }
            }
        }
    }
}

private fun SnackbarHostState.currentSnackbarHostState() = this

/** Things the account page needs from the mail side (sign-out, settings, updates, battery). */
data class AccountExtras(
    val mailEmail: String = "",
    val mailName: String = "",
    val onMailSignOut: () -> Unit = {},
    val openMailSettings: () -> Unit = {},
    val updateVersion: String? = null,
    val updateNotes: String? = null,
    val updateProgress: Float? = null,
    val updateStatus: String? = null,
    val onCheckUpdate: () -> Unit = {},
    val onInstallUpdate: () -> Unit = {},
    val onStaffSignOut: () -> Unit = {},
)

val LocalAccountExtras = androidx.compose.runtime.staticCompositionLocalOf { AccountExtras() }
