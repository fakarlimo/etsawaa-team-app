package com.etsawaa.mail.ui.mailbox

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import com.etsawaa.mail.R
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.MailboxFolder
import com.etsawaa.mail.domain.MessageFilter
import com.etsawaa.mail.domain.MessageSummary
import com.etsawaa.mail.notifications.AppNotificationHelper
import com.etsawaa.mail.ui.components.BrandLogoImage
import com.etsawaa.mail.ui.components.EtsawaaOutlineButton
import com.etsawaa.mail.ui.components.EtsawaaPrimaryButton
import com.etsawaa.mail.ui.components.HorizontalHairline
import com.etsawaa.mail.ui.components.InitialsAvatar
import com.etsawaa.mail.ui.components.VerticalHairline
import com.etsawaa.mail.ui.components.localizedFolderName
import com.etsawaa.mail.ui.compose.ComposeScreen
import com.etsawaa.mail.ui.message.MessageReaderScreen
import com.etsawaa.mail.ui.settings.SettingsScreen
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette
import com.etsawaa.mail.ui.theme.MailIcons
import kotlinx.coroutines.launch

private fun Context.findActivity(): Activity? {
    var ctx = this
    while (ctx is ContextWrapper) {
        if (ctx is Activity) return ctx
        ctx = ctx.baseContext
    }
    return null
}

private data class FoldPostureInfo(
    val isBookPosture: Boolean = false,
    val isTabletopPosture: Boolean = false,
    val hingeLeftDp: Dp? = null,
    val hingeWidthDp: Dp = 0.dp,
)

