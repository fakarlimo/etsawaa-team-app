package com.etsawaa.mail.ui.mailbox

import androidx.lifecycle.ViewModel
import com.etsawaa.mail.data.MailRepository
import com.etsawaa.mail.updater.AppUpdate
import org.jetbrains.compose.resources.StringResource
import com.etsawaa.mail.ui.components.MailStrings
import io.ktor.utils.io.errors.IOException
import okio.Path
import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import com.etsawaa.mail.resources.*
import androidx.lifecycle.viewModelScope
import com.etsawaa.mail.data.ApiHttpException
import com.etsawaa.mail.data.SendOutcome
import com.etsawaa.mail.data.SettingsResponse
import com.etsawaa.mail.data.StoredPrefsState
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.AppReleaseInfo
import com.etsawaa.mail.domain.AttachmentItem
import com.etsawaa.mail.domain.ComposeMode
import com.etsawaa.mail.domain.EmailAddr
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.HtmlSanitizer
import com.etsawaa.mail.domain.LocalDraftData
import com.etsawaa.mail.domain.MailboxFolder
import com.etsawaa.mail.domain.MessageDetail
import com.etsawaa.mail.domain.MessageFilter
import com.etsawaa.mail.domain.MessageSummary
import com.etsawaa.mail.domain.ThemeMode
import com.etsawaa.mail.domain.VacationConfig
import com.etsawaa.mail.updater.UpdateInstallStep
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

enum class DetailPaneMode { READER, COMPOSE, SETTINGS }
enum class MobileScreen { LIST, READER, COMPOSE, SETTINGS }

sealed class UiEffect {
    data class OpenAttachment(val file: Path, val mimeType: String) : UiEffect()
    data class SaveAttachment(val sourceFile: Path, val fileName: String, val mimeType: String) : UiEffect()
    data class HandleUpdateInstall(val step: UpdateInstallStep) : UiEffect()
}

data class MailboxUiState(
    val isReady: Boolean = false,
    val prefs: StoredPrefsState = StoredPrefsState(),
    val mailboxes: List<MailboxFolder> = emptyList(),
    val selectedMailboxId: String = "",
    val filter: MessageFilter = MessageFilter.ALL,
    val searchQuery: String = "",
    val searchAllFolders: Boolean = false,
    val selectedIds: Set<String> = emptySet(),
    val selectingAll: Boolean = false,
    val detailPaneMode: DetailPaneMode = DetailPaneMode.READER,
    val mobileScreen: MobileScreen = MobileScreen.LIST,
    val selectedMessageId: String? = null,
    val messageDetail: MessageDetail? = null,
    val isLoadingDetail: Boolean = false,
    val composeMode: ComposeMode = ComposeMode.NEW,
    val composeDraft: LocalDraftData? = null,
    val isSending: Boolean = false,
    val draftSavingState: String? = null,
    val composeError: String? = null,
    val settingsData: SettingsResponse? = null,
    val isSettingsBusy: Boolean = false,
    val settingsBanner: Pair<String, Boolean>? = null,
    val availableUpdate: AppReleaseInfo? = null,
    val updateProgress: Float? = null,
    val updateStatusMessage: String? = null,
    val isRefreshing: Boolean = false,
    val hasMoreMessages: Boolean = false,
    val currentLimit: Int = 50,
    val isOffline: Boolean = false,
    val loginSubmitting: Boolean = false,
    val loginError: String? = null,
    val snackbarMessage: String? = null,
    val pushActiveOnDevice: Boolean = false,
)

