package com.etsawaa.mail.ui.message

import com.etsawaa.mail.resources.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.zIndex
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import com.etsawaa.mail.ui.components.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.AttachmentItem
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.MailboxFolder
import com.etsawaa.mail.domain.MessageDetail
import com.etsawaa.mail.ui.components.EtsawaaOutlineButton
import com.etsawaa.mail.ui.components.HorizontalHairline
import com.etsawaa.mail.ui.components.SenderAvatar
import com.etsawaa.mail.ui.components.SafeMailWebView
import com.etsawaa.mail.ui.components.localizedFolderName
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette
import com.etsawaa.mail.ui.theme.MailIcons

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MessageReaderScreen(
    detail: MessageDetail?,
    isLoading: Boolean,
    currentMailbox: MailboxFolder?,
    allMailboxes: List<MailboxFolder>,
    lang: AppLang,
    showBackButton: Boolean,
    onBack: () -> Unit,
    onReply: (MessageDetail) -> Unit,
    onReplyAll: (MessageDetail) -> Unit,
    onForward: (MessageDetail) -> Unit,
    onToggleStar: (MessageDetail) -> Unit,
    onMarkUnread: (MessageDetail) -> Unit,
    onSpamToggle: (MessageDetail, isCurrentlySpam: Boolean) -> Unit,
    onDeleteOrDestroy: (MessageDetail, destroyForever: Boolean) -> Unit,
    onMoveToFolder: (MessageDetail, targetFolderId: String) -> Unit,
    onShowRemoteImages: (MessageDetail) -> Unit,
    onOpenAttachment: (AttachmentItem) -> Unit,
    onSaveAttachment: (AttachmentItem) -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    var showMoveSheet by remember { mutableStateOf(false) }
    var showDestroyConfirm by remember { mutableStateOf(false) }
    var showAllRecipients by rememberSaveable(detail?.id) { mutableStateOf(false) }
    var forceLightReaderInDark by rememberSaveable(detail?.id) { mutableStateOf(false) }

    val inTrash = currentMailbox?.role == "trash"
    val inSpam = currentMailbox?.role == "junk"

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.surfaceCard)
            .testTag("message_reader_screen"),
    ) {
        val compactHeight = maxHeight < 460.dp

        Column(modifier = Modifier.fillMaxSize()) {
            if (isLoading && detail == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = palette.brandAction)
                }
                return@Column
            }

            if (detail == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text(
                        text = stringResource(Res.string.pick_message),
                        style = MaterialTheme.typography.bodyLarge,
                        color = palette.textFaint,
                    )
                }
                return@Column
            }

            // Top action bar — horizontally scrollable so zero actions clip even on 360dp small phones!
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
                modifier = Modifier
                    .zIndex(1f)
                    .fillMaxWidth()
                    .background(palette.surfaceCard)
                    .height(if (compactHeight) 48.dp else 56.dp)
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 8.dp),
            ) {
            if (showBackButton) {
                IconButton(onClick = onBack, modifier = Modifier.testTag("reader_back_button")) {
                    Icon(MailIcons.Back, contentDescription = stringResource(Res.string.back), tint = palette.textPrimary)
                }
            }
            EtsawaaOutlineButton(
                text = stringResource(Res.string.reply),
                leadingIcon = MailIcons.Reply,
                onClick = { onReply(detail) },
                modifier = Modifier.testTag("reader_reply_button"),
            )
            IconButton(onClick = { onReplyAll(detail) }) {
                Icon(MailIcons.ReplyAll, contentDescription = stringResource(Res.string.reply_all), tint = palette.textMuted)
            }
            IconButton(onClick = { onForward(detail) }) {
                Icon(MailIcons.Forward, contentDescription = stringResource(Res.string.forward), tint = palette.textMuted)
            }
            IconButton(onClick = { onToggleStar(detail) }, modifier = Modifier.testTag("reader_star_button")) {
                Icon(
                    imageVector = if (detail.isFlagged) MailIcons.StarFilled else MailIcons.StarOutline,
                    contentDescription = stringResource(if (detail.isFlagged) Res.string.unstar else Res.string.star),
                    tint = if (detail.isFlagged) palette.brandActionText else palette.textMuted,
                )
            }
            IconButton(onClick = { onMarkUnread(detail) }) {
                Icon(MailIcons.MailUnread, contentDescription = stringResource(Res.string.mark_unread), tint = palette.textMuted)
            }
            IconButton(
                onClick = { showMoveSheet = true },
                modifier = Modifier.testTag("reader_move_button"),
            ) {
                Icon(MailIcons.Folder, contentDescription = stringResource(Res.string.move_to), tint = palette.textMuted)
            }
            IconButton(onClick = { onSpamToggle(detail, inSpam) }) {
                Icon(
                    imageVector = if (inSpam) MailIcons.NotSpam else MailIcons.Spam,
                    contentDescription = stringResource(if (inSpam) Res.string.not_spam else Res.string.report_spam),
                    tint = palette.textMuted,
                )
            }
            IconButton(
                onClick = {
                    if (inTrash) showDestroyConfirm = true else onDeleteOrDestroy(detail, false)
                },
                modifier = Modifier.testTag("reader_delete_button"),
            ) {
                Icon(
                    imageVector = MailIcons.Trash,
                    contentDescription = stringResource(if (inTrash) Res.string.delete_forever else Res.string.move_to_trash),
                    tint = palette.textMuted,
                )
            }
            if (palette.isDark) {
                IconButton(onClick = { forceLightReaderInDark = !forceLightReaderInDark }) {
                    Icon(
                        imageVector = if (forceLightReaderInDark) MailIcons.Moon else MailIcons.Sun,
                        contentDescription = stringResource(if (forceLightReaderInDark) Res.string.reader_dark_bg else Res.string.reader_light_bg),
                        tint = palette.textMuted,
                    )
                }
            }
        }
        HorizontalHairline(modifier = Modifier.zIndex(1f))

        // Message header
        val sender = detail.from.firstOrNull()
        Column(
            modifier = Modifier
                .zIndex(1f)
                .fillMaxWidth()
                .background(palette.surfaceCard)
                .padding(horizontal = 18.dp, vertical = if (compactHeight) 6.dp else 14.dp),
        ) {
            Text(
                text = detail.subject.ifBlank { stringResource(Res.string.no_subject) },
                style = if (compactHeight) MaterialTheme.typography.titleMedium else MaterialTheme.typography.titleLarge,
                color = palette.textPrimary,
                maxLines = if (compactHeight) 1 else 3,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(if (compactHeight) 4.dp else 12.dp))
            Row(
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showAllRecipients = !showAllRecipients },
            ) {
                SenderAvatar(name = sender?.name, email = sender?.email, size = 40.dp)
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = sender?.name?.takeIf { it.isNotBlank() } ?: sender?.email.orEmpty(),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = palette.textPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        if (!sender?.name.isNullOrBlank() && !sender?.email.isNullOrBlank()) {
                            Spacer(Modifier.width(6.dp))
                            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                Text(
                                    text = sender?.email.orEmpty(),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = palette.textMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                    val toLine = detail.to.joinToString(", ") { if (showAllRecipients) it.displayFull() else it.displayShort() }
                    if (toLine.isNotEmpty()) {
                        Text(
                            text = "${stringResource(Res.string.to)}: $toLine",
                            style = MaterialTheme.typography.bodySmall,
                            color = palette.textMuted,
                            maxLines = if (showAllRecipients) 5 else 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (detail.cc.isNotEmpty()) {
                        val ccLine = detail.cc.joinToString(", ") { if (showAllRecipients) it.displayFull() else it.displayShort() }
                        Text(
                            text = "${stringResource(Res.string.cc)}: $ccLine",
                            style = MaterialTheme.typography.bodySmall,
                            color = palette.textMuted,
                            maxLines = if (showAllRecipients) 5 else 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        text = EmailUtils.formatLongDate(detail.receivedAt, lang),
                        style = MaterialTheme.typography.labelSmall,
                        color = palette.textMuted,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
            }

            if (detail.blockedImages && !detail.showImages) {
                Spacer(Modifier.height(12.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(palette.surfaceBackground)
                        .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp)
                        .testTag("blocked_images_banner"),
                ) {
                    Icon(MailIcons.ImageOff, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(18.dp))
                    Text(
                        text = stringResource(Res.string.images_blocked),
                        style = MaterialTheme.typography.bodySmall,
                        color = palette.textBody,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(
                        onClick = { onShowRemoteImages(detail) },
                        modifier = Modifier.testTag("show_images_button"),
                    ) {
                        Text(
                            text = stringResource(Res.string.show_images),
                            style = MaterialTheme.typography.labelLarge,
                            color = palette.brandActionText,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }
        HorizontalHairline(modifier = Modifier.zIndex(1f))

        // Safe HTML body viewer
        SafeMailWebView(
            sanitizedHtml = detail.html,
            allowRemoteImages = detail.showImages,
            useDarkSurface = palette.isDark && !forceLightReaderInDark,
            isRtlUi = lang == AppLang.AR,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .testTag("safe_mail_webview"),
        )

        // Attachments strip
        if (detail.attachments.isNotEmpty()) {
            HorizontalHairline(modifier = Modifier.zIndex(1f))
            Column(
                modifier = Modifier
                    .zIndex(1f)
                    .fillMaxWidth()
                    .background(palette.surfaceBackground)
                    .padding(horizontal = 16.dp, vertical = if (compactHeight) 5.dp else 10.dp),
            ) {
                Text(
                    text = "${stringResource(Res.string.attachments)} (${detail.attachments.size})",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                )
                Spacer(Modifier.height(8.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                ) {
                    detail.attachments.forEach { att ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(palette.surfaceCard)
                                .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp))
                                .clickable { onOpenAttachment(att) }
                                .padding(start = 12.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
                        ) {
                            Icon(MailIcons.Paperclip, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(16.dp))
                            Column {
                                Text(
                                    text = att.name,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.textPrimary,
                                    maxLines = 1,
                                )
                                Text(
                                    text = EmailUtils.formatFileSize(att.size),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = palette.textMuted,
                                )
                            }
                            IconButton(onClick = { onSaveAttachment(att) }, modifier = Modifier.size(38.dp)) {
                                Icon(
                                    imageVector = MailIcons.Download,
                                    contentDescription = stringResource(Res.string.download),
                                    tint = palette.brandActionText,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
        }
    }

    if (showMoveSheet && detail != null) {
        ModalBottomSheet(
            onDismissRequest = { showMoveSheet = false },
            containerColor = palette.surfaceElevated,
        ) {
            Column(modifier = Modifier.padding(bottom = 24.dp)) {
                Text(
                    text = stringResource(Res.string.move_to),
                    style = MaterialTheme.typography.titleLarge,
                    color = palette.textPrimary,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
                )
                HorizontalHairline()
                allMailboxes
                    .filter { it.id != currentMailbox?.id && it.role != "drafts" }
                    .forEach { box ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    showMoveSheet = false
                                    onMoveToFolder(detail, box.id)
                                }
                                .padding(horizontal = 20.dp, vertical = 14.dp),
                        ) {
                            Icon(MailIcons.forFolderRole(box.role), contentDescription = null, tint = palette.textMuted)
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

    if (showDestroyConfirm && detail != null) {
        AlertDialog(
            onDismissRequest = { showDestroyConfirm = false },
            containerColor = palette.surfaceElevated,
            title = { Text(stringResource(Res.string.delete_forever), color = palette.textPrimary) },
            text = { Text(stringResource(Res.string.confirm_delete_forever), color = palette.textBody) },
            confirmButton = {
                TextButton(onClick = {
                    showDestroyConfirm = false
                    onDeleteOrDestroy(detail, true)
                }) {
                    Text(stringResource(Res.string.delete_forever), color = palette.statusDanger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDestroyConfirm = false }) {
                    Text(stringResource(Res.string.cancel), color = palette.textMuted)
                }
            },
        )
    }
}