@Composable
private fun rememberFoldPosture(): FoldPostureInfo {
    val context = LocalContext.current
    val density = LocalDensity.current
    val activity = remember(context) { context.findActivity() }
    var posture by remember { mutableStateOf(FoldPostureInfo()) }
    LaunchedEffect(activity, density) {
        if (activity == null) {
            posture = FoldPostureInfo()
            return@LaunchedEffect
        }
        WindowInfoTracker.getOrCreate(activity).windowLayoutInfo(activity).collect { layoutInfo ->
            val fold = layoutInfo.displayFeatures.filterIsInstance<FoldingFeature>().firstOrNull()
            posture = if (fold == null) {
                FoldPostureInfo()
            } else {
                val isBook = fold.orientation == FoldingFeature.Orientation.VERTICAL &&
                    (fold.state == FoldingFeature.State.HALF_OPENED || fold.isSeparating)
                val isTabletop = fold.orientation == FoldingFeature.Orientation.HORIZONTAL &&
                    fold.state == FoldingFeature.State.HALF_OPENED
                val leftDp = with(density) { fold.bounds.left.toDp() }
                val widthDp = with(density) { fold.bounds.width().toDp() }
                FoldPostureInfo(
                    isBookPosture = isBook,
                    isTabletopPosture = isTabletop,
                    hingeLeftDp = if (isBook) leftDp else null,
                    hingeWidthDp = widthDp,
                )
            }
        }
    }
    return posture
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AdaptiveMailShell(
    uiState: MailboxUiState,
    messages: List<MessageSummary>,
    viewModel: MailViewModel,
    suppressNotificationPrompt: Boolean = false,
) {
    val palette = LocalEtsawaaPalette.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }
    val foldPosture = rememberFoldPosture()

    val notifPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) {
        viewModel.markNotificationPermissionPromptHandled()
    }

    LaunchedEffect(uiState.snackbarMessage) {
        val msg = uiState.snackbarMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearSnackbar()
        }
    }

    val showNotifRationale = !suppressNotificationPrompt &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        uiState.prefs.isSignedIn &&
        !uiState.prefs.askedNotificationPermission &&
        !AppNotificationHelper.hasNotificationPermission(context)

    val currentFolder = uiState.mailboxes.firstOrNull { it.id == uiState.selectedMailboxId }

    var showBatchMoveSheet by remember { mutableStateOf(false) }
    // null = closed, "" = new group, otherwise the group id being edited
    var groupEditorId by remember { mutableStateOf<String?>(null) }
    var showBatchDestroyConfirm by remember { mutableStateOf(false) }

    val actions=com.etsawaa.mail.ui.app.LocalAppActions.current
    androidx.compose.runtime.SideEffect { actions.statusBarHero(false) }
    val mailDensity = LocalDensity.current
    val mailDirection = LocalLayoutDirection.current
    var mailWindowLeft by remember { mutableStateOf(0.dp) }
    BoxWithConstraints(
        modifier = Modifier.onGloballyPositioned { coordinates -> mailWindowLeft = with(mailDensity) { coordinates.positionInWindow().x.toDp() } }
            .fillMaxSize()
            .background(palette.surfaceCard)
            .statusBarsPadding()
            .navigationBarsPadding()
            .testTag("adaptive_mail_shell"),
    ) {
        val totalWidth = maxWidth
        val paneCount = when {
            totalWidth >= 900.dp -> 3
            totalWidth >= 600.dp || foldPosture.isBookPosture -> 2
            else -> 1
        }

        val detailComposable: @Composable (showBackBtn: Boolean) -> Unit = { showBack ->
            Column(Modifier.fillMaxSize()) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) { com.etsawaa.mail.ui.app.ThemeLangButtons() }
                when (uiState.detailPaneMode) {
                DetailPaneMode.COMPOSE -> {
                    val draft = uiState.composeDraft
                    if (draft != null) {
                        ComposeScreen(
                            mode = uiState.composeMode,
                            initialDraft = draft,
                            isSending = uiState.isSending,
                            draftSavingState = uiState.draftSavingState,
                            errorMessage = uiState.composeError,
                            onAutoSaveDraft = viewModel::autoSaveComposeDraft,
                            onCloseSavingDraft = viewModel::closeComposeSavingDraft,
                            onDiscardDraft = viewModel::discardComposeDraft,
                            onPickAttachments = viewModel::uploadComposeAttachments,
                            onRemoveAttachment = viewModel::removeComposeAttachment,
                            onSend = viewModel::sendComposeMessage,
                            loadDirectory = viewModel::staffDirectory,
                        )
                    }
                }
                DetailPaneMode.SETTINGS -> {
                    val acct = uiState.prefs.account
                    SettingsScreen(
                        settingsData = uiState.settingsData,
                        accountEmail = acct?.email.orEmpty(),
                        initialDisplayName = acct?.name.orEmpty(),
                        initialSignature = acct?.signature.orEmpty(),
                        currentLang = uiState.prefs.language,
                        currentTheme = uiState.prefs.themeMode,
                        pushActive = uiState.pushActiveOnDevice,
                        showBackButton = showBack,
                        sectionMessage = uiState.settingsBanner,
                        availableUpdate = uiState.availableUpdate,
                        updateStatusMessage = uiState.updateStatusMessage,
                        isBusy = uiState.isSettingsBusy,
                        onBack = viewModel::navigateBackToList,
                        onSaveProfile = viewModel::saveProfile,
                        onChangePassword = viewModel::changePassword,
                        onSaveVacation = viewModel::saveVacation,
                        onSelectLanguage = viewModel::setLanguage,
                        onSelectTheme = viewModel::setThemeMode,
                        onCheckUpdates = viewModel::checkUpdates,
                        onInstallUpdate = viewModel::downloadAndInstallUpdate,
                        onSignOut = viewModel::signOut,
                    )
                }
                DetailPaneMode.READER -> {
                    MessageReaderScreen(
                        detail = uiState.messageDetail,
                        isLoading = uiState.isLoadingDetail,
                        currentMailbox = currentFolder,
                        allMailboxes = uiState.mailboxes,
                        lang = uiState.prefs.language,
                        showBackButton = showBack,
                        onBack = viewModel::navigateBackToList,
                        onReply = { viewModel.startReply(it, replyAll = false) },
                        onReplyAll = { viewModel.startReply(it, replyAll = true) },
                        onForward = viewModel::startForward,
                        onToggleStar = viewModel::toggleStarDetail,
                        onMarkUnread = viewModel::markDetailUnread,
                        onSpamToggle = viewModel::toggleSpamDetail,
                        onDeleteOrDestroy = viewModel::deleteOrDestroyDetail,
                        onMoveToFolder = viewModel::moveDetailToFolder,
                        onShowRemoteImages = viewModel::showRemoteImagesForDetail,
                        onOpenAttachment = viewModel::openAttachment,
                        onSaveAttachment = viewModel::saveAttachment,
                    )
                }
                }
            }
        }

        when (paneCount) {
            1 -> {
                val drawerState = rememberDrawerState(DrawerValue.Closed)

                BackHandler(enabled = drawerState.isOpen || uiState.selectedIds.isNotEmpty() || uiState.mobileScreen != MobileScreen.LIST) {
                    when {
                        drawerState.isOpen -> scope.launch { drawerState.close() }
                        uiState.selectedIds.isNotEmpty() -> viewModel.clearSelection()
                        uiState.mobileScreen == MobileScreen.COMPOSE -> {
                            val d = uiState.composeDraft
                            if (d != null) viewModel.closeComposeSavingDraft(d) else viewModel.navigateBackToList()
                        }
                        else -> viewModel.navigateBackToList()
                    }
                }

                ModalNavigationDrawer(
                    drawerState = drawerState,
                    gesturesEnabled = uiState.mobileScreen == MobileScreen.LIST,
                    drawerContent = {
                        ModalDrawerSheet(
                            drawerContainerColor = palette.surfaceBackground,
                            drawerShape = RoundedCornerShape(0.dp),
                            modifier = Modifier.width(284.dp),
                        ) {
                            FolderSidebarPane(
                                uiState = uiState,
                                onCompose = {
                                    scope.launch { drawerState.close() }
                                    viewModel.startNewCompose()
                                },
                                onSelectFolder = { id ->
                                    scope.launch { drawerState.close() }
                                    viewModel.selectMailbox(id)
                                },
                                onNewGroup = { groupEditorId = "" },
                                onEditGroup = { groupEditorId = it },
                                onOpenSettings = {
                                    scope.launch { drawerState.close() }
                                    viewModel.openSettings()
                                },
                                onSignOut = {
                                    scope.launch { drawerState.close() }
                                    viewModel.signOut()
                                },
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    },
                ) {
                    when (uiState.mobileScreen) {
                        MobileScreen.LIST -> {
                            Box(Modifier.fillMaxSize()) {
                                MessageListPane(
                                    uiState = uiState,
                                    currentFolder = currentFolder,
                                    messages = messages,
                                    showMenuAndSettingsIcons = true,
                                    onOpenDrawer = { scope.launch { drawerState.open() } },
                                    onOpenSettings = viewModel::openSettings,
                                    onRefresh = { viewModel.refreshActiveFolder(showSpinner = true) },
                                    onSearchChange = viewModel::updateSearchQuery,
                                    onToggleSearchAll = viewModel::setSearchAllFolders,
                                    onSelectFilter = viewModel::setFilter,
                                    onRowClick = viewModel::onMessageRowClick,
                                    onRowLongClick = viewModel::toggleSelection,
                                    onToggleStar = viewModel::toggleStarFromRow,
                                    onLoadMore = viewModel::loadMoreMessages,
                                    onClearSelection = viewModel::clearSelection,
                                    onBatchAction = { act ->
                                        if (act == "destroy_prompt") showBatchDestroyConfirm = true
                                        else if (act == "move_prompt") showBatchMoveSheet = true
                                        else if (act == "select_all") viewModel.selectAllMessages()
                                        else viewModel.performBatchAction(act)
                                    },
                                    modifier = Modifier.fillMaxSize(),
                                )

                                // Crisp floating Compose CTA on 1-pane phones
                                if (uiState.selectedIds.isEmpty()) {
                                    EtsawaaPrimaryButton(
                                        text = stringResource(R.string.compose),
                                        leadingIcon = MailIcons.Compose,
                                        onClick = viewModel::startNewCompose,
                                        modifier = Modifier
                                            .align(Alignment.BottomEnd)
                                            .padding(18.dp)
                                            .testTag("fab_compose"),
                                    )
                                }
                            }
                        }
                        MobileScreen.READER, MobileScreen.COMPOSE, MobileScreen.SETTINGS -> {
                            detailComposable(true)
                        }
                    }
                }
            }

            2 -> {
                BackHandler(enabled = uiState.selectedIds.isNotEmpty() || uiState.detailPaneMode != DetailPaneMode.READER) {
                    when {
                        uiState.selectedIds.isNotEmpty() -> viewModel.clearSelection()
                        uiState.detailPaneMode == DetailPaneMode.COMPOSE -> {
                            val d = uiState.composeDraft
                            if (d != null) viewModel.closeComposeSavingDraft(d) else viewModel.navigateBackToList()
                        }
                        else -> viewModel.navigateBackToList()
                    }
                }

                // If foldable Book posture hinge is detected, align left split right to the physical hinge!
                val listPaneWidth = if (foldPosture.isBookPosture && foldPosture.hingeLeftDp != null) {
                    (if (mailDirection == LayoutDirection.Rtl) mailWindowLeft + totalWidth - foldPosture.hingeLeftDp - foldPosture.hingeWidthDp - 65.dp else foldPosture.hingeLeftDp - mailWindowLeft - 65.dp).coerceIn(200.dp, (totalWidth - 240.dp).coerceAtLeast(200.dp))
                } else {
                    296.dp
                }

                Row(modifier = Modifier.fillMaxSize()) {
                    CompactFolderRail(
                        uiState = uiState,
                        onCompose = viewModel::startNewCompose,
                        onSelectFolder = viewModel::selectMailbox,
                        onOpenSettings = viewModel::openSettings,
                        modifier = Modifier
                            .width(64.dp)
                            .fillMaxHeight(),
                    )
                    VerticalHairline()
                    MessageListPane(
                        uiState = uiState,
                        currentFolder = currentFolder,
                        messages = messages,
                        showMenuAndSettingsIcons = false,
                        onOpenDrawer = {},
                        onOpenSettings = viewModel::openSettings,
                        onRefresh = { viewModel.refreshActiveFolder(showSpinner = true) },
                        onSearchChange = viewModel::updateSearchQuery,
                        onToggleSearchAll = viewModel::setSearchAllFolders,
                        onSelectFilter = viewModel::setFilter,
                        onRowClick = viewModel::onMessageRowClick,
                        onRowLongClick = viewModel::toggleSelection,
                        onToggleStar = viewModel::toggleStarFromRow,
                        onLoadMore = viewModel::loadMoreMessages,
                        onClearSelection = viewModel::clearSelection,
                        onBatchAction = { act ->
                            if (act == "destroy_prompt") showBatchDestroyConfirm = true
                            else if (act == "move_prompt") showBatchMoveSheet = true
                            else if (act == "select_all") viewModel.selectAllMessages()
                            else viewModel.performBatchAction(act)
                        },
                        modifier = Modifier
                            .width(listPaneWidth)
                            .fillMaxHeight(),
                    )
                    if (foldPosture.isBookPosture && foldPosture.hingeWidthDp > 1.dp) {
                        Spacer(Modifier.width(foldPosture.hingeWidthDp).fillMaxHeight().background(palette.surfaceBackground))
                    } else {
                        VerticalHairline()
                    }
                    Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                        detailComposable(uiState.detailPaneMode != DetailPaneMode.READER)
                    }
                }
            }

            else -> {
                // 3-Pane Desktop/Tablet Landscape Shell (>= 900.dp)
                BackHandler(enabled = uiState.selectedIds.isNotEmpty() || uiState.detailPaneMode != DetailPaneMode.READER) {
                    when {
                        uiState.selectedIds.isNotEmpty() -> viewModel.clearSelection()
                        uiState.detailPaneMode == DetailPaneMode.COMPOSE -> {
                            val d = uiState.composeDraft
                            if (d != null) viewModel.closeComposeSavingDraft(d) else viewModel.navigateBackToList()
                        }
                        else -> viewModel.navigateBackToList()
                    }
                }

                Row(modifier = Modifier.fillMaxSize()) {
                    FolderSidebarPane(
                        uiState = uiState,
                        onCompose = viewModel::startNewCompose,
                        onSelectFolder = viewModel::selectMailbox,
                        onOpenSettings = viewModel::openSettings,
                        onSignOut = viewModel::signOut,
                        onNewGroup = { groupEditorId = "" },
                        onEditGroup = { groupEditorId = it },
                        modifier = Modifier
                            .width(228.dp)
                            .fillMaxHeight(),
                    )
                    VerticalHairline()
                    MessageListPane(
                        uiState = uiState,
                        currentFolder = currentFolder,
                        messages = messages,
                        showMenuAndSettingsIcons = false,
                        onOpenDrawer = {},
                        onOpenSettings = viewModel::openSettings,
                        onRefresh = { viewModel.refreshActiveFolder(showSpinner = true) },
                        onSearchChange = viewModel::updateSearchQuery,
                        onToggleSearchAll = viewModel::setSearchAllFolders,
                        onSelectFilter = viewModel::setFilter,
                        onRowClick = viewModel::onMessageRowClick,
                        onRowLongClick = viewModel::toggleSelection,
                        onToggleStar = viewModel::toggleStarFromRow,
                        onLoadMore = viewModel::loadMoreMessages,
                        onClearSelection = viewModel::clearSelection,
                        onBatchAction = { act ->
                            if (act == "destroy_prompt") showBatchDestroyConfirm = true
                            else if (act == "move_prompt") showBatchMoveSheet = true
                            else if (act == "select_all") viewModel.selectAllMessages()
                            else viewModel.performBatchAction(act)
                        },
                        modifier = Modifier
                            .width(340.dp)
                            .fillMaxHeight(),
                    )
                    VerticalHairline()
                    Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                        detailComposable(uiState.detailPaneMode != DetailPaneMode.READER)
                    }
                }
            }
        }

        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(16.dp),
        ) { data ->
            Snackbar(
                snackbarData = data,
                containerColor = palette.textPrimary,
                contentColor = palette.surfaceCard,
                shape = RoundedCornerShape(8.dp),
            )
        }
    }

    groupEditorId?.let { editingId ->
        val group = uiState.mailboxes.firstOrNull { it.id == editingId && it.role == null }
        GroupEditorDialog(
            group = group,
            onSave = { name, color, done -> viewModel.saveGroup(if (group == null) "create" else "edit", group?.id, name, color, done) },
            onDelete = { done -> viewModel.saveGroup("delete", group?.id, null, null, done) },
            onClose = { groupEditorId = null },
        )
    }

    // Batch Move-to Bottom Sheet
    if (showBatchMoveSheet) {
        ModalBottomSheet(
            onDismissRequest = { showBatchMoveSheet = false },
            containerColor = palette.surfaceElevated,
        ) {
            Column(modifier = Modifier.padding(bottom = 24.dp)) {
                Text(
                    text = stringResource(R.string.move_to),
                    style = MaterialTheme.typography.titleLarge,
                    color = palette.textPrimary,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
                )
                HorizontalHairline()
                uiState.mailboxes
                    .filter { it.id != currentFolder?.id && it.role != "drafts" }
                    .forEach { box ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    showBatchMoveSheet = false
                                    viewModel.performBatchAction("move", box.id)
                                }
                                .padding(horizontal = 20.dp, vertical = 14.dp),
                        ) {
                            Icon(MailIcons.forFolderRole(box.role), contentDescription = null, tint = mailboxTint(box, palette.textMuted))
                            Text(
                                text = localizedFolderName(box),
                                style = MaterialTheme.typography.bodyLarge,
                                color = palette.textPrimary,
                            )
                        }
                    }
            }
        }
    }

    // Batch Delete Forever Confirmation
    if (showBatchDestroyConfirm) {
        AlertDialog(
            onDismissRequest = { showBatchDestroyConfirm = false },
            containerColor = palette.surfaceElevated,
            title = { Text(stringResource(R.string.delete_forever), color = palette.textPrimary) },
            text = { Text(stringResource(R.string.confirm_delete_forever), color = palette.textBody) },
            confirmButton = {
                TextButton(onClick = {
                    showBatchDestroyConfirm = false
                    viewModel.performBatchAction("destroy")
                }) {
                    Text(stringResource(R.string.delete_forever), color = palette.statusDanger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showBatchDestroyConfirm = false }) {
                    Text(stringResource(R.string.cancel), color = palette.textMuted)
                }
            },
        )
    }

    // First-run Android 13+ Notification Rationale Dialog
    if (showNotifRationale) {
        AlertDialog(
            onDismissRequest = { viewModel.markNotificationPermissionPromptHandled() },
            containerColor = palette.surfaceElevated,
            title = {
                Text(
                    text = stringResource(R.string.notif_rationale_title),
                    color = palette.textPrimary,
                    fontWeight = FontWeight.Bold,
                )
            },
            text = {
                Text(
                    text = stringResource(R.string.notif_rationale_body),
                    color = palette.textBody,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        } else {
                            viewModel.markNotificationPermissionPromptHandled()
                        }
                    },
                    modifier = Modifier.testTag("notif_allow_button"),
                ) {
                    Text(stringResource(R.string.notif_allow), color = palette.brandActionText, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { viewModel.markNotificationPermissionPromptHandled() },
                    modifier = Modifier.testTag("notif_not_now_button"),
                ) {
                    Text(stringResource(R.string.notif_not_now), color = palette.textMuted)
                }
            },
        )
    }
}

