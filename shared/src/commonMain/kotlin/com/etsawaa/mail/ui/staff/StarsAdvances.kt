package com.etsawaa.mail.ui.staff

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.ui.kit.ChipRow
import com.etsawaa.mail.ui.kit.EmptyState
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.StatTile
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.SearchField
import com.etsawaa.mail.ui.kit.pal
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

// ---------------------------------------------------------------- stars (admin), same as the website's /stars

private fun signedStars(v: String) = if (v.startsWith("-") || v == "0") v else "+$v"

@Composable
fun StarsAdminScreen() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val cycles = rows("work_cycles").rows
    var chosen by rememberSaveable { mutableStateOf("") }
    var search by rememberSaveable { mutableStateOf("") }
    var reload by remember { mutableIntStateOf(0) }
    var cell by remember { mutableStateOf<Pair<JsonObject, String>?>(null) }
    val now = today()
    val cycleRow = cycles.firstOrNull { it.str("id") == chosen } ?: cycles.firstOrNull { it.str("starts_on") <= now.toString() && it.str("ends_on") >= now.toString() }
    var people by remember { mutableStateOf<List<JsonObject>?>(null) }
    var failed by remember { mutableStateOf<String?>(null) }
    val (action, run) = rememberAction()
    LaunchedEffect(cycleRow?.str("id"), reload) {
        val id = cycleRow?.str("id") ?: return@LaunchedEffect
        people = null; failed = null
        runCatching { (repo.rpc("staff_stars_cycle", buildJsonObject { put("p_cycle", id) }) as? JsonArray)?.map { it.jsonObject }.orEmpty() }
            .onSuccess { people = it }.onFailure { failed = (it as? com.etsawaa.mail.staff.StaffException)?.code ?: "REQUEST_FAILED" }
    }
    fun go(day: LocalDate) = run({
        val next = repo.command("ensure_cycle", buildJsonObject { put("day", day.toString()) })
        repo.load("work_cycles")
        chosen = next.str("id")
    }, null)
    val days = cycleRow?.let { c -> generateSequence(LocalDate.parse(c.str("starts_on"))) { it.plusDays(1) }.takeWhile { it <= LocalDate.parse(c.str("ends_on")) }.toList() }.orEmpty()
    val shown = people.orEmpty().filter { it.str("full_name").contains(search.trim(), true) }
    PageFrame(t.pick("النجوم", "Stars"), cycleRow?.let { cycleText(it.toCycle(), ar) }, onRefresh = { reload++ }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(t.pick("الدورة السابقة", "Previous cycle"), { cycleRow?.let { go(LocalDate.parse(it.str("starts_on")).minusDays(1)) } }, Modifier.weight(1f), kind = BtnKind.Outline, height = 40.dp, busy = action.busy)
                Btn(t.pick("الدورة التالية", "Next cycle"), { cycleRow?.let { go(LocalDate.parse(it.str("ends_on")).plusDays(1)) } }, Modifier.weight(1f), kind = BtnKind.Outline, height = 40.dp, busy = action.busy)
            }
        }
        item { Notice(t.pick("اختر أي خانة لإضافة نجوم أو خصمها، بما في ذلك الأيام السابقة من الدورة.", "Select any cell to add or deduct stars, including earlier days of the cycle.")) }
        item { SearchField(search, { search = it }, t.pick("ابحث بالاسم", "Search by name")) }
        action.error?.let { item { ErrorBanner(t.error(it)) } }
        when {
            failed != null -> item { ErrorBanner(t.error(failed), onRetry = { reload++ }, retryLabel = t("Retry")) }
            people == null -> item { Loading() }
            shown.isEmpty() -> item { EmptyState(t.pick("لا يوجد من يمكن منحه نجومًا في هذه الدورة.", "No one to give stars to in this cycle."), icon = AppIcons.Star) }
        }
        items(shown.size, key = { shown[it].str("id") }) { i ->
            val p = shown[i]
            val given = p["days"] as? JsonObject
            val open = p.strings("open_days").toSet()
            val rated = p.num("rated_days").toInt()
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        T(p.str("full_name"), weight = FontWeight.Bold)
                        T(p.strOrNull("job_title") ?: t.label(p.str("role")), size = 12.sp, color = pal.textMuted)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        T(if (rated > 0) "★ " + signedStars(p.str("total")) else "—", weight = FontWeight.Bold, color = pal.statusWarning)
                        if (rated > 0) T(t.pick("على ${number(rated, ar)} يوم", "over $rated days"), size = 11.sp, color = pal.textMuted)
                    }
                }
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    days.forEach { d ->
                        val key = d.toString()
                        val stars = (given?.get(key) as? JsonObject)?.str("stars")
                        val canOpen = key in open
                        val (bg, fg) = when {
                            stars == null -> (if (canOpen) pal.surfaceCard else pal.borderSubtle) to pal.textMuted
                            stars.startsWith("-") -> pal.statusDangerSoft to pal.statusDanger
                            stars == "0" -> pal.statusWarningSoft to pal.statusWarning
                            else -> pal.statusSuccessSoft to pal.statusSuccess
                        }
                        Column(
                            Modifier.width(40.dp).clip(RoundedCornerShape(8.dp)).background(bg)
                                .border(if (d == now) 2.dp else 1.dp, if (d == now) pal.brandAction else pal.borderSubtle, RoundedCornerShape(8.dp))
                                .clickable(enabled = canOpen || stars != null) { cell = p to key },
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            T(number(d.dayOfMonth, ar), size = 10.sp, color = pal.textMuted)
                            T(stars?.let { signedStars(it) } ?: if (canOpen) "+" else "", size = 12.sp, weight = FontWeight.Bold, color = fg)
                        }
                    }
                }
            }
        }
        item { T(t.pick("متوسط الدورة = صافي النجوم ÷ أيام النجوم. يظهر هنا من لهم راتب فقط.", "Cycle average = net stars ÷ days with stars. Only people with a salary appear here."), size = 12.sp, color = pal.textMuted) }
    }
    cell?.let { (person, d) -> StarEditor(person, d, onClose = { cell = null }, onSaved = { cell = null; reload++ }) }
}

