package com.etsawaa.mail.ui.staff

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.RoundIcon
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

internal data class DiscussionAnchor(val type: String, val id: String? = null)

@Composable
private fun discussionTitle(type: String): String {
    val t = tr()
    return when (type) {
        "status" -> t.pick("مناقشة الحالة", "Status discussion")
        "contacts" -> t.pick("مناقشة أرقام الاتصال", "Contact numbers discussion")
        "voice" -> t.pick("مناقشة الملاحظة الصوتية", "Voice note discussion")
        "photo" -> t.pick("مناقشة الصور", "Photo discussion")
        "appointment" -> t.pick("مناقشة الموعد", "Appointment discussion")
        else -> t.pick("مناقشة التاجر", "Merchant discussion")
    }
}

@Composable
internal fun DiscussionButton(anchor: DiscussionAnchor, threads: List<JsonObject>, messages: List<JsonObject>, viewer: String?, open: () -> Unit) {
    val t = tr()
    val ids = threads.filter { it.str("anchor_type") == anchor.type && it.strOrNull("anchor_id") == anchor.id }.mapTo(hashSetOf()) { it.str("id") }
    val unread = messages.count { it.str("thread_id") in ids && it.str("recipient_id") == viewer && it.strOrNull("read_at") == null }
    val title = discussionTitle(anchor.type)
    RoundIcon(AppIcons.Message, if (unread > 0) t.pick("$title، رسائل غير مقروءة", "$title, unread messages") else title, open, badge = unread)
}

@Composable
internal fun MerchantDiscussion(
    business: JsonObject,
    anchor: DiscussionAnchor,
    thread: JsonObject?,
    viewer: String?,
    admin: Boolean,
    onClose: () -> Unit,
) {
    val t = tr()
    val repo = LocalStaff.current
    val threadId = thread?.str("id")
    val state = rows("business_thread_messages")
    val messages = state.rows.filter { threadId != null && it.str("thread_id") == threadId }.sortedBy { it.str("created_at") }
    val unread = messages.filter { it.str("recipient_id") == viewer && it.strOrNull("read_at") == null }.map { it.str("id") }
    val employee = merchantEmployee(business)
    val canReply = employee != null && (thread == null || thread.str("employee_id") == employee) &&
        ((admin && viewer != employee) || (thread != null && viewer == employee))
    var body by rememberSaveable(anchor.type, anchor.id) { mutableStateOf("") }
    val (action, run) = rememberAction()
    LaunchedEffect(threadId, unread) {
        if (threadId != null && unread.isNotEmpty()) {
            runCatching { repo.command("read_business_thread", buildJsonObject { put("thread_id", threadId) }) }
        }
    }
    AlertDialog(
        onDismissRequest = { if (!action.busy) onClose() },
        title = { T(discussionTitle(anchor.type), size = 17.sp, weight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (state.loading && messages.isEmpty()) Loading()
                else if (state.error != null) ErrorBanner(t.error(state.error), onRetry = { repo.ensure("business_thread_messages", true) }, retryLabel = t("Retry"))
                else if (messages.isEmpty()) T(t.pick("لا توجد رسائل في هذه المناقشة.", "No messages in this discussion."), size = 12.sp, color = pal.textMuted)
                else LazyColumn(Modifier.heightIn(max = 240.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(messages, key = { it.str("id") }) { message ->
                        AppCard(color = if (message.str("author_id") == viewer) pal.statusInfoSoft else pal.surfaceCard) {
                            T(repo.name(message.str("author_id")), size = 12.sp, weight = FontWeight.Bold)
                            T(message.str("body"), size = 13.sp)
                            T(dateTime(message.str("created_at"), t.arabic), size = 10.sp, color = pal.textMuted)
                        }
                    }
                }
                if (canReply) {
                    Field(body, { body = it.take(4000) }, t.pick("الرد", "Reply"), singleLine = false, minLines = 2)
                    action.error?.let { ErrorBanner(t.error(it)) }
                    Btn(t.pick("إرسال الرد", "Send reply"), {
                        run({
                            repo.command("send_business_thread_message", buildJsonObject {
                                put("business_id", business.str("id"))
                                put("anchor_type", anchor.type)
                                if (anchor.id == null) put("anchor_id", JsonNull) else put("anchor_id", anchor.id)
                                put("body", body.trim())
                            })
                        }) { body = "" }
                    }, Modifier.fillMaxWidth(), enabled = body.isNotBlank(), busy = action.busy, icon = AppIcons.Send)
                }
            }
        },
        confirmButton = { TextButton(onClick = onClose, enabled = !action.busy) { T(t.pick("إغلاق", "Close")) } },
    )
}
