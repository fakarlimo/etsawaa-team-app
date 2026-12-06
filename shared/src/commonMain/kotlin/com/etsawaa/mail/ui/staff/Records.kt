package com.etsawaa.mail.ui.staff

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.LocalNav
import com.etsawaa.mail.ui.app.Page
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.ChipRow
import com.etsawaa.mail.ui.kit.EmptyState
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.StatusPill
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.SearchField
import com.etsawaa.mail.ui.kit.pal
import com.etsawaa.mail.staff.error
import kotlinx.serialization.json.JsonObject

/** How a value of a column is shown. */
enum class Fmt { TEXT, MONEY, DAY, DATETIME, PERSON, STATUS, BOOL }

data class Col(val key: String, val label: String, val fmt: Fmt = Fmt.TEXT)

/** A read view of one portal table: search, optional status filter, rows, and a details page. */
data class RecordSpec(
    val table: String,
    val title: String,
    val primary: (JsonObject) -> String,
    val secondary: List<Col> = emptyList(),
    val status: String? = null,
    val person: String? = null,
    val sort: (List<JsonObject>) -> List<JsonObject> = { it.sortedByDescending { r -> r.strOrNull("created_at") ?: r.strOrNull("day") ?: r.strOrNull("starts_on") ?: "" } },
    val filter: (JsonObject) -> Boolean = { true },
    val detail: List<Col> = emptyList(),
)

@Composable
fun fmt(row: JsonObject, col: Col): String {
    val t = tr()
    val raw = row.strOrNull(col.key) ?: return "—"
    val repo = LocalStaff.current
    return when (col.fmt) {
        Fmt.TEXT -> t(raw)
        Fmt.MONEY -> money(raw.toDoubleOrNull() ?: 0.0, t.arabic, row.strOrNull("currency") ?: "EGP")
        Fmt.DAY -> day(raw, t.arabic)
        Fmt.DATETIME -> dateTime(raw, t.arabic)
        Fmt.PERSON -> repo.name(raw)
        Fmt.STATUS -> t.label(raw)
        Fmt.BOOL -> if (raw == "true") t("Yes") else t("No")
    }
}

@Composable
fun RecordsScreen(spec: RecordSpec, actions: @Composable () -> Unit = {}, header: (androidx.compose.foundation.lazy.LazyListScope.() -> Unit)? = null) {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    directory()
    val state = rows(spec.table)
    var q by rememberSaveable(spec.table) { mutableStateOf("") }
    var status by rememberSaveable(spec.table) { mutableStateOf("all") }
    val base = spec.sort(state.rows.filter(spec.filter))
    val statuses = spec.status?.let { s -> base.mapNotNull { it.strOrNull(s) }.distinct() }.orEmpty()
    val shown = base.filter { r ->
        (status == "all" || r.strOrNull(spec.status ?: "") == status) &&
            (q.isBlank() || r.toString().contains(q.trim(), ignoreCase = true) || repo.name(r.strOrNull(spec.person ?: "")).contains(q.trim(), ignoreCase = true))
    }
    PageFrame(spec.title, t.pick("${shown.size} سجل", "${shown.size} records"), onRefresh = { repo.load(spec.table) }, actions = actions) {
        header?.invoke(this)
        item { SearchField(q, { q = it }, t("Search")) }
        if (statuses.size > 1) item { ChipRow(listOf("all" to t("All")) + statuses.map { it to t.label(it) }, status, { status = it }) }
        state.error?.let { e -> item { ErrorBanner(t.error(e), onRetry = { repo.ensure(spec.table, force = true) }, retryLabel = t("Retry")) } }
        if (state.loading && state.rows.isEmpty()) item { Loading() }
        else if (shown.isEmpty()) item { EmptyState(t("No records yet"), icon = AppIcons.File) }
        items(shown.size) { i ->
            val r = shown[i]
            AppCard(padding = PaddingValues(0.dp), onClick = { nav.open(Page.RECORD, "${spec.table}:${r.str(com.etsawaa.mail.staff.StaffClient.primaryKey(spec.table))}") }) {
                ListRow(
                    title = spec.primary(r),
                    subtitle = spec.secondary.map { c -> "${c.label}: ${fmt(r, c)}" }.joinToString(" · "),
                    leading = spec.person?.let { p -> { Avatar(r.strOrNull(p), repo.name(r.strOrNull(p)), 38.dp) } },
                    trailing = spec.status?.let { s -> { r.strOrNull(s)?.let { StatusPill(it, t.label(it)) } } },
                )
            }
        }
    }
}

/** Details of any record: every column with a readable label. Opened as Page.RECORD with "table:id". */
@Composable
fun RecordDetailScreen(arg: String?) {
    val t = tr()
    val table = arg?.substringBefore(':').orEmpty()
    val id = arg?.substringAfter(':').orEmpty()
    val state = rows(table)
    directory()
    val r = state.rows.firstOrNull { it.str(com.etsawaa.mail.staff.StaffClient.primaryKey(table)) == id }
    PageFrame(t("Details")) {
        if (r == null) { item { if (state.loading) Loading() else EmptyState(t("No records yet")) }; return@PageFrame }
        item {
            AppCard {
                r.keys.filter { it !in HIDDEN_KEYS && !it.endsWith("_path") }.forEach { k ->
                    val col = Col(k, humanize(k), guessFmt(k))
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        T(t(col.label), Modifier.weight(0.42f), size = 12.sp, color = pal.textMuted, weight = FontWeight.SemiBold)
                        Column(Modifier.weight(0.58f)) {
                            if (col.fmt == Fmt.STATUS) r.strOrNull(k)?.let { StatusPill(it, t.label(it)) } ?: T("—")
                            else T(fmt(r, col), size = 13.sp)
                        }
                    }
                }
            }
        }
    }
}

private val HIDDEN_KEYS = setOf("id", "version", "normalized_name", "normalized_url", "normalized_number", "snapshot", "payload")

fun humanize(key: String): String = key.removeSuffix("_id").replace('_', ' ').replaceFirstChar { it.uppercase() }

fun guessFmt(key: String): Fmt = when {
    key == "status" || key == "kind" || key == "role" || key == "outcome" || key == "pay_mode" -> Fmt.STATUS
    key.endsWith("_id") || key in setOf("actor_id", "approved_by", "reviewed_by", "rated_by", "created_by", "submitted_by", "updated_by") -> Fmt.PERSON
    key.endsWith("_at") -> Fmt.DATETIME
    key.endsWith("_on") || key == "day" -> Fmt.DAY
    key in setOf("amount", "base_salary", "reward", "commission", "pickup_cost", "return_fee", "shipping_cost", "price") -> Fmt.MONEY
    key in setOf("archived", "active", "excluded", "settled", "enabled") -> Fmt.BOOL
    else -> Fmt.TEXT
}