@Composable
private fun StarEditor(person: JsonObject, day: String, onClose: () -> Unit, onSaved: () -> Unit) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    var history by remember { mutableStateOf<JsonObject?>(null) }
    var direction by remember { mutableStateOf("add") }
    var amount by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    val key = remember(direction, amount, reason) { newId() }
    val (action, run) = rememberAction()
    LaunchedEffect(person.str("id"), day) {
        history = runCatching { repo.rpc("staff_star_history", buildJsonObject { put("p_profile_id", person.str("id")); put("p_day", day) }) as? JsonObject }.getOrNull()
            ?: JsonObject(mapOf("can_adjust" to kotlinx.serialization.json.JsonPrimitive(false)))
    }
    val digits = amount.map { c -> if (c in '٠'..'٩') '0' + (c - '٠') else c }.joinToString("").filter(Char::isDigit)
    val valid = digits.isNotEmpty() && digits.trimStart('0').isNotEmpty()
    AlertDialog(
        onDismissRequest = onClose,
        containerColor = pal.surfaceCard,
        title = { T(t.pick("نجوم ${person.str("full_name")}", "Stars for ${person.str("full_name")}"), size = 17.sp, weight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                T(day(day, ar), size = 13.sp, color = pal.textMuted)
                val h = history
                if (h == null) Loading()
                else {
                    if (h.bool("can_adjust")) {
                        ChipRow(listOf("add" to t.pick("إضافة نجوم", "Add stars"), "deduct" to t.pick("خصم نجوم", "Deduct stars")), direction, { direction = it })
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            (1..10).forEach { n ->
                                Box(Modifier.size(34.dp).clip(RoundedCornerShape(8.dp)).background(if (digits == "$n") pal.brandAction else pal.surfaceBackground).clickable { amount = "$n" },
                                    contentAlignment = Alignment.Center) { T(number(n, ar), color = if (digits == "$n") Color.White else pal.textPrimary, weight = FontWeight.Bold) }
                            }
                        }
                        Field(amount, { if (it.length <= 9) amount = it }, t.pick("عدد النجوم", "Number of stars"), keyboard = KeyboardType.Number)
                        Field(reason, { if (it.length <= 500) reason = it }, t.pick("السبب (اختياري)", "Reason (optional)"), singleLine = false, minLines = 2)
                    } else Notice(t.pick("لا يمكن تغيير النجوم في هذا اليوم.", "Stars cannot be changed on this day."))
                    val entries = (h["entries"] as? JsonArray)?.map { it.jsonObject }.orEmpty()
                    if (entries.isNotEmpty()) {
                        T(t.pick("سجل النجوم", "Star history"), weight = FontWeight.Bold)
                        entries.forEach { e ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    T(e.str("created_by"), size = 13.sp)
                                    T(dateTime(e.str("created_at"), ar), size = 11.sp, color = pal.textMuted)
                                    e.strOrNull("reason")?.let { T(it, size = 12.sp, color = pal.textBody) }
                                }
                                T(signedStars(e.str("stars")), weight = FontWeight.Bold, color = if (e.str("stars").startsWith("-")) pal.statusDanger else pal.statusSuccess)
                            }
                        }
                    }
                }
                action.error?.let { ErrorBanner(t.error(it)) }
            }
        },
        confirmButton = {
            if (history?.bool("can_adjust") == true) TextButton(enabled = valid && !action.busy, onClick = {
                run({
                    repo.rpc("staff_growth_command", buildJsonObject {
                        put("p_action", "adjust_stars")
                        put("p_payload", buildJsonObject {
                            put("profile_id", person.str("id")); put("rated_on", day); put("stars", digits.trimStart('0'))
                            put("direction", direction); put("reason", reason.trim())
                        })
                        put("p_key", key)
                    })
                }, onSaved)
            }) { T(t.pick("حفظ النجوم", "Save stars"), color = pal.brandAction, weight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onClose) { T(t.pick("إلغاء", "Cancel"), color = pal.textMuted) } },
    )
}

// ---------------------------------------------------------------- advance history (administrator only), same as /advances

