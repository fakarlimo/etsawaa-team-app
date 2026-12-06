package com.etsawaa.mail.data

import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.etsawaa.mail.domain.AccountProfile
import com.etsawaa.mail.domain.AttachmentItem
import com.etsawaa.mail.domain.EmailAddr
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.HtmlSanitizer
import com.etsawaa.mail.domain.LocalDraftData
import com.etsawaa.mail.domain.MailboxFolder
import com.etsawaa.mail.domain.MessageDetail
import com.etsawaa.mail.domain.MessageFilter
import com.etsawaa.mail.domain.MessageSummary
import com.etsawaa.mail.domain.VacationConfig
import com.etsawaa.mail.notifications.AppNotificationHelper
import com.etsawaa.mail.notifications.MailWorkScheduler
import com.etsawaa.mail.notifications.PushManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import java.io.File
import java.io.IOException
import java.util.UUID

sealed class SendOutcome {
    data class Sent(val messageId: String) : SendOutcome()
    data object QueuedOffline : SendOutcome()
}

class MailRepository(
    private val appContext: Context,
    val sessionStore: SecureSessionStore,
    private val db: MailDatabase,
    val apiClient: MobileApiClient,
) {
    private val dao = db.mailDao()
    private val json = apiClient.json
    private val syncMutex = Mutex()

    private val addrListSer = ListSerializer(EmailAddr.serializer())
    private val strBoolMapSer = MapSerializer(String.serializer(), Boolean.serializer())
    private val strListSer = ListSerializer(String.serializer())
    private val attListSer = ListSerializer(AttachmentItem.serializer())

    fun observeMailboxes(): Flow<List<MailboxFolder>> =
        dao.observeMailboxes().map { list ->
            list.map {
                MailboxFolder(
                    id = it.id,
                    name = it.name,
                    role = it.role,
                    parentId = it.parentId,
                    totalEmails = it.totalEmails,
                    unreadEmails = it.unreadEmails,
                    sortOrder = it.sortOrder,
                    color = it.color,
                )
            }
        }

    fun observeMessages(
        mailboxId: String,
        filter: MessageFilter,
        query: String,
        searchAllFolders: Boolean,
    ): Flow<List<MessageSummary>> {
        val baseFlow = if (searchAllFolders || mailboxId.isBlank()) {
            dao.observeAllMessages()
        } else {
            dao.observeMessagesInMailbox(mailboxId)
        }
        val needle = query.trim().lowercase()
        return baseFlow.map { rows ->
            rows.asSequence()
                .filter { row ->
                    when (filter) {
                        MessageFilter.ALL -> true
                        MessageFilter.UNREAD -> row.isUnread
                        MessageFilter.STARRED -> row.isFlagged
                        MessageFilter.ATTACHMENTS -> row.hasAttachment
                    }
                }
                .filter { row ->
                    if (needle.isEmpty()) true else row.searchableText.contains(needle)
                }
                .map { it.toDomain() }
                .toList()
        }
    }

    fun observeLocalDrafts(): Flow<List<LocalDraftData>> =
        dao.observeDrafts().map { list -> list.map { it.toDomain() } }

    suspend fun signIn(rawEmail: String, password: String): Result<AccountProfile> = runCatching {
        val normalizedEmail = EmailUtils.normalizeLoginEmail(rawEmail)
        val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
        val res = apiClient.login(normalizedEmail, password, deviceName)
        val account = res.account ?: AccountProfile(email = normalizedEmail, name = normalizedEmail.substringBefore("@"))

        db.wipeAllTables()
        sessionStore.saveSession(
            accessToken = res.accessToken,
            refreshToken = res.refreshToken,
            account = account,
            pushConfigured = res.pushConfigured,
        )
        saveMailboxesToRoom(res.mailboxes)

        // Initial inbox fetch & seed notification table so pre-existing unread emails don't trigger retroactive alerts
        val inbox = res.mailboxes.firstOrNull { it.role == "inbox" } ?: res.mailboxes.firstOrNull()
        if (inbox != null) {
            runCatching {
                val listRes = apiClient.fetchMessages(inbox.id, "", "", false, 0, 50)
                upsertMessageSummaries(listRes.items)
                sessionStore.setSyncStates("", listRes.emailState, res.pushConfigured)
                AppNotificationHelper.processIncomingMessages(
                    context = appContext,
                    dao = dao,
                    inboxMailboxId = inbox.id,
                    newUnreadInboxMessages = listRes.items.filter { it.isUnread },
                    seedOnlyWithoutShowing = true,
                )
                sessionStore.markInitialNotificationSeeded()
            }
        }

        PushManager.syncFcmTokenIfAvailable(appContext, sessionStore, apiClient)
        MailWorkScheduler.schedulePeriodicSync(appContext)
        account
    }

    suspend fun signOut() {
        PushManager.unregisterAndDeleteFcmToken(appContext, sessionStore, apiClient)
        apiClient.logoutRemote()
        wipeLocalSessionAndNotifications()
    }

    suspend fun handleSessionRevoked() {
        wipeLocalSessionAndNotifications()
    }

    private suspend fun wipeLocalSessionAndNotifications() {
        MailWorkScheduler.cancelAllWork(appContext)
        AppNotificationHelper.cancelAllNotifications(appContext)
        sessionStore.clearSessionPreservingAppearance()
        db.wipeAllTables()
        withContext(Dispatchers.IO) {
            File(appContext.cacheDir, "attachments").deleteRecursively()
            File(appContext.cacheDir, "updates").deleteRecursively()
        }
    }

    suspend fun matchingMessageIds(mailboxId: String, query: String, filter: MessageFilter, searchAll: Boolean): Result<Set<String>> = runCatching {
        val selected = linkedSetOf<String>()
        var position = 0
        var emailState: String? = null
        do {
            val page = apiClient.fetchMessages(mailboxId, query, filter.apiValue, searchAll, position, 200)
            check(emailState == null || page.emailState == emailState) { "Mailbox changed during selection" }
            emailState = page.emailState
            check(page.items.isNotEmpty() || position >= page.total) { "Mailbox selection was incomplete" }
            for (item in page.items) check(selected.add(item.id)) { "Mailbox changed during selection" }
            position += page.items.size
        } while (position < page.total)
        selected
    }

    suspend fun refreshFolderFromRemote(
        mailboxId: String,
        query: String = "",
        filter: MessageFilter = MessageFilter.ALL,
        searchAll: Boolean = false,
        limit: Int = 50,
    ): Result<Pair<Int, Boolean>> = runCatching {
        flushPendingWorkInternal()
        val boot = apiClient.bootstrap()
        sessionStore.updateProfile(boot.account.name, boot.account.signature)
        saveMailboxesToRoom(boot.mailboxes)

        val listRes = apiClient.fetchMessages(
            mailboxId = mailboxId,
            query = query,
            filter = filter.apiValue,
            allMail = searchAll,
            position = 0,
            limit = limit,
        )
        upsertMessageSummaries(listRes.items)
        if (query.isBlank() && filter == MessageFilter.ALL && !searchAll && mailboxId.isNotBlank()) {
            val keepIds = listRes.items.map { it.id }
            if (keepIds.isEmpty()) {
                // Folder is empty on server: remove stale cached messages assigned only to this folder
                val existing = dao.getMessagesByIds(emptyList())
                if (existing.isEmpty()) {
                    dao.pruneMailboxMessagesNotIn(mailboxId, listOf("__none__"))
                }
            } else if (listRes.total <= limit) {
                dao.pruneMailboxMessagesNotIn(mailboxId, keepIds)
            }
        }
        sessionStore.setSyncStates(boot.mailboxState, boot.emailState, boot.pushConfigured)
        reconcileReadAndNewNotifications(boot.mailboxes)
        listRes.total to (listRes.items.size < listRes.total)
    }

    suspend fun flushPendingWorkAndSync() {
        flushPendingWorkInternal()
        syncNow()
    }

    private suspend fun flushPendingWorkInternal() {
        // 1. Flush queued offline actions
        for (act in dao.getPendingActions()) {
            val ids = runCatching { json.decodeFromString(strListSer, act.idsJson) }.getOrDefault(emptyList())
            if (ids.isNotEmpty()) {
                val boxes = apiClient.performMessageActions(ids, act.action, act.targetMailboxId)
                saveMailboxesToRoom(boxes)
            }
            dao.deletePendingAction(act.seq)
        }

        // 2. Flush dirty local drafts
        for (draft in dao.getDirtyDrafts()) {
            val serverId = apiClient.saveDraft(draft.toSavePayload())
            dao.upsertDraft(draft.copy(serverDraftId = serverId, dirtySync = false))
        }

        // 3. Flush queued outbox messages
        for (out in dao.getOutboxQueue()) {
            val payload = json.decodeFromString(SendMessageRequestPayload.serializer(), out.payloadJson)
            apiClient.sendMessage(payload)
            dao.deleteOutbox(out.id)
        }
    }

    suspend fun syncNow(): Result<Unit> = syncMutex.withLock {
        runCatching {
            val (mbState, emState) = sessionStore.getSyncStates()
            val sync = apiClient.syncDelta(mbState, emState)
            saveMailboxesToRoom(sync.mailboxes)

            if (sync.resetRequired) {
                val inbox = sync.mailboxes.firstOrNull { it.role == "inbox" } ?: sync.mailboxes.firstOrNull()
                if (inbox != null) {
                    val listRes = apiClient.fetchMessages(inbox.id, "", "", false, 0, 50)
                    upsertMessageSummaries(listRes.items)
                    if (listRes.total <= 50) {
                        dao.pruneMailboxMessagesNotIn(inbox.id, listRes.items.map { it.id }.ifEmpty { listOf("__none__") })
                    }
                }
                sessionStore.setSyncStates(sync.mailboxState, sync.emailState)
            } else {
                if (sync.destroyedIds.isNotEmpty()) {
                    dao.deleteMessagesByIds(sync.destroyedIds)
                    dao.deleteMessageDetails(sync.destroyedIds)
                    AppNotificationHelper.clearNotificationsForMessages(appContext, dao, sync.destroyedIds)
                }
                if (sync.upserted.isNotEmpty()) {
                    upsertMessageSummaries(sync.upserted)
                }
                sessionStore.setSyncStates(sync.mailboxState, sync.emailState)
            }

            reconcileReadAndNewNotifications(sync.mailboxes)
        }
    }

    private suspend fun reconcileReadAndNewNotifications(mailboxes: List<MailboxFolder>) {
        val inbox = mailboxes.firstOrNull { it.role == "inbox" } ?: return
        val seeded = sessionStore.isInitialNotificationSeeded()

        // Clear any shade notifications whose messages were read (e.g. on Webmail) or moved out of Inbox
        val activeNotifs = dao.getActiveShadeNotifications()
        if (activeNotifs.isNotEmpty()) {
            val rows = dao.getMessagesByIds(activeNotifs.map { it.messageId }).associateBy { it.id }
            val toClear = activeNotifs.map { it.messageId }.filter { id ->
                val row = rows[id]
                row == null || !row.isUnread || !row.mailboxIdsJson.contains("\"${inbox.id}\":true")
            }
            if (toClear.isNotEmpty()) {
                AppNotificationHelper.clearNotificationsForMessages(appContext, dao, toClear)
            }
        }

        // Notify any newly arrived unread Inbox messages (automatically suppressed when foregrounded!)
        val currentInboxUnread = dao.getMailboxes().let {
            val allInInbox = apiClient.fetchMessages(inbox.id, "", "unread", false, 0, 25).items
            upsertMessageSummaries(allInInbox)
            allInInbox
        }

        AppNotificationHelper.processIncomingMessages(
            context = appContext,
            dao = dao,
            inboxMailboxId = inbox.id,
            newUnreadInboxMessages = currentInboxUnread,
            seedOnlyWithoutShowing = !seeded,
        )
        if (!seeded) sessionStore.markInitialNotificationSeeded()
    }

    suspend fun getMessageDetail(messageId: String, showImages: Boolean): Result<MessageDetail> = runCatching {
        val cached = dao.getMessageDetail(messageId)
        val detail = try {
            val remote = apiClient.fetchMessageDetail(messageId, showImages)
            // Device-side defense-in-depth HTML sanitization
            val clean = HtmlSanitizer.sanitizeIncomingEmailHtml(remote.html, showImages)
            val sanitizedDetail = remote.copy(
                html = clean.html,
                blockedImages = remote.blockedImages || clean.blockedRemoteImages,
                showImages = showImages,
            )
            dao.upsertMessageDetail(
                MessageDetailEntity(
                    id = messageId,
                    detailJson = json.encodeToString(MessageDetail.serializer(), sanitizedDetail),
                    showImagesCached = showImages,
                    cachedAt = System.currentTimeMillis(),
                )
            )
            dao.trimDetailCache()
            sanitizedDetail
        } catch (e: IOException) {
            if (cached != null) {
                json.decodeFromString(MessageDetail.serializer(), cached.detailJson)
            } else throw e
        }

        // Opening an unread message automatically marks it read and clears its notification
        if (detail.isUnread) {
            performAction(listOf(messageId), "seen", null)
        } else {
            AppNotificationHelper.clearNotificationsForMessages(appContext, dao, listOf(messageId))
        }
        detail
    }

    suspend fun staffDirectory(): Result<List<com.etsawaa.mail.domain.EmailAddr>> = runCatching {
        apiClient.fetchDirectory().map { com.etsawaa.mail.domain.EmailAddr(it.name.ifBlank { null }, it.email) }
    }

    /** Returns true when the colour could not be saved (the group itself was saved). */
    suspend fun saveGroup(payload: GroupRequestPayload): Result<Boolean> = runCatching {
        val response = apiClient.saveGroup(payload)
        saveMailboxesToRoom(response.mailboxes)
        response.partial
    }

    suspend fun performAction(ids: List<String>, action: String, targetMailboxId: String? = null): Result<Unit> =
        runCatching {
            if (ids.isEmpty()) return@runCatching
            applyOptimisticActionLocally(ids, action, targetMailboxId)
            if (action in setOf("seen", "trash", "spam", "move", "destroy")) {
                AppNotificationHelper.clearNotificationsForMessages(appContext, dao, ids)
            }
            try {
                val updatedBoxes = apiClient.performMessageActions(ids, action, targetMailboxId)
                saveMailboxesToRoom(updatedBoxes)
            } catch (_: IOException) {
                dao.insertPendingAction(
                    PendingActionEntity(
                        idsJson = json.encodeToString(strListSer, ids),
                        action = action,
                        targetMailboxId = targetMailboxId,
                        createdAt = System.currentTimeMillis(),
                    )
                )
                MailWorkScheduler.enqueueImmediateFlush(appContext)
            }
        }

    private suspend fun applyOptimisticActionLocally(ids: List<String>, action: String, targetMailboxId: String?) {
        if (action == "destroy") {
            dao.deleteMessagesByIds(ids)
            dao.deleteMessageDetails(ids)
            return
        }
        val boxes = dao.getMailboxes()
        val existing = dao.getMessagesByIds(ids)
        val mutated = existing.map { row ->
            val kw = json.decodeFromString(strBoolMapSer, row.keywordsJson).toMutableMap()
            var mb = json.decodeFromString(strBoolMapSer, row.mailboxIdsJson).toMutableMap()
            when (action) {
                "seen" -> kw["\$seen"] = true
                "unread" -> kw.remove("\$seen")
                "flag" -> kw["\$flagged"] = true
                "unflag" -> kw.remove("\$flagged")
                "trash" -> boxes.firstOrNull { it.role == "trash" }?.let { mb = mutableMapOf(it.id to true) }
                "spam" -> boxes.firstOrNull { it.role == "junk" }?.let { mb = mutableMapOf(it.id to true) }
                "notspam" -> boxes.firstOrNull { it.role == "inbox" }?.let { mb = mutableMapOf(it.id to true) }
                "move" -> if (!targetMailboxId.isNullOrBlank()) mb = mutableMapOf(targetMailboxId to true)
            }
            row.copy(
                mailboxIdsJson = json.encodeToString(strBoolMapSer, mb),
                primaryMailboxId = mb.keys.firstOrNull().orEmpty(),
                keywordsJson = json.encodeToString(strBoolMapSer, kw),
                isUnread = kw["\$seen"] != true,
                isFlagged = kw["\$flagged"] == true,
            )
        }
        dao.upsertMessages(mutated)
    }

    suspend fun saveDraftLocallyAndSync(draft: LocalDraftData): LocalDraftData {
        val sanitizedHtml = HtmlSanitizer.sanitizeComposedHtml(draft.htmlBody)
        val plainAlt = draft.textBody.ifBlank { HtmlSanitizer.htmlToPlainText(sanitizedHtml) }
        val cleanDraft = draft.copy(
            htmlBody = sanitizedHtml,
            textBody = plainAlt,
            updatedAt = System.currentTimeMillis(),
        )
        val entity = cleanDraft.toEntity(dirtySync = true)
        dao.upsertDraft(entity)

        return try {
            val serverId = apiClient.saveDraft(entity.toSavePayload())
            val synced = cleanDraft.copy(serverDraftId = serverId)
            dao.upsertDraft(synced.toEntity(dirtySync = false))
            synced
        } catch (_: Exception) {
            MailWorkScheduler.enqueueImmediateFlush(appContext)
            cleanDraft
        }
    }

    suspend fun loadOrHydrateDraftFromServerMessage(serverMessageId: String): LocalDraftData? {
        dao.getDraftByServerId(serverMessageId)?.let { return it.toDomain() }
        val detail = runCatching { apiClient.fetchMessageDetail(serverMessageId, false) }.getOrNull() ?: return null
        val local = LocalDraftData(
            localId = "draft_$serverMessageId",
            serverDraftId = serverMessageId,
            to = EmailUtils.formatAddressInput(detail.to),
            cc = EmailUtils.formatAddressInput(detail.cc),
            bcc = EmailUtils.formatAddressInput(detail.bcc),
            subject = detail.subject,
            htmlBody = detail.editableHtml.ifBlank { HtmlSanitizer.plainTextToHtml(detail.textBody) },
            textBody = detail.textBody,
            inReplyTo = detail.inReplyTo,
            references = detail.references,
            attachments = detail.attachments,
            updatedAt = System.currentTimeMillis(),
        )
        dao.upsertDraft(local.toEntity(dirtySync = false))
        return local
    }

    suspend fun discardDraft(localId: String, serverDraftId: String?) {
        dao.deleteDraft(localId)
        val sId = serverDraftId?.takeIf { it.isNotBlank() } ?: return
        dao.deleteMessagesByIds(listOf(sId))
        runCatching { apiClient.deleteServerDraft(sId) }
    }

    suspend fun uploadAttachmentFromUri(uri: Uri): Result<AttachmentItem> = runCatching {
        val (name, size, mime, bytes) = withContext(Dispatchers.IO) {
            val cr = appContext.contentResolver
            var displayName = "attachment"
            var length = 0L
            cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val nameIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    val sizeIdx = c.getColumnIndex(OpenableColumns.SIZE)
                    if (nameIdx >= 0 && !c.isNull(nameIdx)) displayName = c.getString(nameIdx)
                    if (sizeIdx >= 0 && !c.isNull(sizeIdx)) length = c.getLong(sizeIdx)
                }
            }
            val mimeType = cr.getType(uri) ?: "application/octet-stream"
            val rawBytes = cr.openInputStream(uri)?.use { it.readBytes() }
                ?: throw IllegalStateException("Cannot read selected file")
            if (length <= 0L) length = rawBytes.size.toLong()
            Quadruple(EmailUtils.sanitizeFileName(displayName), length, mimeType, rawBytes)
        }
        if (size > EmailUtils.MAX_ATTACHMENT_BYTES || bytes.size > EmailUtils.MAX_ATTACHMENT_BYTES) {
            throw IllegalArgumentException("TOO_LARGE")
        }
        apiClient.uploadAttachment(name, mime, bytes)
    }

    suspend fun downloadAttachmentToCache(item: AttachmentItem): Result<File> = runCatching {
        val dir = File(appContext.cacheDir, "attachments").apply { mkdirs() }
        val safeName = "${item.blobId.take(10)}_${EmailUtils.sanitizeFileName(item.name)}"
        val target = File(dir, safeName)
        if (target.exists() && target.length() > 0L) return@runCatching target
        apiClient.downloadAttachmentToFile(item.blobId, item.name, item.type, target)
    }

    suspend fun sendOrQueueMessage(
        localDraftId: String?,
        serverDraftId: String?,
        to: String,
        cc: String,
        bcc: String,
        subject: String,
        htmlBody: String,
        textBody: String,
        quoteHead: String,
        quoteText: String,
        inReplyTo: String,
        references: List<String>,
        attachments: List<AttachmentItem>,
    ): Result<SendOutcome> = runCatching {
        val cleanHtml = HtmlSanitizer.sanitizeComposedHtml(htmlBody)
        val cleanPlain = textBody.ifBlank { HtmlSanitizer.htmlToPlainText(cleanHtml) }

        val payload = SendMessageRequestPayload(
            to = to,
            cc = cc,
            bcc = bcc,
            subject = subject,
            htmlBody = cleanHtml,
            textBody = cleanPlain,
            quoteHead = quoteHead,
            quoteText = quoteText,
            inReplyTo = inReplyTo,
            references = references,
            draftIdToDelete = serverDraftId,
            attachments = attachments,
        )

        if (!localDraftId.isNullOrBlank()) {
            dao.deleteDraft(localDraftId)
        }
        if (!serverDraftId.isNullOrBlank()) {
            dao.deleteMessagesByIds(listOf(serverDraftId))
        }

        try {
            val sentId = apiClient.sendMessage(payload)
            runCatching { syncNow() }
            SendOutcome.Sent(sentId)
        } catch (_: IOException) {
            val outId = UUID.randomUUID().toString()
            dao.insertOutbox(
                OutboxEntity(
                    id = outId,
                    payloadJson = json.encodeToString(SendMessageRequestPayload.serializer(), payload),
                    createdAt = System.currentTimeMillis(),
                )
            )
            MailWorkScheduler.enqueueImmediateFlush(appContext)
            SendOutcome.QueuedOffline
        }
    }

    suspend fun fetchSettings(): Result<SettingsResponse> = runCatching {
        val s = apiClient.fetchSettings()
        sessionStore.updateProfile(s.displayName, s.signature)
        s
    }

    suspend fun updateProfile(displayName: String, signature: String): Result<Unit> = runCatching {
        apiClient.saveProfile(displayName, signature)
        sessionStore.updateProfile(displayName, signature)
    }

    suspend fun updatePassword(current: String, next: String, confirm: String): Result<PasswordChangeResponse> = runCatching {
        val res = apiClient.changePassword(current, next, confirm)
        if (!res.ok) throw ApiHttpException(400, res.code ?: "PASSWORD_FAILED", res.error ?: "Failed")
        PushManager.syncFcmTokenIfAvailable(appContext, sessionStore, apiClient)
        res
    }

    suspend fun updateVacation(config: VacationConfig): Result<Unit> = runCatching {
        apiClient.saveVacation(config)
    }

    private suspend fun saveMailboxesToRoom(boxes: List<MailboxFolder>) {
        if (boxes.isEmpty()) return
        val entities = boxes.mapIndexed { index, b ->
            MailboxEntity(
                id = b.id,
                name = b.name,
                role = b.role,
                parentId = b.parentId,
                totalEmails = b.totalEmails,
                unreadEmails = b.unreadEmails,
                sortOrder = b.sortOrder,
                displayIndex = index,
                color = b.color,
            )
        }
        dao.upsertMailboxes(entities)
        dao.deleteMailboxesNotIn(boxes.map { it.id })
    }

    private suspend fun upsertMessageSummaries(items: List<MessageSummary>) {
        if (items.isEmpty()) return
        val entities = items.map { m ->
            val fromList = m.from.orEmpty()
            val toList = m.to.orEmpty()
            val searchable = buildString {
                append(m.subject.orEmpty()).append(' ')
                append(m.preview).append(' ')
                fromList.forEach { append(it.name.orEmpty()).append(' ').append(it.email).append(' ') }
                toList.forEach { append(it.name.orEmpty()).append(' ').append(it.email).append(' ') }
            }.lowercase()

            MessageEntity(
                id = m.id,
                threadId = m.threadId,
                primaryMailboxId = m.mailboxIds.keys.firstOrNull().orEmpty(),
                mailboxIdsJson = json.encodeToString(strBoolMapSer, m.mailboxIds),
                keywordsJson = json.encodeToString(strBoolMapSer, m.keywords),
                fromJson = json.encodeToString(addrListSer, fromList),
                toJson = json.encodeToString(addrListSer, toList),
                subject = m.subject.orEmpty(),
                preview = m.preview,
                receivedAt = m.receivedAt,
                hasAttachment = m.hasAttachment,
                isUnread = m.isUnread,
                isFlagged = m.isFlagged,
                isDraft = m.isDraft,
                searchableText = searchable,
            )
        }
        dao.upsertMessages(entities)
    }

    private fun MessageEntity.toDomain(): MessageSummary = MessageSummary(
        id = id,
        threadId = threadId,
        mailboxIds = runCatching { json.decodeFromString(strBoolMapSer, mailboxIdsJson) }.getOrDefault(emptyMap()),
        keywords = runCatching { json.decodeFromString(strBoolMapSer, keywordsJson) }.getOrDefault(emptyMap()),
        from = runCatching { json.decodeFromString(addrListSer, fromJson) }.getOrDefault(emptyList()),
        to = runCatching { json.decodeFromString(addrListSer, toJson) }.getOrDefault(emptyList()),
        subject = subject,
        preview = preview,
        receivedAt = receivedAt,
        hasAttachment = hasAttachment,
    )

    private fun LocalDraftData.toEntity(dirtySync: Boolean): DraftEntity = DraftEntity(
        localId = localId,
        serverDraftId = serverDraftId,
        toRaw = to,
        ccRaw = cc,
        bccRaw = bcc,
        subject = subject,
        htmlBody = htmlBody,
        textBody = textBody,
        quoteHead = quoteHead,
        quoteText = quoteText,
        inReplyTo = inReplyTo,
        referencesJson = json.encodeToString(strListSer, references),
        attachmentsJson = json.encodeToString(attListSer, attachments),
        dirtySync = dirtySync,
        updatedAt = updatedAt,
    )

    private fun DraftEntity.toDomain(): LocalDraftData = LocalDraftData(
        localId = localId,
        serverDraftId = serverDraftId,
        to = toRaw,
        cc = ccRaw,
        bcc = bccRaw,
        subject = subject,
        htmlBody = htmlBody,
        textBody = textBody,
        quoteHead = quoteHead,
        quoteText = quoteText,
        inReplyTo = inReplyTo,
        references = runCatching { json.decodeFromString(strListSer, referencesJson) }.getOrDefault(emptyList()),
        attachments = runCatching { json.decodeFromString(attListSer, attachmentsJson) }.getOrDefault(emptyList()),
        updatedAt = updatedAt,
    )

    private fun DraftEntity.toSavePayload(): SaveDraftRequestPayload = SaveDraftRequestPayload(
        replaceServerDraftId = serverDraftId,
        to = toRaw,
        cc = ccRaw,
        bcc = bccRaw,
        subject = subject,
        htmlBody = htmlBody,
        textBody = textBody,
        inReplyTo = inReplyTo,
        references = runCatching { json.decodeFromString(strListSer, referencesJson) }.getOrDefault(emptyList()),
        attachments = runCatching { json.decodeFromString(attListSer, attachmentsJson) }.getOrDefault(emptyList()),
    )

    private data class Quadruple<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)
}
