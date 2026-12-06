package com.etsawaa.mail.ui.compose

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.R
import com.etsawaa.mail.domain.AttachmentItem
import com.etsawaa.mail.domain.BlockFormat
import com.etsawaa.mail.domain.ComposeMode
import com.etsawaa.mail.domain.EmailAddr
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.LocalDraftData
import com.etsawaa.mail.domain.ParagraphDir
import com.etsawaa.mail.domain.RichEditorSnapshot
import com.etsawaa.mail.domain.RichTextCodec
import com.etsawaa.mail.ui.components.EtsawaaOutlineButton
import com.etsawaa.mail.ui.components.EtsawaaPrimaryButton
import com.etsawaa.mail.ui.components.EtsawaaTextField
import com.etsawaa.mail.ui.components.HorizontalHairline
import com.etsawaa.mail.ui.components.StatusBanner
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette
import com.etsawaa.mail.ui.theme.MailIcons
import kotlinx.coroutines.delay

@Composable
fun ComposeScreen(
    mode: ComposeMode,
    initialDraft: LocalDraftData,
    isSending: Boolean,
    draftSavingState: String?, // null, "saving", "saved"
    errorMessage: String?,
    onAutoSaveDraft: (LocalDraftData) -> Unit,
    onCloseSavingDraft: (LocalDraftData) -> Unit,
    onDiscardDraft: (LocalDraftData) -> Unit,
    onPickAttachments: (List<Uri>) -> Unit,
    onRemoveAttachment: (AttachmentItem) -> Unit,
    onSend: (LocalDraftData) -> Unit,
    loadDirectory: suspend () -> List<EmailAddr>? = { null },
) {
    val palette = LocalEtsawaaPalette.current

    var toValue by androidx.compose.runtime.saveable.rememberSaveable(initialDraft.localId) { mutableStateOf(commitRecipientInput(initialDraft.to)) }
    var ccValue by androidx.compose.runtime.saveable.rememberSaveable(initialDraft.localId) { mutableStateOf(commitRecipientInput(initialDraft.cc)) }
    var bccValue by androidx.compose.runtime.saveable.rememberSaveable(initialDraft.localId) { mutableStateOf(commitRecipientInput(initialDraft.bcc)) }
    var showCcBcc by androidx.compose.runtime.saveable.rememberSaveable(initialDraft.localId) { mutableStateOf(initialDraft.cc.isNotBlank() || initialDraft.bcc.isNotBlank()) }
    var showDirectory by remember { mutableStateOf(false) }
    var subjectValue by androidx.compose.runtime.saveable.rememberSaveable(initialDraft.localId) { mutableStateOf(initialDraft.subject) }

    var richSnapshot by androidx.compose.runtime.saveable.rememberSaveable(initialDraft.localId, stateSaver = androidx.compose.runtime.saveable.Saver<RichEditorSnapshot,String>(
        save = { RichTextCodec.toSanitizedHtmlAndPlain(it).first }, restore = { RichTextCodec.fromHtml(it) }
    )) {
        mutableStateOf(
            if (initialDraft.htmlBody.isNotBlank()) {
                RichTextCodec.fromHtml(initialDraft.htmlBody)
            } else {
                RichEditorSnapshot(text = initialDraft.textBody)
            }
        )
    }
    var textFieldValue by remember(initialDraft.localId) {
        mutableStateOf(TextFieldValue(text = richSnapshot.text, selection = TextRange(0)))
    }

    var activeBold by remember { mutableStateOf(false) }
    var activeItalic by remember { mutableStateOf(false) }
    var activeUnderline by remember { mutableStateOf(false) }
    var activeStrike by remember { mutableStateOf(false) }
    var showLinkDialog by remember { mutableStateOf(false) }
    var linkUrlInput by remember { mutableStateOf("https://") }
    var showQuotedExpanded by remember { mutableStateOf(true) }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isNotEmpty()) onPickAttachments(uris)
    }

    fun buildCurrentDraft(): LocalDraftData {
        val (cleanHtml, cleanPlain) = RichTextCodec.toSanitizedHtmlAndPlain(richSnapshot)
        return initialDraft.copy(
            to = toValue.trimEnd(' ', ','),
            cc = ccValue.trimEnd(' ', ','),
            bcc = bccValue.trimEnd(' ', ','),
            subject = subjectValue,
            htmlBody = cleanHtml,
            textBody = cleanPlain,
        )
    }

    // Debounced auto-save & server draft sync every 1.8s when content changes
    LaunchedEffect(toValue, ccValue, bccValue, subjectValue, richSnapshot, initialDraft.attachments) {
        val hasContent = toValue.isNotBlank() || ccValue.isNotBlank() || bccValue.isNotBlank() ||
            subjectValue.isNotBlank() || richSnapshot.text.trim().isNotEmpty() || initialDraft.attachments.isNotEmpty()
        if (!hasContent) return@LaunchedEffect
        delay(1800)
        onAutoSaveDraft(buildCurrentDraft())
    }

    val latestDraft by androidx.compose.runtime.rememberUpdatedState(buildCurrentDraft())
    androidx.compose.runtime.DisposableEffect(initialDraft.localId) {
        onDispose { onAutoSaveDraft(latestDraft) }
    }

    val currentLineIdx = textFieldValue.text
        .substring(0, textFieldValue.selection.start.coerceIn(0, textFieldValue.text.length))
        .count { it == '\n' }
    val currentBlockMeta = richSnapshot.lineBlocks.getOrElse(currentLineIdx) { com.etsawaa.mail.domain.LineBlockMeta() }

    val titleRes = when (mode) {
        ComposeMode.REPLY -> R.string.reply
        ComposeMode.REPLY_ALL -> R.string.reply_all
        ComposeMode.FORWARD -> R.string.forward
        else -> R.string.new_message
    }

    if (showDirectory) StaffDirectoryPicker(
        load = loadDirectory,
        onClose = { showDirectory = false },
        onPick = { address ->
            val current = EmailUtils.parseRecipientList(toValue)
            if (current.list.none { it.email.equals(address.email, ignoreCase = true) }) {
                if (current.badToken == null) toValue = commitRecipientInput(EmailUtils.formatAddressInput(current.list + address))
                else toValue = address.displayFull() + ", " + toValue
            }
            showDirectory = false
        },
    )
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.surfaceCard)
            .imePadding()
            .testTag("compose_screen"),
    ) {
        // Top Header Bar
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .padding(horizontal = 10.dp),
        ) {
            IconButton(
                onClick = { onCloseSavingDraft(buildCurrentDraft()) },
                modifier = Modifier.testTag("compose_close_button"),
            ) {
                Icon(MailIcons.Back, contentDescription = stringResource(R.string.back), tint = palette.textPrimary)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stringResource(titleRes),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = palette.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (draftSavingState != null) {
                    Text(
                        text = stringResource(if (draftSavingState == "saving") R.string.draft_saving else R.string.draft_saved),
                        style = MaterialTheme.typography.labelSmall,
                        color = palette.textMuted,
                    )
                }
            }
            EtsawaaOutlineButton(
                text = stringResource(R.string.discard),
                onClick = { onDiscardDraft(buildCurrentDraft()) },
                modifier = Modifier.testTag("compose_discard_button"),
            )
            EtsawaaPrimaryButton(
                text = if (isSending) stringResource(R.string.sending) else stringResource(R.string.send),
                loading = isSending,
                leadingIcon = MailIcons.Sent,
                onClick = { onSend(buildCurrentDraft()) },
                modifier = Modifier.testTag("compose_send_button"),
            )
        }
        HorizontalHairline()

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState()),
        ) {
            if (!errorMessage.isNullOrBlank()) {
                StatusBanner(
                    text = errorMessage,
                    isError = true,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                )
            }

            // To / Cc / Bcc / Subject Rows
            AddressRow(
                label = stringResource(R.string.to),
                value = toValue,
                onValueChange = { toValue = it },
                testTag = "compose_to_field",
                trailing = {
                    IconButton(onClick = { showDirectory = true }) {
                        Icon(com.etsawaa.mail.ui.kit.AppIcons.Users, contentDescription = stringResource(R.string.staff_directory), tint = palette.textMuted)
                    }
                    if (!showCcBcc) {
                        TextButton(onClick = { showCcBcc = true }) {
                            Text(
                                text = stringResource(R.string.show_cc_bcc),
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.SemiBold,
                                color = palette.textMuted,
                            )
                        }
                    }
                },
            )
            HorizontalHairline()

            if (showCcBcc) {
                AddressRow(
                    label = stringResource(R.string.cc),
                    value = ccValue,
                    onValueChange = { ccValue = it },
                    testTag = "compose_cc_field",
                )
                HorizontalHairline()
                AddressRow(
                    label = stringResource(R.string.bcc),
                    value = bccValue,
                    onValueChange = { bccValue = it },
                    testTag = "compose_bcc_field",
                )
                HorizontalHairline()
            }

            RecipientRow(
                label = stringResource(R.string.subject),
                value = subjectValue,
                onValueChange = { subjectValue = it },
                forceLtr = false,
                boldText = true,
                testTag = "compose_subject_field",
            )
            HorizontalHairline()

            // Rich-Text Formatting Toolbar
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.surfaceBackground)
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 8.dp, vertical = 4.dp)
                    .testTag("rich_text_toolbar"),
            ) {
                FormatIconBtn(
                    icon = MailIcons.Bold,
                    contentDesc = stringResource(R.string.fmt_bold),
                    active = activeBold,
                    testTag = "fmt_bold_btn",
                    onClick = {
                        val sel = textFieldValue.selection
                        if (!sel.collapsed) {
                            richSnapshot = RichTextCodec.applySpanToggle(richSnapshot, sel.start, sel.end, toggleBold = true)
                        } else {
                            activeBold = !activeBold
                        }
                    },
                )
                FormatIconBtn(
                    icon = MailIcons.Italic,
                    contentDesc = stringResource(R.string.fmt_italic),
                    active = activeItalic,
                    testTag = "fmt_italic_btn",
                    onClick = {
                        val sel = textFieldValue.selection
                        if (!sel.collapsed) {
                            richSnapshot = RichTextCodec.applySpanToggle(richSnapshot, sel.start, sel.end, toggleItalic = true)
                        } else {
                            activeItalic = !activeItalic
                        }
                    },
                )
                FormatIconBtn(
                    icon = MailIcons.Underline,
                    contentDesc = stringResource(R.string.fmt_underline),
                    active = activeUnderline,
                    testTag = "fmt_underline_btn",
                    onClick = {
                        val sel = textFieldValue.selection
                        if (!sel.collapsed) {
                            richSnapshot = RichTextCodec.applySpanToggle(richSnapshot, sel.start, sel.end, toggleUnderline = true)
                        } else {
                            activeUnderline = !activeUnderline
                        }
                    },
                )
                FormatIconBtn(
                    icon = MailIcons.Strikethrough,
                    contentDesc = stringResource(R.string.fmt_strikethrough),
                    active = activeStrike,
                    testTag = "fmt_strike_btn",
                    onClick = {
                        val sel = textFieldValue.selection
                        if (!sel.collapsed) {
                            richSnapshot = RichTextCodec.applySpanToggle(richSnapshot, sel.start, sel.end, toggleStrike = true)
                        } else {
                            activeStrike = !activeStrike
                        }
                    },
                )
                FormatIconBtn(
                    icon = MailIcons.BulletList,
                    contentDesc = stringResource(R.string.fmt_bullet_list),
                    active = currentBlockMeta.format == BlockFormat.BULLET_LIST,
                    testTag = "fmt_bullet_btn",
                    onClick = {
                        richSnapshot = RichTextCodec.updateParagraphBlock(
                            richSnapshot,
                            textFieldValue.selection.start,
                            newFormat = BlockFormat.BULLET_LIST,
                        )
                    },
                )
                FormatIconBtn(
                    icon = MailIcons.NumberedList,
                    contentDesc = stringResource(R.string.fmt_numbered_list),
                    active = currentBlockMeta.format == BlockFormat.NUMBERED_LIST,
                    testTag = "fmt_number_btn",
                    onClick = {
                        richSnapshot = RichTextCodec.updateParagraphBlock(
                            richSnapshot,
                            textFieldValue.selection.start,
                            newFormat = BlockFormat.NUMBERED_LIST,
                        )
                    },
                )
                FormatIconBtn(
                    icon = MailIcons.Quote,
                    contentDesc = stringResource(R.string.fmt_quote),
                    active = currentBlockMeta.format == BlockFormat.QUOTE,
                    testTag = "fmt_quote_btn",
                    onClick = {
                        richSnapshot = RichTextCodec.updateParagraphBlock(
                            richSnapshot,
                            textFieldValue.selection.start,
                            newFormat = BlockFormat.QUOTE,
                        )
                    },
                )
                FormatIconBtn(
                    icon = MailIcons.Link,
                    contentDesc = stringResource(R.string.fmt_link),
                    active = false,
                    testTag = "fmt_link_btn",
                    onClick = { showLinkDialog = true },
                )
                TextButton(
                    onClick = {
                        val nextDir = if (currentBlockMeta.dir == ParagraphDir.RTL) ParagraphDir.LTR else ParagraphDir.RTL
                        richSnapshot = RichTextCodec.updateParagraphBlock(
                            richSnapshot,
                            textFieldValue.selection.start,
                            newDir = nextDir,
                        )
                    },
                    modifier = Modifier.height(40.dp),
                ) {
                    Text(
                        text = if (currentBlockMeta.dir == ParagraphDir.RTL) "RTL" else if (currentBlockMeta.dir == ParagraphDir.LTR) "LTR" else "AUTO",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                    )
                }
                FormatIconBtn(
                    icon = MailIcons.ClearFormat,
                    contentDesc = stringResource(R.string.fmt_clear),
                    active = false,
                    testTag = "fmt_clear_btn",
                    onClick = {
                        val sel = textFieldValue.selection
                        if (!sel.collapsed) {
                            richSnapshot = RichTextCodec.applySpanToggle(richSnapshot, sel.start, sel.end, clearAll = true)
                        }
                        activeBold = false; activeItalic = false; activeUnderline = false; activeStrike = false
                    },
                )
            }
            HorizontalHairline()

            // Rich-Text Editor Surface
            val styledAnnotated = remember(richSnapshot, palette.brandActionText) {
                RichTextCodec.buildAnnotatedString(richSnapshot, linkColor = palette.brandActionText)
            }

            val blockPrefixHint = when (currentBlockMeta.format) {
                BlockFormat.BULLET_LIST -> "• List"
                BlockFormat.NUMBERED_LIST -> "1. List"
                BlockFormat.QUOTE -> "Quote"
                BlockFormat.PARAGRAPH -> null
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 14.dp),
            ) {
                if (blockPrefixHint != null) {
                    Text(
                        text = blockPrefixHint,
                        style = MaterialTheme.typography.labelSmall,
                        color = palette.brandActionText,
                        modifier = Modifier.padding(bottom = 4.dp),
                    )
                }
                BasicTextField(
                    value = textFieldValue,
                    onValueChange = { nextVal ->
                        richSnapshot = RichTextCodec.reconcileEdit(
                            oldSnapshot = richSnapshot,
                            newText = nextVal.text,
                            activeBold = activeBold,
                            activeItalic = activeItalic,
                            activeUnderline = activeUnderline,
                            activeStrike = activeStrike,
                        )
                        textFieldValue = nextVal
                    },
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = palette.textPrimary),
                    cursorBrush = SolidColor(palette.brandAction),
                    visualTransformation = { _ ->
                        TransformedText(styledAnnotated, OffsetMapping.Identity)
                    },
                    decorationBox = { innerTextField ->
                        Box(modifier = Modifier.heightIn(min = 210.dp).fillMaxWidth()) {
                            if (textFieldValue.text.isEmpty()) {
                                Text(
                                    text = stringResource(R.string.message),
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = palette.textFaint,
                                )
                            }
                            innerTextField()
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("compose_body_editor"),
                )
            }

            // Quoted original message preview (Reply / Forward)
            if (initialDraft.quoteText.isNotBlank()) {
                Column(
                    modifier = Modifier
                        .padding(horizontal = 18.dp, vertical = 8.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(palette.surfaceBackground)
                        .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp))
                        .padding(12.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { showQuotedExpanded = !showQuotedExpanded },
                    ) {
                        Text(
                            text = initialDraft.quoteHead.ifBlank { stringResource(R.string.quoted_message) },
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.textMuted,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (showQuotedExpanded) {
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = initialDraft.quoteText,
                            style = MaterialTheme.typography.bodySmall,
                            color = palette.textMuted,
                            maxLines = 12,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            // Attachments Picker & Chips
            HorizontalHairline(modifier = Modifier.padding(top = 8.dp))
            val totalAttBytes = initialDraft.attachments.sumOf { it.size }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 14.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    EtsawaaOutlineButton(
                        text = stringResource(R.string.attach),
                        leadingIcon = MailIcons.Paperclip,
                        onClick = { filePicker.launch(arrayOf("*/*")) },
                        modifier = Modifier.testTag("compose_attach_button"),
                    )
                    if (initialDraft.attachments.isNotEmpty()) {
                        Text(
                            text = "${EmailUtils.formatFileSize(totalAttBytes)} / 25 MB",
                            style = MaterialTheme.typography.labelSmall,
                            color = palette.textMuted,
                        )
                    }
                }

                if (initialDraft.attachments.isNotEmpty()) {
                    Spacer(Modifier.height(10.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        initialDraft.attachments.forEach { att ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(palette.surfaceBackground)
                                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp))
                                    .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                            ) {
                                Icon(MailIcons.Paperclip, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(16.dp))
                                Text(
                                    text = att.name,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = palette.textPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = EmailUtils.formatFileSize(att.size),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = palette.textMuted,
                                )
                                IconButton(onClick = { onRemoveAttachment(att) }, modifier = Modifier.size(36.dp)) {
                                    Icon(MailIcons.Close, contentDescription = stringResource(R.string.discard), tint = palette.textMuted, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showLinkDialog) {
        AlertDialog(
            onDismissRequest = { showLinkDialog = false },
            containerColor = palette.surfaceElevated,
            title = { Text(stringResource(R.string.fmt_link), color = palette.textPrimary) },
            text = {
                EtsawaaTextField(
                    value = linkUrlInput,
                    onValueChange = { linkUrlInput = it },
                    label = stringResource(R.string.fmt_link_url),
                    forceLtr = true,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val url = linkUrlInput.trim()
                    if (url.isNotEmpty()) {
                        val sel = textFieldValue.selection
                        if (!sel.collapsed) {
                            richSnapshot = RichTextCodec.applySpanToggle(richSnapshot, sel.start, sel.end, setLink = url)
                        } else {
                            val pos = sel.start.coerceIn(0, textFieldValue.text.length)
                            val inserted = textFieldValue.text.substring(0, pos) + url + textFieldValue.text.substring(pos)
                            val updated = RichTextCodec.reconcileEdit(richSnapshot, inserted, false, false, false, false)
                            richSnapshot = RichTextCodec.applySpanToggle(updated, pos, pos + url.length, setLink = url)
                            textFieldValue = TextFieldValue(inserted, TextRange(pos + url.length))
                        }
                    }
                    showLinkDialog = false
                }) {
                    Text(stringResource(R.string.confirm), color = palette.brandActionText, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLinkDialog = false }) {
                    Text(stringResource(R.string.cancel), color = palette.textMuted)
                }
            },
        )
    }
}

@Composable
private fun AddressRow(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    testTag: String,
    trailing: (@Composable () -> Unit)? = null,
) {
    val palette = LocalEtsawaaPalette.current
    val lastSeparator = value.lastIndexOfAny(charArrayOf(',', ';', '\n'))
    val parsed = EmailUtils.parseRecipientList(value.take(lastSeparator + 1))
    val prefix = if (parsed.badToken == null) EmailUtils.formatAddressInput(parsed.list) else ""
    val remaining = if (parsed.badToken == null) value.substring(lastSeparator + 1).trimStart() else value
    fun joined(text: String) = if (prefix.isEmpty()) text else "$prefix, $text"

    Row(
        Modifier.fillMaxWidth().heightIn(min = 46.dp).padding(horizontal = 12.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(label, Modifier.width(42.dp), color = palette.textMuted, style = MaterialTheme.typography.labelSmall)
        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
            Column(Modifier.weight(1f)) {
                if (parsed.badToken == null && parsed.list.isNotEmpty()) {
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        parsed.list.forEachIndexed { index, address ->
                            InputChip(
                                selected = false,
                                onClick = {
                                    val other = EmailUtils.formatAddressInput(parsed.list.filterIndexed { i, _ -> i != index })
                                    onValueChange(if (other.isBlank()) remaining else "$other, $remaining")
                                },
                                label = { Text(address.displayShort(), maxLines = 1) },
                                trailingIcon = {
                                    Icon(MailIcons.Close, contentDescription = stringResource(R.string.remove_recipient, address.displayFull()), Modifier.size(15.dp))
                                },
                            )
                        }
                    }
                }
                BasicTextField(
                    remaining, { edit -> onValueChange(joined(edit)) },
                    singleLine = true,
                    cursorBrush = SolidColor(palette.brandAction),
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = palette.textPrimary),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { onValueChange(commitRecipientInput(joined(remaining))) }),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 32.dp).testTag(testTag),
                )
            }
        }
        trailing?.invoke()
    }
}

private fun commitRecipientInput(input: String): String {
    val parsed = EmailUtils.parseRecipientList(input)
    return if (parsed.badToken == null && parsed.list.isNotEmpty()) EmailUtils.formatAddressInput(parsed.list) + ", " else input
}

@Composable
private fun RecipientRow(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    forceLtr: Boolean,
    testTag: String,
    boldText: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
) {
    val palette = LocalEtsawaaPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 50.dp)
            .padding(horizontal = 18.dp, vertical = 4.dp),
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = palette.textMuted,
            modifier = Modifier.width(68.dp),
        )
        val input: @Composable () -> Unit = {
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                singleLine = true,
                cursorBrush = SolidColor(palette.brandAction),
                textStyle = MaterialTheme.typography.bodyLarge.copy(
                    color = palette.textPrimary,
                    fontWeight = if (boldText) FontWeight.SemiBold else FontWeight.Normal,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag(testTag),
            )
        }
        Box(modifier = Modifier.weight(1f)) {
            if (forceLtr) {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    input()
                }
            } else {
                input()
            }
        }
        trailing?.invoke()
    }
}

@Composable
private fun FormatIconBtn(
    icon: ImageVector,
    contentDesc: String,
    active: Boolean,
    testTag: String,
    onClick: () -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    IconButton(
        onClick = onClick,
        modifier = Modifier
            .size(40.dp)
            .clip(RoundedCornerShape(6.dp))
            .background(if (active) palette.brandSoft else palette.surfaceBackground)
            .testTag(testTag),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDesc,
            tint = if (active) palette.brandActionText else palette.textBody,
            modifier = Modifier.size(18.dp),
        )
    }
}