@Composable
fun AdvancesHistoryScreen() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val people = rows("profiles").rows.sortedBy { it.str("full_name") }
    val cycles = rows("work_cycles").rows.sortedByDescending { it.str("starts_on") }
    var employee by rememberSaveable { mutableStateOf("") }
    var cycle by rememberSaveable { mutableStateOf("") }
    var state by rememberSaveable { mutableStateOf("") }
    var reload by remember { mutableIntStateOf(0) }
    var list by remember { mutableStateOf<List<JsonObject>?>(null) }
    var failed by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(employee, cycle, reload) {
        list = null; failed = null
        runCatching {
            (repo.rpc("advances_list", buildJsonObject {
                if (employee.isEmpty()) put("p_employee", kotlinx.serialization.json.JsonNull) else put("p_employee", employee)
                if (cycle.isEmpty()) put("p_cycle", kotlinx.serialization.json.JsonNull) else put("p_cycle", cycle)
            }) as? JsonArray)?.map { it.jsonObject }.orEmpty()
        }.onSuccess { list = it }.onFailure { failed = (it as? com.etsawaa.mail.staff.StaffException)?.code ?: "REQUEST_FAILED" }
    }
    val states = linkedMapOf("pending" to "في انتظار الخصم", "partly" to "خُصم جزء ورُحّل الباقي", "done" to "خُصمت بالكامل", "cancelled" to "ملغاة")
    val statesEn = mapOf("pending" to "Waiting to be deducted", "partly" to "Partly deducted, rest carried", "done" to "Fully deducted", "cancelled" to "Cancelled")
    fun stateText(s: String) = if (ar) states[s] ?: s else statesEn[s] ?: s
    val rowsShown = list.orEmpty().filter { state.isEmpty() || it.str("state") == state }
    val active = rowsShown.filter { it.str("status") == "active" }
    val todayStr = today().toString()
    val carried = active.filter { it.num("remaining") > 0 && (it.str("state") == "partly" || it.str("repay_ends_on") < todayStr) }
    val waiting = active.filter { it.str("state") == "pending" && carried.none { c -> c.str("id") == it.str("id") } }
    fun sum(items: List<JsonObject>, key: String) = items.sumOf { it.num(key) }
    PageFrame(t.pick("سجل السلف", "Advance history"), onRefresh = { reload++ }) {
        item { Select(t.pick("الشخص", "Person"), employee, listOf("" to t.pick("الجميع", "Everyone")) + people.map { it.str("id") to it.str("full_name") }) { employee = it } }
        item { Select(t.pick("الدورة", "Cycle"), cycle, listOf("" to t.pick("كل الدورات", "All cycles")) + cycles.map { it.str("id") to cycleText(it.toCycle(), ar) }) { cycle = it } }
        item { ChipRow(listOf("" to t.pick("كل الحالات", "All states")) + states.keys.map { it to stateText(it) }, state, { state = it }) }
        when {
            failed != null -> item { ErrorBanner(t.error(failed), onRetry = { reload++ }, retryLabel = t("Retry")) }
            list == null -> item { Loading() }
            else -> {
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatTile(t.pick("إجمالي السلف", "Total advances"), money(sum(rowsShown, "amount"), ar), Modifier.weight(1f))
                        StatTile(t.pick("خُصمت", "Deducted"), money(sum(active, "deducted"), ar), Modifier.weight(1f))
                    }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatTile(t.pick("في انتظار الخصم", "Waiting"), money(sum(waiting, "remaining"), ar), Modifier.weight(1f))
                        StatTile(t.pick("رُحّلت لدورة لاحقة", "Carried over"), money(sum(carried, "remaining"), ar), Modifier.weight(1f))
                    }
                }
                if (rowsShown.isEmpty()) item { EmptyState(t.pick("لا توجد سلف تطابق الفلاتر", "No advances match the filters"), icon = AppIcons.Wallet) }
            }
        }
        items(rowsShown.size, key = { rowsShown[it].str("id") }) { i ->
            val a = rowsShown[i]
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        T(a.str("person_name"), weight = FontWeight.Bold)
                        T(day(a.str("given_on"), ar) + " · " + t.pick("سجّلها: ", "Recorded by: ") + a.str("recorded_by"), size = 12.sp, color = pal.textMuted)
                    }
                    T(money(a.num("amount"), ar), weight = FontWeight.Bold)
                }
                T(t.pick("دورة الخصم: ", "Repay cycle: ") + day(a.str("repay_starts_on"), ar) + " – " + day(a.str("repay_ends_on"), ar), size = 12.sp, color = pal.textBody)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Pill(stateText(a.str("state")), pal.surfaceBackground, pal.textBody)
                    T(t.pick("خُصم حتى الآن: ", "Deducted so far: ") + money(a.num("deducted"), ar), size = 12.sp, color = pal.textMuted)
                }
                if (a.strOrNull("receipt_path") != null) ReceiptButton(a.str("receipt_path"))
                else if (a["payout_snapshot"] == null || a["payout_snapshot"] is kotlinx.serialization.json.JsonNull) T(t.pick("نقدًا", "Cash"), size = 12.sp, color = pal.textMuted)
            }
        }
    }
}