@Composable
private fun FolderSidebarPane(
    uiState: MailboxUiState,
    onCompose: () -> Unit,
    onSelectFolder: (String) -> Unit,
    onOpenSettings: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
    onNewGroup: () -> Unit = {},
    onEditGroup: (String) -> Unit = {},
) {
    val palette = LocalEtsawaaPalette.current
    val acct = uiState.prefs.account
    Column(
        modifier = modifier
            .background(palette.surfaceBackground)
            .testTag("folder_sidebar"),
    ) {
        // Brand Header + Compose CTA
        Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 16.dp)) {
            BrandLogoImage(width = 122.dp)
            Spacer(Modifier.height(16.dp))
            EtsawaaPrimaryButton(
                text = stringResource(R.string.compose),
                leadingIcon = MailIcons.Compose,
                onClick = onCompose,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sidebar_compose_button"),
            )
        }

        // Folder List
        LazyColumn(
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
            modifier = Modifier.weight(1f),
        ) {
            items(uiState.mailboxes, key = { it.id }) { box ->
                val active = box.id == uiState.selectedMailboxId && uiState.detailPaneMode != DetailPaneMode.SETTINGS
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 46.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (active) palette.brandSoft else Color.Transparent)
                        .clickable { onSelectFolder(box.id) }
                        .padding(horizontal = 12.dp, vertical = 8.dp)
                        .testTag("folder_item_${box.role ?: box.id}"),
                ) {
                    Icon(
                        imageVector = MailIcons.forFolderRole(box.role),
                        contentDescription = null,
                        tint = mailboxTint(box, if (active) palette.brandActionText else palette.textMuted),
                        modifier = Modifier.size(19.dp),
                    )
                    Text(
                        text = localizedFolderName(box),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = if (active || box.showUnreadBadge) FontWeight.Bold else FontWeight.Medium,
                        color = if (active) palette.brandActionText else palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (box.showUnreadBadge) {
                        Text(
                            text = box.unreadEmails.toString(),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = if (active) palette.brandActionText else palette.textPrimary,
                        )
                    }
                    if (box.role == null) {
                        Icon(
                            com.etsawaa.mail.ui.kit.AppIcons.Edit,
                            contentDescription = stringResource(R.string.edit_group) + " " + box.name,
                            tint = palette.textMuted,
                            modifier = Modifier.size(28.dp).clip(RoundedCornerShape(6.dp)).clickable { onEditGroup(box.id) }.padding(6.dp),
                        )
                    }
                }
            }
            item(key = "manage-groups") {
                TextButton(onClick = onNewGroup, modifier = Modifier.padding(horizontal = 6.dp)) {
                    Icon(com.etsawaa.mail.ui.kit.AppIcons.Plus, null, tint = palette.brandAction, modifier = Modifier.size(16.dp))
                    Text(stringResource(R.string.new_group), style = MaterialTheme.typography.labelMedium, color = palette.brandAction, modifier = Modifier.padding(start = 6.dp))
                }
            }
        }

        HorizontalHairline()

        // Account Footer
        Column(modifier = Modifier.padding(12.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                InitialsAvatar(name = acct?.name, email = acct?.email, size = 36.dp)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = acct?.name.orEmpty(),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Text(
                            text = acct?.email.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = palette.textMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                val settingsSelected = uiState.detailPaneMode == DetailPaneMode.SETTINGS
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .weight(1f)
                        .height(42.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (settingsSelected) palette.brandSoft else palette.surfaceCard)
                        .border(1.dp, if (settingsSelected) palette.brandAction else palette.borderStrong, RoundedCornerShape(8.dp))
                        .clickable(onClick = onOpenSettings)
                        .testTag("sidebar_settings_button"),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(MailIcons.Settings, contentDescription = null, tint = palette.textPrimary, modifier = Modifier.size(16.dp))
                        Text(
                            text = stringResource(R.string.settings),
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.textPrimary,
                            maxLines = 1,
                        )
                    }
                }
                IconButton(
                    onClick = onSignOut,
                    modifier = Modifier
                        .size(42.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(palette.surfaceCard)
                        .border(1.dp, palette.borderStrong, RoundedCornerShape(8.dp))
                        .testTag("sidebar_signout_button"),
                ) {
                    Icon(MailIcons.LogOut, contentDescription = stringResource(R.string.sign_out), tint = palette.textMuted, modifier = Modifier.size(17.dp))
                }
            }
        }
    }
}