@OptIn(ExperimentalCoroutinesApi::class)
class MailViewModel internal constructor(
    private val repo: MailRepository,
    private val foreground: StateFlow<Boolean>,
    private val hasPush: () -> Boolean,
    private val readAttachment: suspend (String) -> PickedFile,
    private val updateManager: AppUpdate?,
) : ViewModel() {
    private val sessionStore = repo.sessionStore
    private lateinit var strings: MailStrings

    private val _uiState = MutableStateFlow(MailboxUiState())
    val uiState: StateFlow<MailboxUiState> = _uiState.asStateFlow()

    private val _effects = MutableSharedFlow<UiEffect>(extraBufferCapacity = 8)
    val effects: SharedFlow<UiEffect> = _effects.asSharedFlow()

    private data class ListQueryKey(
        val mailboxId: String,
        val filter: MessageFilter,
        val query: String,
        val searchAll: Boolean,
    )

    private val queryKeyFlow = MutableStateFlow(
        ListQueryKey(mailboxId = "", filter = MessageFilter.ALL, query = "", searchAll = false)
    )

    val messages: StateFlow<List<MessageSummary>> = queryKeyFlow
        .flatMapLatest { key ->
            repo.observeMessages(
                mailboxId = key.mailboxId,
                filter = key.filter,
                query = key.query,
                searchAllFolders = key.searchAll,
            )
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private var remoteSearchJob: Job? = null
    private var pendingDeepLinkMessageId: String? = null
    private var pendingDeepLinkMailboxId: String? = null

    init {
        // Observe preferences & session state
        viewModelScope.launch {
            strings = MailStrings.load()
            sessionStore.prefsFlow.collect { prefs ->
                val firebaseLoaded = hasPush()
                val wasSignedIn = _uiState.value.prefs.isSignedIn
                _uiState.update { cur ->
                    cur.copy(
                        isReady = true,
                        prefs = prefs,
                        pushActiveOnDevice = prefs.pushServerConfigured && firebaseLoaded,
                        selectedMessageId = if (!prefs.isSignedIn) null else cur.selectedMessageId,
                        messageDetail = if (!prefs.isSignedIn) null else cur.messageDetail,
                        composeDraft = if (!prefs.isSignedIn) null else cur.composeDraft,
                        mobileScreen = if (!prefs.isSignedIn) MobileScreen.LIST else cur.mobileScreen,
                        detailPaneMode = if (!prefs.isSignedIn) DetailPaneMode.READER else cur.detailPaneMode,
                    )
                }
                if (prefs.isSignedIn && !wasSignedIn) {
                    refreshActiveFolder(showSpinner = false)
                }
            }
        }

        // Observe mailboxes and auto-select Inbox when none is selected
        viewModelScope.launch {
            repo.observeMailboxes().collect { boxes ->
                val curSelected = _uiState.value.selectedMailboxId
                val validSelected = boxes.any { it.id == curSelected }
                val nextMailboxId = if (validSelected) {
                    curSelected
                } else {
                    (boxes.firstOrNull { it.role == "inbox" } ?: boxes.firstOrNull())?.id.orEmpty()
                }
                _uiState.update { it.copy(mailboxes = boxes, selectedMailboxId = nextMailboxId) }
                syncQueryKey()

                // Process pending notification deep link once signed in & mailboxes loaded
                val targetMsg = pendingDeepLinkMessageId
                if (targetMsg != null && _uiState.value.prefs.isSignedIn && boxes.isNotEmpty()) {
                    val targetBox = pendingDeepLinkMailboxId ?: nextMailboxId
                    pendingDeepLinkMessageId = null
                    pendingDeepLinkMailboxId = null
                    if (targetBox.isNotBlank()) {
                        selectMailbox(targetBox)
                    }
                    openMessage(targetMsg)
                }
            }
        }

        // One catch-up on entering foreground; pushes and user actions drive later sync.
        viewModelScope.launch {
            combine(
                sessionStore.prefsFlow,
                foreground,
            ) { prefs, fg -> prefs.isSignedIn && fg }
                .distinctUntilChanged()
                .collect { activeInForeground ->
                    if (activeInForeground) {
                        run {
                            repo.syncNow()
                                .onSuccess { _uiState.update { s -> s.copy(isOffline = false) } }
                        }
                    }
                }
        }
    }

    private fun syncQueryKey() {
        val s = _uiState.value
        queryKeyFlow.value = ListQueryKey(
            mailboxId = s.selectedMailboxId,
            filter = s.filter,
            query = s.searchQuery,
            searchAll = s.searchAllFolders,
        )
    }

    private fun str(resource: StringResource, vararg args: Any): String =
        if (::strings.isInitialized) strings[resource, _uiState.value.prefs.language, args] else ""

    fun clearSnackbar() {
        _uiState.update { it.copy(snackbarMessage = null) }
    }

    fun toggleLoginLanguage() {
        val next = if (_uiState.value.prefs.language == AppLang.EN) AppLang.AR else AppLang.EN
        setLanguage(next)
    }

    fun setLanguage(lang: AppLang) {
        viewModelScope.launch {
            sessionStore.setLanguage(lang)
        }
    }

    fun setThemeMode(mode: ThemeMode) {
        viewModelScope.launch {
            sessionStore.setThemeMode(mode)
        }
    }

    fun markNotificationPermissionPromptHandled() {
        viewModelScope.launch {
            sessionStore.markNotificationPermissionAsked()
        }
    }

    fun submitLogin(rawEmail: String, password: String) {
        if (_uiState.value.loginSubmitting) return
        _uiState.update { it.copy(loginSubmitting = true, loginError = null) }
        viewModelScope.launch {
            repo.signIn(rawEmail, password)
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            loginSubmitting = false,
                            loginError = null,
                            isOffline = false,
                            mobileScreen = MobileScreen.LIST,
                            detailPaneMode = DetailPaneMode.READER,
                        )
                    }
                    refreshActiveFolder(showSpinner = false)
                }
                .onFailure { err ->
                    val msg = when {
                        err is ApiHttpException && err.statusCode == 429 -> str(Res.string.too_many)
                        err is ApiHttpException && (err.statusCode == 401 || err.statusCode == 403 || err.statusCode == 400) -> str(Res.string.bad_login)
                        else -> str(Res.string.error)
                    }
                    _uiState.update { it.copy(loginSubmitting = false, loginError = msg) }
                }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            repo.signOut()
            _uiState.update {
                it.copy(
                    selectedIds = emptySet(),
                    selectedMessageId = null,
                    messageDetail = null,
                    composeDraft = null,
                    settingsData = null,
                    mobileScreen = MobileScreen.LIST,
                    detailPaneMode = DetailPaneMode.READER,
                )
            }
        }
    }

    fun selectMailbox(mailboxId: String) {
        _uiState.update {
            it.copy(
                selectedMailboxId = mailboxId,
                selectedIds = emptySet(),
                currentLimit = 50,
                detailPaneMode = DetailPaneMode.READER,
                mobileScreen = MobileScreen.LIST,
            )
        }
        syncQueryKey()
        refreshActiveFolder(showSpinner = true)
    }

    fun setFilter(filter: MessageFilter) {
        _uiState.update { it.copy(filter = filter, selectedIds = emptySet(), currentLimit = 50) }
        syncQueryKey()
        refreshActiveFolder(showSpinner = true)
    }

    fun updateSearchQuery(query: String) {
        _uiState.update { it.copy(searchQuery = query, selectedIds = emptySet(), currentLimit = 50) }
        syncQueryKey()
        remoteSearchJob?.cancel()
        remoteSearchJob = viewModelScope.launch {
            delay(320)
            refreshActiveFolder(showSpinner = false)
        }
    }

    fun setSearchAllFolders(allFolders: Boolean) {
        _uiState.update { it.copy(searchAllFolders = allFolders, selectedIds = emptySet(), currentLimit = 50) }
        syncQueryKey()
        refreshActiveFolder(showSpinner = true)
    }

    fun refreshActiveFolder(showSpinner: Boolean = true) {
        val state = _uiState.value
        if (!state.prefs.isSignedIn || state.selectedMailboxId.isBlank()) return
        if (showSpinner) {
            _uiState.update { it.copy(isRefreshing = true) }
        }
        viewModelScope.launch {
            repo.refreshFolderFromRemote(
                mailboxId = state.selectedMailboxId,
                query = state.searchQuery,
                filter = state.filter,
                searchAll = state.searchAllFolders,
                limit = state.currentLimit,
            ).onSuccess { (_, hasMore) ->
                _uiState.update { it.copy(isRefreshing = false, hasMoreMessages = hasMore, isOffline = false) }
            }.onFailure { err ->
                val offline = err is IOException
                _uiState.update { it.copy(isRefreshing = false, isOffline = offline) }
            }
        }
    }

    fun loadMoreMessages() {
        val nextLimit = _uiState.value.currentLimit + 50
        _uiState.update { it.copy(currentLimit = nextLimit, isRefreshing = true) }
        refreshActiveFolder(showSpinner = true)
    }

    // Multi-select batch actions
    fun toggleSelection(messageId: String) {
        _uiState.update { cur ->
            val next = cur.selectedIds.toMutableSet()
            if (!next.add(messageId)) next.remove(messageId)
            cur.copy(selectedIds = next)
        }
    }

    fun clearSelection() {
        _uiState.update { it.copy(selectedIds = emptySet(), selectingAll = false) }
    }

    suspend fun staffDirectory(): List<com.etsawaa.mail.domain.EmailAddr>? = repo.staffDirectory().getOrNull()

    /** Create / edit / delete a user group. onDone(true) closes the editor. */
    fun saveGroup(intent: String, id: String?, name: String?, color: String?, onDone: (Boolean) -> Unit) {
        viewModelScope.launch {
            val result = repo.saveGroup(
                com.etsawaa.mail.data.GroupRequestPayload(
                    intent = intent, id = id, name = name, color = color,
                    messages = if (intent == "delete") "inbox" else null,
                ),
            )
            val partial = result.getOrNull() == true
            _uiState.update {
                it.copy(snackbarMessage = when {
                    result.isFailure -> str(Res.string.error)
                    partial -> str(Res.string.group_color_failed)
                    else -> str(Res.string.saved)
                })
            }
            if (result.isSuccess && intent == "delete" && _uiState.value.selectedMailboxId == id) {
                _uiState.value.mailboxes.firstOrNull { it.role == "inbox" }?.let { selectMailbox(it.id) }
            }
            onDone(result.isSuccess)
        }
    }

    fun selectAllMessages() {
        val start = _uiState.value
        if (start.selectingAll || start.selectedMailboxId.isBlank()) return
        _uiState.update { it.copy(selectingAll = true) }
        viewModelScope.launch {
            val result = repo.matchingMessageIds(start.selectedMailboxId, start.searchQuery, start.filter, start.searchAllFolders)
            _uiState.update { current ->
                val sameScope = current.prefs.isSignedIn && current.selectedMailboxId == start.selectedMailboxId &&
                    current.filter == start.filter && current.searchQuery == start.searchQuery && current.searchAllFolders == start.searchAllFolders
                if (current.selectingAll && sameScope && current.selectedIds == start.selectedIds) current.copy(
                    selectedIds = result.getOrElse { current.selectedIds }, selectingAll = false,
                    snackbarMessage = if (result.isFailure) str(Res.string.select_all_failed) else current.snackbarMessage,
                ) else current.copy(selectingAll = false)
            }
        }
    }

    fun performBatchAction(action: String, targetMailboxId: String? = null) {
        val start = _uiState.value
        if (start.selectingAll) return
        val startMailboxId = start.selectedMailboxId
        val ids = start.selectedIds.toList()
        if (ids.isEmpty()) return
        _uiState.update {
            val clearingCurrent = action in setOf("trash", "spam", "notspam", "move", "destroy") &&
                it.selectedMessageId in ids
            it.copy(
                selectedIds = emptySet(),
                selectedMessageId = if (clearingCurrent) null else it.selectedMessageId,
                messageDetail = if (clearingCurrent) null else it.messageDetail,
            )
        }
        viewModelScope.launch {
            for ((index, batch) in ids.chunked(100).withIndex()) {
                if (repo.performAction(batch, action, targetMailboxId).isFailure) {
                    _uiState.update {
                        it.copy(selectedIds = if (it.selectedMailboxId == startMailboxId) ids.drop(index * 100).toSet() else it.selectedIds,
                            snackbarMessage = str(Res.string.error))
                    }
                    break
                }
            }
        }
    }

    // Message Reader & Single Actions
    fun onMessageRowClick(summary: MessageSummary) {
        val curState = _uiState.value
        if (curState.selectedIds.isNotEmpty()) {
            toggleSelection(summary.id)
            return
        }
        val currentFolder = curState.mailboxes.firstOrNull { it.id == curState.selectedMailboxId }
        if (summary.isDraft || currentFolder?.role == "drafts") {
            openServerDraftInEditor(summary.id)
        } else {
            openMessage(summary.id)
        }
    }

    fun openMessage(messageId: String, showImages: Boolean = false) {
        _uiState.update {
            it.copy(
                selectedMessageId = messageId,
                isLoadingDetail = true,
                messageDetail = if (it.messageDetail?.id == messageId) it.messageDetail else null,
                detailPaneMode = DetailPaneMode.READER,
                mobileScreen = MobileScreen.READER,
            )
        }
        viewModelScope.launch {
            repo.getMessageDetail(messageId, showImages)
                .onSuccess { detail ->
                    _uiState.update {
                        it.copy(
                            messageDetail = detail,
                            isLoadingDetail = false,
                            isOffline = false,
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoadingDetail = false,
                            isOffline = err is IOException,
                            snackbarMessage = str(Res.string.error),
                        )
                    }
                }
        }
    }

    fun handleNotificationDeepLink(mailboxId: String?, messageId: String?) {
        if (messageId.isNullOrBlank()) return
        val s = _uiState.value
        if (s.prefs.isSignedIn && s.mailboxes.isNotEmpty()) {
            if (!mailboxId.isNullOrBlank()) {
                selectMailbox(mailboxId)
            }
            openMessage(messageId)
        } else {
            pendingDeepLinkMailboxId = mailboxId
            pendingDeepLinkMessageId = messageId
        }
    }

    fun navigateBackToList() {
        _uiState.update {
            it.copy(
                mobileScreen = MobileScreen.LIST,
                detailPaneMode = if (it.detailPaneMode == DetailPaneMode.READER) DetailPaneMode.READER else DetailPaneMode.READER,
            )
        }
    }

    fun toggleStarFromRow(summary: MessageSummary) {
        val act = if (summary.isFlagged) "unflag" else "flag"
        if (_uiState.value.messageDetail?.id == summary.id) {
            _uiState.update { cur ->
                val d = cur.messageDetail ?: return@update cur
                val nextKw = d.keywords.toMutableMap()
                if (act == "flag") nextKw["\$flagged"] = true else nextKw.remove("\$flagged")
                cur.copy(messageDetail = d.copy(keywords = nextKw))
            }
        }
        viewModelScope.launch {
            repo.performAction(listOf(summary.id), act)
        }
    }

    fun toggleStarDetail(detail: MessageDetail) {
        val act = if (detail.isFlagged) "unflag" else "flag"
        val nextKw = detail.keywords.toMutableMap()
        if (act == "flag") nextKw["\$flagged"] = true else nextKw.remove("\$flagged")
        _uiState.update { it.copy(messageDetail = detail.copy(keywords = nextKw)) }
        viewModelScope.launch {
            repo.performAction(listOf(detail.id), act)
        }
    }

    fun markDetailUnread(detail: MessageDetail) {
        _uiState.update {
            it.copy(
                selectedMessageId = null,
                messageDetail = null,
                mobileScreen = MobileScreen.LIST,
            )
        }
        viewModelScope.launch {
            repo.performAction(listOf(detail.id), "unread")
        }
    }

    fun toggleSpamDetail(detail: MessageDetail, isCurrentlySpam: Boolean) {
        val act = if (isCurrentlySpam) "notspam" else "spam"
        _uiState.update {
            it.copy(
                selectedMessageId = null,
                messageDetail = null,
                mobileScreen = MobileScreen.LIST,
            )
        }
        viewModelScope.launch {
            repo.performAction(listOf(detail.id), act)
        }
    }

    fun deleteOrDestroyDetail(detail: MessageDetail, destroyForever: Boolean) {
        val act = if (destroyForever) "destroy" else "trash"
        _uiState.update {
            it.copy(
                selectedMessageId = null,
                messageDetail = null,
                mobileScreen = MobileScreen.LIST,
            )
        }
        viewModelScope.launch {
            repo.performAction(listOf(detail.id), act)
        }
    }

    fun moveDetailToFolder(detail: MessageDetail, targetFolderId: String) {
        _uiState.update {
            it.copy(
                selectedMessageId = null,
                messageDetail = null,
                mobileScreen = MobileScreen.LIST,
            )
        }
        viewModelScope.launch {
            repo.performAction(listOf(detail.id), "move", targetFolderId)
        }
    }

    fun showRemoteImagesForDetail(detail: MessageDetail) {
        openMessage(detail.id, showImages = true)
    }

    // Attachment open & download
    fun openAttachment(item: AttachmentItem) {
        if (EmailUtils.isDangerousAttachmentName(item.name)) {
            _uiState.update { it.copy(snackbarMessage = str(Res.string.blocked_executable_attachment)) }
            return
        }
        viewModelScope.launch {
            repo.downloadAttachmentToCache(item)
                .onSuccess { file ->
                    _effects.tryEmit(UiEffect.OpenAttachment(file, item.type))
                }
                .onFailure {
                    _uiState.update { it.copy(snackbarMessage = str(Res.string.error)) }
                }
        }
    }

    fun saveAttachment(item: AttachmentItem) {
        viewModelScope.launch {
            repo.downloadAttachmentToCache(item)
                .onSuccess { file ->
                    _effects.tryEmit(UiEffect.SaveAttachment(file, item.name, item.type))
                }
                .onFailure {
                    _uiState.update { it.copy(snackbarMessage = str(Res.string.error)) }
                }
        }
    }

    // Rich-Text Compose & Synced Auto-Save Drafts
    private fun buildSignatureSeed(): Pair<String, String> {
        val sig = _uiState.value.prefs.account?.signature?.trim().orEmpty()
        if (sig.isEmpty()) return "" to ""
        val plain = "\n\n-- \n$sig"
        val html = HtmlSanitizer.plainTextToHtml(plain)
        return html to plain
    }

    fun startNewCompose() {
        val (sigHtml, sigPlain) = buildSignatureSeed()
        val draft = LocalDraftData(
            localId = newId(),
            htmlBody = sigHtml,
            textBody = sigPlain,
        )
        _uiState.update {
            it.copy(
                composeMode = ComposeMode.NEW,
                composeDraft = draft,
                composeError = null,
                draftSavingState = null,
                detailPaneMode = DetailPaneMode.COMPOSE,
                mobileScreen = MobileScreen.COMPOSE,
            )
        }
    }

    fun startReply(detail: MessageDetail, replyAll: Boolean) {
        val myEmail = _uiState.value.prefs.account?.email?.lowercase().orEmpty()
        val primaryReplyTargets = detail.replyTo.ifEmpty { detail.from }
        val toTargets: List<EmailAddr> = if (!replyAll) {
            primaryReplyTargets
        } else {
            val combined = (primaryReplyTargets + detail.to)
                .distinctBy { it.email.lowercase() }
                .filter { it.email.lowercase() != myEmail }
            combined.ifEmpty { primaryReplyTargets }
        }
        val ccTargets: List<EmailAddr> = if (replyAll) {
            detail.cc
                .distinctBy { it.email.lowercase() }
                .filter { addr ->
                    addr.email.lowercase() != myEmail &&
                        toTargets.none { it.email.equals(addr.email, ignoreCase = true) }
                }
        } else {
            emptyList()
        }

        val cleanSubj = detail.subject.trim()
        val replySubject = if (cleanSubj.startsWith("Re:", ignoreCase = true)) cleanSubj else "Re: $cleanSubj"
        val senderLabel = detail.from.firstOrNull()?.displayFull().orEmpty()
        val dateStr = EmailUtils.formatLongDate(detail.receivedAt, _uiState.value.prefs.language)
        val quoteHead = "$dateStr · $senderLabel ${str(Res.string.wrote)}"
        val quoteBody = detail.textBody.ifBlank { HtmlSanitizer.htmlToPlainText(detail.html) }
        val refs = (detail.references + listOfNotNull(detail.headerMessageId.takeIf { it.isNotBlank() })).distinct()
        val (sigHtml, sigPlain) = buildSignatureSeed()

        val draft = LocalDraftData(
            localId = newId(),
            to = EmailUtils.formatAddressInput(toTargets),
            cc = EmailUtils.formatAddressInput(ccTargets),
            subject = replySubject,
            htmlBody = sigHtml,
            textBody = sigPlain,
            quoteHead = quoteHead,
            quoteText = quoteBody,
            inReplyTo = detail.headerMessageId,
            references = refs,
        )
        _uiState.update {
            it.copy(
                composeMode = if (replyAll) ComposeMode.REPLY_ALL else ComposeMode.REPLY,
                composeDraft = draft,
                composeError = null,
                draftSavingState = null,
                detailPaneMode = DetailPaneMode.COMPOSE,
                mobileScreen = MobileScreen.COMPOSE,
            )
        }
    }

    fun startForward(detail: MessageDetail) {
        val cleanSubj = detail.subject.trim()
        val fwdSubject = if (cleanSubj.startsWith("Fwd:", ignoreCase = true)) cleanSubj else "Fwd: $cleanSubj"
        val quoteHead = buildString {
            append("---------- ").append(str(Res.string.forwarded)).append(" ----------\n")
            append(str(Res.string.from)).append(": ").append(EmailUtils.formatAddressInput(detail.from)).append('\n')
            append(str(Res.string.date)).append(": ").append(EmailUtils.formatLongDate(detail.receivedAt, _uiState.value.prefs.language)).append('\n')
            append(str(Res.string.subject)).append(": ").append(detail.subject).append('\n')
            append(str(Res.string.to)).append(": ").append(EmailUtils.formatAddressInput(detail.to))
        }
        val quoteBody = detail.textBody.ifBlank { HtmlSanitizer.htmlToPlainText(detail.html) }
        val (sigHtml, sigPlain) = buildSignatureSeed()

        val draft = LocalDraftData(
            localId = newId(),
            subject = fwdSubject,
            htmlBody = sigHtml,
            textBody = sigPlain,
            quoteHead = quoteHead,
            quoteText = quoteBody,
            attachments = detail.attachments,
        )
        _uiState.update {
            it.copy(
                composeMode = ComposeMode.FORWARD,
                composeDraft = draft,
                composeError = null,
                draftSavingState = null,
                detailPaneMode = DetailPaneMode.COMPOSE,
                mobileScreen = MobileScreen.COMPOSE,
            )
        }
    }

    private fun openServerDraftInEditor(serverMessageId: String) {
        viewModelScope.launch {
            val loaded = repo.loadOrHydrateDraftFromServerMessage(serverMessageId)
            if (loaded != null) {
                _uiState.update {
                    it.copy(
                        composeMode = ComposeMode.DRAFT,
                        composeDraft = loaded,
                        composeError = null,
                        draftSavingState = "saved",
                        detailPaneMode = DetailPaneMode.COMPOSE,
                        mobileScreen = MobileScreen.COMPOSE,
                    )
                }
            } else {
                openMessage(serverMessageId)
            }
        }
    }

    fun autoSaveComposeDraft(draft: LocalDraftData) {
        if (_uiState.value.composeDraft?.localId != draft.localId || _uiState.value.isSending) return
        _uiState.update { it.copy(draftSavingState = "saving") }
        viewModelScope.launch {
            val saved = repo.saveDraftLocallyAndSync(draft)
            _uiState.update { cur ->
                val updatedDraft = cur.composeDraft?.let {
                    if (it.localId == saved.localId) it.copy(serverDraftId = saved.serverDraftId) else it
                }
                cur.copy(composeDraft = updatedDraft, draftSavingState = "saved")
            }
        }
    }

    fun closeComposeSavingDraft(draft: LocalDraftData) {
        val hasAnyContent = draft.to.isNotBlank() || draft.cc.isNotBlank() || draft.bcc.isNotBlank() ||
            draft.subject.isNotBlank() || draft.textBody.trim().isNotEmpty() || draft.attachments.isNotEmpty()
        _uiState.update {
            it.copy(
                composeDraft = null,
                composeError = null,
                draftSavingState = null,
                detailPaneMode = DetailPaneMode.READER,
                mobileScreen = MobileScreen.LIST,
            )
        }
        if (hasAnyContent) {
            viewModelScope.launch {
                repo.saveDraftLocallyAndSync(draft)
                refreshActiveFolder(showSpinner = false)
            }
        }
    }

    fun discardComposeDraft(draft: LocalDraftData) {
        _uiState.update {
            it.copy(
                composeDraft = null,
                composeError = null,
                draftSavingState = null,
                detailPaneMode = DetailPaneMode.READER,
                mobileScreen = MobileScreen.LIST,
            )
        }
        viewModelScope.launch {
            repo.discardDraft(draft.localId, draft.serverDraftId)
            refreshActiveFolder(showSpinner = false)
        }
    }

    fun uploadComposeAttachments(uris: List<String>) {
        val currentDraft = _uiState.value.composeDraft ?: return
        viewModelScope.launch {
            val currentList = currentDraft.attachments.toMutableList()
            for (uri in uris) {
                val curTotal = currentList.sumOf { it.size }
                val uploaded = runCatching {
                    val file = readAttachment(uri)
                    repo.uploadAttachment(file.name, file.mime, file.bytes).getOrThrow()
                }
                uploaded.onSuccess { item ->
                    if (curTotal + item.size > EmailUtils.MAX_ATTACHMENT_BYTES) {
                        _uiState.update { it.copy(composeError = str(Res.string.too_large)) }
                    } else {
                        currentList += item
                        _uiState.update { s ->
                            s.copy(
                                composeDraft = s.composeDraft?.copy(attachments = currentList.toList()),
                                composeError = null,
                            )
                        }
                    }
                }.onFailure { err ->
                    val errText = if (err.message == "TOO_LARGE") str(Res.string.too_large) else str(Res.string.error)
                    _uiState.update { it.copy(composeError = errText) }
                }
            }
        }
    }

    fun removeComposeAttachment(item: AttachmentItem) {
        _uiState.update { s ->
            val d = s.composeDraft ?: return@update s
            s.copy(composeDraft = d.copy(attachments = d.attachments.filterNot { it.blobId == item.blobId }))
        }
    }

    fun sendComposeMessage(draft: LocalDraftData) {
        if (_uiState.value.isSending) return
        val toParsed = EmailUtils.parseRecipientList(draft.to)
        val ccParsed = EmailUtils.parseRecipientList(draft.cc)
        val bccParsed = EmailUtils.parseRecipientList(draft.bcc)

        val badToken = toParsed.badToken ?: ccParsed.badToken ?: bccParsed.badToken
        if (badToken != null) {
            _uiState.update { it.copy(composeError = str(Res.string.bad_address, badToken)) }
            return
        }
        if (toParsed.list.isEmpty() && ccParsed.list.isEmpty() && bccParsed.list.isEmpty()) {
            _uiState.update { it.copy(composeError = str(Res.string.need_recipient)) }
            return
        }
        if (draft.attachments.sumOf { it.size } > EmailUtils.MAX_ATTACHMENT_BYTES) {
            _uiState.update { it.copy(composeError = str(Res.string.too_large)) }
            return
        }

        _uiState.update { it.copy(isSending = true, composeError = null) }
        viewModelScope.launch {
            repo.sendOrQueueMessage(
                localDraftId = draft.localId,
                serverDraftId = draft.serverDraftId,
                to = draft.to,
                cc = draft.cc,
                bcc = draft.bcc,
                subject = draft.subject,
                htmlBody = draft.htmlBody,
                textBody = draft.textBody,
                quoteHead = draft.quoteHead,
                quoteText = draft.quoteText,
                inReplyTo = draft.inReplyTo,
                references = draft.references,
                attachments = draft.attachments,
            ).onSuccess { outcome ->
                val feedback = when (outcome) {
                    is SendOutcome.Sent -> str(Res.string.sent)
                    is SendOutcome.QueuedOffline -> str(Res.string.queued_offline)
                }
                _uiState.update {
                    it.copy(
                        isSending = false,
                        composeDraft = null,
                        composeError = null,
                        draftSavingState = null,
                        detailPaneMode = DetailPaneMode.READER,
                        mobileScreen = MobileScreen.LIST,
                        snackbarMessage = feedback,
                    )
                }
                refreshActiveFolder(showSpinner = false)
            }.onFailure {
                _uiState.update { it.copy(isSending = false, composeError = str(Res.string.send_failed)) }
            }
        }
    }

    // Settings & Direct APK Updates
    fun openSettings() {
        _uiState.update {
            it.copy(
                detailPaneMode = DetailPaneMode.SETTINGS,
                mobileScreen = MobileScreen.SETTINGS,
                settingsBanner = null,
                updateStatusMessage = null,
            )
        }
        viewModelScope.launch {
            repo.fetchSettings()
                .onSuccess { data -> _uiState.update { it.copy(settingsData = data) } }
        }
    }

    fun saveProfile(displayName: String, signature: String) {
        _uiState.update { it.copy(isSettingsBusy = true, settingsBanner = null) }
        viewModelScope.launch {
            repo.updateProfile(displayName, signature)
                .onSuccess {
                    _uiState.update { it.copy(isSettingsBusy = false, settingsBanner = str(Res.string.saved) to false) }
                }
                .onFailure {
                    _uiState.update { it.copy(isSettingsBusy = false, settingsBanner = str(Res.string.error) to true) }
                }
        }
    }

    fun changePassword(current: String, next: String, confirm: String) {
        if (next != confirm) {
            _uiState.update { it.copy(settingsBanner = str(Res.string.password_mismatch) to true) }
            return
        }
        if (next.length < 10) {
            _uiState.update { it.copy(settingsBanner = str(Res.string.password_short) to true) }
            return
        }
        _uiState.update { it.copy(isSettingsBusy = true, settingsBanner = null) }
        viewModelScope.launch {
            repo.updatePassword(current, next, confirm)
                .onSuccess {
                    _uiState.update { it.copy(isSettingsBusy = false, settingsBanner = str(Res.string.password_changed) to false) }
                }
                .onFailure { err ->
                    val errText = when {
                        err is ApiHttpException && err.errorCode == "PASSWORD_WRONG" -> str(Res.string.password_wrong)
                        err is ApiHttpException && err.errorCode == "PASSWORD_SHORT" -> str(Res.string.password_short)
                        err is ApiHttpException && err.errorCode == "PASSWORD_MISMATCH" -> str(Res.string.password_mismatch)
                        else -> str(Res.string.password_failed)
                    }
                    _uiState.update { it.copy(isSettingsBusy = false, settingsBanner = errText to true) }
                }
        }
    }

    fun saveVacation(config: VacationConfig) {
        _uiState.update { it.copy(isSettingsBusy = true, settingsBanner = null) }
        viewModelScope.launch {
            repo.updateVacation(config)
                .onSuccess {
                    _uiState.update { it.copy(isSettingsBusy = false, settingsBanner = str(Res.string.saved) to false) }
                }
                .onFailure {
                    _uiState.update { it.copy(isSettingsBusy = false, settingsBanner = str(Res.string.error) to true) }
                }
        }
    }

    /** Quiet check on launch: shows the update card only when a newer version exists. */
    fun checkUpdatesSilently() {
        if (!_uiState.value.prefs.isSignedIn) return
        viewModelScope.launch {
            runCatching { updateManager?.checkForUpdate() }
                .onSuccess { release -> if (release != null) _uiState.update { it.copy(availableUpdate = release) } }
        }
    }

    fun dismissUpdateCard() {
        _uiState.update { it.copy(availableUpdate = null) }
    }

    fun checkUpdates() {
        _uiState.update { it.copy(updateStatusMessage = null, isSettingsBusy = true) }
        viewModelScope.launch {
            runCatching { updateManager?.checkForUpdate() }
                .onSuccess { release ->
                    if (release != null) {
                        _uiState.update { it.copy(isSettingsBusy = false, availableUpdate = release, updateStatusMessage = null) }
                    } else {
                        _uiState.update { it.copy(isSettingsBusy = false, availableUpdate = null, updateStatusMessage = str(Res.string.up_to_date)) }
                    }
                }
                .onFailure {
                    _uiState.update { it.copy(isSettingsBusy = false, updateStatusMessage = str(Res.string.error)) }
                }
        }
    }

    fun downloadAndInstallUpdate(release: AppReleaseInfo) {
        if (_uiState.value.updateProgress != null) return
        _uiState.update { it.copy(updateStatusMessage = str(Res.string.update_downloading), updateProgress = 0f) }
        viewModelScope.launch {
            val manager = updateManager ?: return@launch
            val step = manager.downloadVerifyAndPrepareInstall(release) { p ->
                _uiState.update { it.copy(updateProgress = p) }
            }
            _uiState.update { it.copy(updateProgress = null) }
            when (step) {
                is UpdateInstallStep.Failed -> {
                    _uiState.update { it.copy(updateStatusMessage = str(Res.string.update_integrity_failed)) }
                }
                is UpdateInstallStep.NeedsInstallPermission -> {
                    _uiState.update { it.copy(updateStatusMessage = str(Res.string.update_allow_install)) }
                    _effects.tryEmit(UiEffect.HandleUpdateInstall(step))
                }
                is UpdateInstallStep.ReadyToLaunchInstaller -> {
                    _uiState.update { it.copy(updateStatusMessage = null) }
                    _effects.tryEmit(UiEffect.HandleUpdateInstall(step))
                }
            }
        }
    }

    fun resumePendingApkInstall(verifiedApk: Path) {
        viewModelScope.launch {
            val manager = updateManager ?: return@launch
            val step = runCatching { manager.reverifyForInstall(verifiedApk) }.getOrElse { UpdateInstallStep.Failed(it.message ?: "Verification failed") }
            _effects.emit(UiEffect.HandleUpdateInstall(step))
        }
    }

    fun applyDebugShowcaseCommand(
        langTag: String?,
        themeName: String?,
        authAction: String?,
        email: String?,
        pass: String?,
        viewName: String?,
    ) {
        viewModelScope.launch {
            val targetLang = if (langTag == "ar") AppLang.AR else AppLang.EN
            sessionStore.setLanguage(targetLang)
            if (!themeName.isNullOrBlank()) {
                val mode = runCatching { ThemeMode.valueOf(themeName) }.getOrDefault(ThemeMode.LIGHT)
                sessionStore.setThemeMode(mode)
            }

            if (authAction == "logout") {
                repo.signOut()
                return@launch
            }
            if (authAction == "login_demo" && !email.isNullOrBlank() && !pass.isNullOrBlank()) {
                if (!_uiState.value.prefs.isSignedIn) {
                    repo.signIn(email, pass)
                }
            }

            when (viewName) {
                "inbox" -> {
                    val inbox = _uiState.value.mailboxes.firstOrNull { it.role == "inbox" }
                    if (inbox != null) selectMailbox(inbox.id) else navigateBackToList()
                }
                "reader" -> {
                    val msgId = if (targetLang == AppLang.AR) "em_102" else "em_101"
                    openMessage(msgId, showImages = false)
                }
                "compose" -> {
                    val sampleHtml = if (targetLang == AppLang.AR) {
                        "<p dir=\"rtl\"><strong>تحديث خطة التشغيل الأسبوعية</strong></p><ul dir=\"rtl\"><li dir=\"rtl\">اعتماد دفعة المتاجر الجديدة في القاهرة والجيزة</li><li dir=\"rtl\">تأكيد مواعيد التسليم السريع قبل الساعة 16:00</li></ul>"
                    } else {
                        "<p dir=\"ltr\"><strong>Weekly Operations Handover</strong></p><ul dir=\"ltr\"><li dir=\"ltr\">All Cairo &amp; Alexandria dispatches verified on schedule</li><li dir=\"ltr\">Updated onboarding checklist ready at <a href=\"https://etsawaa.com\">etsawaa.com</a></li></ul>"
                    }
                    val draft = LocalDraftData(
                        localId = "showcase_draft_${targetLang.tag}",
                        to = "ops@etsawaa.com, nadia@etsawaa.com",
                        subject = if (targetLang == AppLang.AR) "متابعة جاهزية التشغيل والتسليم" else "Operations dispatch & vendor onboarding",
                        htmlBody = sampleHtml,
                        textBody = HtmlSanitizer.htmlToPlainText(sampleHtml),
                    )
                    _uiState.update {
                        it.copy(
                            composeMode = ComposeMode.NEW,
                            composeDraft = draft,
                            composeError = null,
                            draftSavingState = "saved",
                            detailPaneMode = DetailPaneMode.COMPOSE,
                            mobileScreen = MobileScreen.COMPOSE,
                        )
                    }
                }
                "settings" -> openSettings()
            }
        }
    }
}