@Composable
private fun CompactFolderRail(
    uiState: MailboxUiState,
    onCompose: () -> Unit,
    onSelectFolder: (String) -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalEtsawaaPalette.current

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = modifier
            .background(palette.surfaceBackground)
            .padding(vertical = 12.dp)
            .testTag("compact_folder_rail"),
    ) {
        IconButton(
            onClick = onCompose,
            modifier = Modifier
                .size(46.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(palette.brandAction)
                .testTag("rail_compose_button"),
        ) {
            Icon(MailIcons.Compose, contentDescription = stringResource(R.string.compose), tint = Color.White, modifier = Modifier.size(20.dp))
        }

        Spacer(Modifier.height(14.dp))

        LazyColumn(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.weight(1f),
        ) {
            items(uiState.mailboxes, key = { it.id }) { box ->
                val active = box.id == uiState.selectedMailboxId && uiState.detailPaneMode != DetailPaneMode.SETTINGS
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(48.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (active) palette.brandSoft else Color.Transparent)
                        .clickable { onSelectFolder(box.id) }
                        .testTag("rail_folder_${box.role ?: box.id}"),
                ) {
                    Icon(
                        imageVector = MailIcons.forFolderRole(box.role),
                        contentDescription = localizedFolderName(box),
                        tint = mailboxTint(box, if (active) palette.brandActionText else palette.textMuted),
                        modifier = Modifier.size(21.dp),
                    )
                    if (box.showUnreadBadge) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(8.dp)
                                .size(8.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(palette.brandAction),
                        )
                    }
                }
            }
        }

        HorizontalHairline(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))

        IconButton(
            onClick = onOpenSettings,
            modifier = Modifier
                .size(46.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(if (uiState.detailPaneMode == DetailPaneMode.SETTINGS) palette.brandSoft else Color.Transparent)
                .testTag("rail_settings_button"),
        ) {
            Icon(
                imageVector = MailIcons.Settings,
                contentDescription = stringResource(R.string.settings),
                tint = if (uiState.detailPaneMode == DetailPaneMode.SETTINGS) palette.brandActionText else palette.textMuted,
                modifier = Modifier.size(21.dp),
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MessageListPane(
    uiState: MailboxUiState,
    currentFolder: MailboxFolder?,
    messages: List<MessageSummary>,
    showMenuAndSettingsIcons: Boolean,
    onOpenDrawer: () -> Unit,
    onOpenSettings: () -> Unit,
    onRefresh: () -> Unit,
    onSearchChange: (String) -> Unit,
    onToggleSearchAll: (Boolean) -> Unit,
    onSelectFilter: (MessageFilter) -> Unit,
    onRowClick: (MessageSummary) -> Unit,
    onRowLongClick: (String) -> Unit,
    onToggleStar: (MessageSummary) -> Unit,
    onLoadMore: () -> Unit,
    onClearSelection: () -> Unit,
    onBatchAction: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalEtsawaaPalette.current
    val inTrash = currentFolder?.role == "trash"
    val inSpam = currentFolder?.role == "junk"
    val inSentOrDrafts = currentFolder?.role == "sent" || currentFolder?.role == "drafts"

    Column(
        modifier = modifier
            .background(palette.surfaceCard)
            .testTag("message_list_pane"),
    ) {
        // Header OR Multi-select Batch Toolbar
        if (uiState.selectedIds.isNotEmpty()) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp)
                    .background(palette.brandSoft)
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 6.dp)
                    .testTag("batch_action_bar"),
            ) {
                IconButton(onClick = onClearSelection) {
                    Icon(MailIcons.Close, contentDescription = stringResource(R.string.clear_selection), tint = palette.textPrimary)
                }
                Text(
                    text = androidx.compose.ui.res.pluralStringResource(R.plurals.selected_count, uiState.selectedIds.size, uiState.selectedIds.size),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                    modifier = Modifier.padding(end = 6.dp),
                )
                IconButton(onClick = { onBatchAction("select_all") }, enabled = !uiState.selectingAll) {
                    Icon(com.etsawaa.mail.ui.kit.AppIcons.Clipboard, contentDescription = stringResource(R.string.select_all_messages), tint = palette.textPrimary)
                }
                IconButton(onClick = { onBatchAction("seen") }) {
                    Icon(MailIcons.MailOpen, contentDescription = stringResource(R.string.mark_read), tint = palette.textPrimary)
                }
                IconButton(onClick = { onBatchAction("unread") }) {
                    Icon(MailIcons.MailUnread, contentDescription = stringResource(R.string.mark_unread), tint = palette.textPrimary)
                }
                IconButton(onClick = { onBatchAction("flag") }) {
                    Icon(MailIcons.StarOutline, contentDescription = stringResource(R.string.star), tint = palette.textPrimary)
                }
                IconButton(onClick = { onBatchAction("move_prompt") }) {
                    Icon(MailIcons.Folder, contentDescription = stringResource(R.string.move_to), tint = palette.textPrimary)
                }
                IconButton(onClick = { onBatchAction(if (inSpam) "notspam" else "spam") }) {
                    Icon(
                        imageVector = if (inSpam) MailIcons.NotSpam else MailIcons.Spam,
                        contentDescription = stringResource(if (inSpam) R.string.not_spam else R.string.report_spam),
                        tint = palette.textPrimary,
                    )
                }
                IconButton(onClick = { onBatchAction(if (inTrash) "destroy_prompt" else "trash") }) {
                    Icon(
                        imageVector = MailIcons.Trash,
                        contentDescription = stringResource(if (inTrash) R.string.delete_forever else R.string.move_to_trash),
                        tint = palette.statusDanger,
                    )
                }
            }
        } else {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(64.dp)
                    .padding(horizontal = 8.dp),
            ) {
                if (showMenuAndSettingsIcons) {
                    IconButton(onClick = onOpenDrawer, modifier = Modifier.testTag("open_drawer_button")) {
                        Icon(MailIcons.Menu, contentDescription = stringResource(R.string.menu), tint = palette.textPrimary)
                    }
                } else {
                    Spacer(Modifier.width(8.dp))
                }
                Text(
                    text = if (currentFolder != null) localizedFolderName(currentFolder) else stringResource(R.string.role_inbox),
                    style = MaterialTheme.typography.headlineSmall,
                    color = palette.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                com.etsawaa.mail.ui.app.ThemeLangButtons()
                IconButton(onClick = onRefresh, modifier = Modifier.testTag("refresh_folder_button")) {
                    Icon(MailIcons.Refresh, contentDescription = stringResource(R.string.refresh), tint = palette.textMuted, modifier = Modifier.size(19.dp))
                }
                if (showMenuAndSettingsIcons) {
                    IconButton(onClick = onOpenSettings, modifier = Modifier.testTag("header_settings_button")) {
                        Icon(MailIcons.Settings, contentDescription = stringResource(R.string.settings), tint = palette.textMuted, modifier = Modifier.size(20.dp))
                    }
                }
            }
        }

        if (uiState.isRefreshing) {
            LinearProgressIndicator(
                color = palette.brandAction,
                trackColor = palette.brandSoft,
                modifier = Modifier.fillMaxWidth().height(2.dp),
            )
        } else {
            HorizontalHairline()
        }

        // Search Box & Filter Chips
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.surfaceBackground)
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(44.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(palette.surfaceCard)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp))
                    .padding(horizontal = 12.dp),
            ) {
                Icon(MailIcons.Search, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(17.dp))
                Box(modifier = Modifier.weight(1f)) {
                    if (uiState.searchQuery.isEmpty()) {
                        Text(
                            text = stringResource(R.string.search),
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.textFaint,
                            maxLines = 1,
                        )
                    }
                    BasicTextField(
                        value = uiState.searchQuery,
                        onValueChange = onSearchChange,
                        singleLine = true,
                        cursorBrush = SolidColor(palette.brandAction),
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = palette.textPrimary),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("search_input"),
                    )
                }
                if (uiState.searchQuery.isNotEmpty()) {
                    IconButton(
                        onClick = { onSearchChange("") },
                        modifier = Modifier.size(32.dp),
                    ) {
                        Icon(MailIcons.Close, contentDescription = stringResource(R.string.clear_search), tint = palette.textMuted, modifier = Modifier.size(16.dp))
                    }
                }
            }

            Spacer(Modifier.height(8.dp))

            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
            ) {
                val filterItems = listOf(
                    MessageFilter.ALL to stringResource(R.string.filter_all),
                    MessageFilter.UNREAD to stringResource(R.string.filter_unread),
                    MessageFilter.STARRED to stringResource(R.string.filter_starred),
                    MessageFilter.ATTACHMENTS to stringResource(R.string.filter_attachments),
                )
                filterItems.forEach { (flt, label) ->
                    val selected = uiState.filter == flt
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .height(34.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (selected) palette.brandAction else palette.surfaceCard)
                            .border(
                                width = 1.dp,
                                color = if (selected) palette.brandAction else palette.borderSubtle,
                                shape = RoundedCornerShape(6.dp),
                            )
                            .clickable { onSelectFilter(flt) }
                            .padding(horizontal = 12.dp)
                            .testTag("filter_chip_${flt.name.lowercase()}"),
                    ) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = if (selected) Color.White else palette.textBody,
                        )
                    }
                }

                if (uiState.searchQuery.isNotBlank()) {
                    val allActive = uiState.searchAllFolders
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .height(34.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (allActive) palette.brandSoft else palette.surfaceCard)
                            .border(
                                width = 1.dp,
                                color = if (allActive) palette.brandAction else palette.borderSubtle,
                                shape = RoundedCornerShape(6.dp),
                            )
                            .clickable { onToggleSearchAll(!allActive) }
                            .padding(horizontal = 12.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.search_all_folders),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = if (allActive) palette.brandActionText else palette.textBody,
                        )
                    }
                }
            }
        }
        HorizontalHairline()

        if (uiState.isOffline) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.statusWarningSoft)
                    .padding(horizontal = 14.dp, vertical = 6.dp),
            ) {
                Text(
                    text = stringResource(R.string.offline_banner),
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.statusWarning,
                )
            }
            HorizontalHairline()
        }

        // Message List
        if (messages.isEmpty() && !uiState.isRefreshing) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier.weight(1f).fillMaxWidth().padding(24.dp),
            ) {
                Text(
                    text = stringResource(
                        if (uiState.searchQuery.isNotBlank()) R.string.empty_search else R.string.empty_folder
                    ),
                    style = MaterialTheme.typography.bodyLarge,
                    color = palette.textFaint,
                )
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(bottom = 84.dp),
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .testTag("message_lazy_list"),
            ) {
                items(messages, key = { it.id }) { msg ->
                    val isSelectedInReader = uiState.selectedMessageId == msg.id
                    val isChecked = msg.id in uiState.selectedIds
                    MessageRowItem(
                        msg = msg,
                        lang = uiState.prefs.language,
                        showRecipientInsteadOfSender = inSentOrDrafts,
                        isSelected = isSelectedInReader || isChecked,
                        isCheckedForBatch = isChecked,
                        onClick = { onRowClick(msg) },
                        onLongClick = { onRowLongClick(msg.id) },
                        onToggleStar = { onToggleStar(msg) },
                    )
                    HorizontalHairline()
                }

                if (uiState.hasMoreMessages) {
                    item(key = "__load_more__") {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                        ) {
                            EtsawaaOutlineButton(
                                text = stringResource(R.string.load_more),
                                onClick = onLoadMore,
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MessageRowItem(
    msg: MessageSummary,
    lang: com.etsawaa.mail.domain.AppLang,
    showRecipientInsteadOfSender: Boolean,
    isSelected: Boolean,
    isCheckedForBatch: Boolean,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
    onToggleStar: () -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    val primaryParty = if (showRecipientInsteadOfSender) {
        msg.to?.firstOrNull()
    } else {
        msg.from?.firstOrNull()
    }
    val partyLabel = if (showRecipientInsteadOfSender) {
        val target = primaryParty?.displayShort().orEmpty().ifBlank { "—" }
        "${stringResource(R.string.to)}: $target"
    } else {
        primaryParty?.displayShort().orEmpty().ifBlank { "—" }
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(if (isSelected) palette.brandSoft else palette.surfaceCard)
            .combinedClickable(
                onClick = onClick,
                onLongClick = onLongClick,
            )
            .testTag("message_row_${msg.id}"),
    ) {
        // 3dp Unread / Selected Start Indicator Bar
        Box(
            modifier = Modifier
                .width(3.dp)
                .heightIn(min = 82.dp)
                .background(
                    when {
                        msg.isUnread -> palette.brandPrimary
                        isSelected -> palette.brandAction
                        else -> Color.Transparent
                    }
                ),
        )

        Row(
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier
                .weight(1f)
                .padding(start = 12.dp, end = 6.dp, top = 12.dp, bottom = 12.dp),
        ) {
            if (isCheckedForBatch) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(40.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(palette.brandAction),
                ) {
                    Icon(MailIcons.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                }
            } else {
                if (showRecipientInsteadOfSender) InitialsAvatar(primaryParty?.name, primaryParty?.email, size = 36.dp, unreadAccent = msg.isUnread)
                else com.etsawaa.mail.ui.components.SenderAvatar(primaryParty?.name, primaryParty?.email, size = 36.dp, unreadAccent = msg.isUnread)
            }

            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = partyLabel,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = if (msg.isUnread) FontWeight.Bold else FontWeight.Medium,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (msg.isDraft) {
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.draft_badge),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = palette.brandActionText,
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = EmailUtils.formatShortDate(msg.receivedAt, lang),
                        style = MaterialTheme.typography.labelSmall,
                        color = if (msg.isUnread) palette.brandActionText else palette.textMuted,
                    )
                }

                Spacer(Modifier.height(2.dp))

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = msg.subject?.takeIf { it.isNotBlank() } ?: stringResource(R.string.no_subject),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = if (msg.isUnread) FontWeight.Bold else FontWeight.Normal,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (msg.hasAttachment) {
                        Spacer(Modifier.width(6.dp))
                        Icon(
                            imageVector = MailIcons.Paperclip,
                            contentDescription = stringResource(R.string.attachments),
                            tint = palette.textMuted,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }

                Spacer(Modifier.height(2.dp))

                Text(
                    text = msg.preview.ifBlank { " " },
                    style = MaterialTheme.typography.bodySmall,
                    color = palette.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            IconButton(
                onClick = onToggleStar,
                modifier = Modifier.size(44.dp),
            ) {
                Icon(
                    imageVector = if (msg.isFlagged) MailIcons.StarFilled else MailIcons.StarOutline,
                    contentDescription = stringResource(if (msg.isFlagged) R.string.unstar else R.string.star),
                    tint = if (msg.isFlagged) palette.brandActionText else palette.textFaint,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

private fun mailboxTint(folder: MailboxFolder, fallback: Color): Color {
    val color = folder.color?.takeIf { it.matches(Regex("^#[0-9a-fA-F]{6}$")) } ?: return fallback
    return Color(android.graphics.Color.parseColor(color))
}
