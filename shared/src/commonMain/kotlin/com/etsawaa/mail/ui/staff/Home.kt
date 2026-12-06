@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.etsawaa.mail.ui.staff

import io.ktor.http.decodeURLQueryComponent
import io.ktor.http.encodeURLPathPart
import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.obj
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.BottomBarSpace
import com.etsawaa.mail.ui.app.LocalNav
import com.etsawaa.mail.ui.app.LocalViewer
import com.etsawaa.mail.ui.app.Page
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.app.ThemeLangButtons
import com.etsawaa.mail.ui.app.isWide
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.EmptyState
import com.etsawaa.mail.ui.kit.HeroBand
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.Readable
import com.etsawaa.mail.ui.kit.Ring
import com.etsawaa.mail.ui.kit.RoundIcon
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.StatTile
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/** calculate_statement for one employee/cycle/kind, recomputed when inputs change. */
@Composable
fun statement(employeeId: String?, cycleId: String?, kind: String): JsonObject? {
    val repo = LocalStaff.current
    val saved = rows("statements").rows.firstOrNull { it.str("employee_id") == employeeId && it.str("cycle_id") == cycleId && it.str("kind") == kind }
    val version by repo.revision.collectAsState()
    val stamp = version
    return produceState<JsonObject?>(null, employeeId, cycleId, kind, stamp) {
        value = if (saved?.str("status") in listOf("approved", "paid")) saved?.obj("snapshot")?.let { JsonObject(it + ("status" to kotlinx.serialization.json.JsonPrimitive(saved!!.str("status")))) }
        else if (employeeId == null || cycleId == null) null else runCatching {
            repo.client.command("calculate_statement", buildJsonObject { put("employee_id", employeeId); put("cycle_id", cycleId); put("kind", kind) })
        }.getOrNull()
    }.value
}

/** This cycle's rating summary for one employee (null when ratings are off or not rated). */
@Composable
fun ratingSummary(cycleId: String?): List<JsonObject> {
    val repo = LocalStaff.current
    val version by repo.revision.collectAsState()
    val stamp = version
    return produceState(emptyList<JsonObject>(), cycleId, stamp) {
        value = if (cycleId == null) emptyList() else runCatching {
            (repo.rpc("rating_cycle_summary", buildJsonObject { put("p_cycle", cycleId) }) as? JsonArray)?.map { it.jsonObject }.orEmpty()
        }.getOrDefault(emptyList())
    }.value
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(notifUnread: Int) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val viewer = LocalViewer.current
    val me = profile()
    val myId = me?.str("id")
    val admin = viewer.admin
    val cycle = cycleFor(rows("work_cycles").rows)
    val business = rows("business_records").rows
    val merchantRules = if (admin) null else rows("status_filter_visibility")
    val merchantOverrides = if (admin) null else rows("employee_filter_visibility")
    val visibility = BusinessVisibility("merchant", myId, merchantRules?.rows.orEmpty(), merchantOverrides?.rows.orEmpty())
    val merchants = business.filter { it.str("kind") == "merchant" && !it.bool("archived") &&
        (admin || (merchantRules?.loaded == true && merchantOverrides?.loaded == true && !it.bool("hidden") && visibility.statusVisible(it.str("status")))) }
    val appointments = rows("appointments").rows
    val outcomes = rows("appointment_outcomes").rows.map { it.str("appointment_id") }.toSet()
    val now = produceState(Clock.System.now()) {
        while (true) {
            kotlinx.coroutines.delay(15_000)
            value = Clock.System.now()
        }
    }.value
    val date = localDay(now.toString()) ?: today()
    val scheduled = appointments.filter { (admin || it.str("employee_id") == myId) && it.str("status") == "scheduled" }
        .mapNotNull { a -> appointmentInstant(a)?.let { a to it } }.sortedBy { it.second }
    val overdue = scheduled.firstOrNull { (a, start) -> start < now && a.str("id") !in outcomes && a.str("employee_id") == myId }
    val upcoming = scheduled.filter { (_, start) -> start >= now }
    val alert = upcoming.firstOrNull { (a, start) -> a.str("employee_id") == myId && localDay(start.toString()) == date }
    val growth = staffGrowth(myId)
    val wide = isWide()
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }

    PullToRefreshBox(
        refreshing,
        { scope.launch { refreshing = true; try { repo.refreshAll() } finally { refreshing = false } } },
        Modifier.fillMaxSize().background(pal.surfaceBackground),
    ) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = if (wide) 24.dp else BottomBarSpace + 12.dp)) {
            item {
                HeroBand(bottomPadding = 14.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            Modifier.weight(1f).clickable(enabled = viewer.can(Page.MY_PROFILE)) { nav.open(Page.MY_PROFILE) },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Avatar(myId, me?.str("full_name").orEmpty(), 42.dp, path = me?.strOrNull("avatar_path"))
                            Column(Modifier.weight(1f)) {
                                T(day(date.toString(), ar), size = 11.sp, color = pal.heroMuted)
                                T(
                                    t.pick("${greeting(true)}، ${me?.str("full_name")?.substringBefore(' ').orEmpty()}",
                                        "${greeting(false)}, ${me?.str("full_name")?.substringBefore(' ').orEmpty()}"),
                                    size = 16.sp, weight = FontWeight.Bold, color = pal.heroText, maxLines = 2,
                                )
                            }
                        }
                        RoundIcon(AppIcons.Bell, t("Notifications"), { nav.open(Page.NOTIFICATIONS) }, onHero = true, badge = notifUnread)
                        ThemeLangButtons(onHero = true)
                    }
                    if (growth != null) GrowthBadges(growth, onHero = true)
                }
            }
            item {
                Readable {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (!admin) DailyListCard(merchants, myId, date.toString()) { nav.open(Page.MERCHANTS, "today") }
                        if (overdue != null) {
                            val a = overdue.first
                            HomeAppointmentAlert(a, merchants, t("Appointment outcome required"), critical = true) {
                                nav.open(Page.CALENDAR, "outcome:${a.str("id")}")
                            }
                        }
                        if (alert != null) {
                            val (a, start) = alert
                            val minutes = (start - now).inWholeMinutes
                            val countdown = if (minutes < 1) t.pick("الآن", "Now") else t.pick("بعد ${minutes} دقيقة", "In ${minutes} min")
                            HomeAppointmentAlert(a, merchants, countdown, critical = minutes <= 30) {
                                nav.open(Page.CALENDAR, a.str("id"))
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            QuickTile(t("Add merchant"), AppIcons.Plus, Modifier.weight(1f), primary = true) { nav.open(Page.MERCHANT, "new:merchant") }
                            QuickTile(t("Book appointment"), AppIcons.Calendar, Modifier.weight(1f)) { nav.open(Page.CALENDAR, "new") }
                            QuickTile(t("Performance"), AppIcons.Target, Modifier.weight(1f)) { nav.open(Page.PERFORMANCE) }
                            if (viewer.can(Page.MY_EARNINGS)) QuickTile(t("My earnings"), AppIcons.Wallet, Modifier.weight(1f)) { nav.open(Page.MY_EARNINGS) }
                            else QuickTile(t("Reports"), AppIcons.Chart, Modifier.weight(1f)) { nav.open(Page.REPORTS) }
                        }
                        if (admin) {
                            AdminDashboard(merchants, cycle, date.toString(), myId)
                        } else {
                            MyWorkToday(merchants, myId, date.toString())
                            EmployeePerformanceCard(myId, cycle)
                            HomeThreads(merchants.filter { (it.strOrNull("visible_to") ?: it.str("owner_id")) == myId }, myId)
                        }
                        AppCard {
                            SectionTitle(t("Upcoming appointments"), action = t("View all"), onAction = { nav.tab(Page.CALENDAR) })
                            if (upcoming.isEmpty()) T(t.pick("لا توجد مواعيد قادمة.", "No upcoming appointments."), size = 13.sp, color = pal.textMuted)
                            upcoming.take(4).forEach { (a, _) ->
                                val b = business.firstOrNull { it.str("id") == a.str("business_id") }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.fillMaxWidth().clickable { nav.open(Page.CALENDAR, a.str("id")) }) {
                                    Pill(time(a.str("starts_at"), ar), pal.brandSoft, pal.brandActionText)
                                    Column(Modifier.weight(1f)) {
                                        T(b?.str("name") ?: t.label(a.str("kind")), size = 13.sp, weight = FontWeight.SemiBold, maxLines = 1)
                                        T("${day(localDay(a.str("starts_at"))?.toString(), ar, withYear = false)} · ${t.label(a.str("kind"))}", size = 11.sp, color = pal.textMuted)
                                    }
                                }
                            }
                        }
                        if (viewer.can(Page.MY_EARNINGS)) HomeSalary(myId, cycle)
                        HomeEvents(myId)
                    }
                }
            }
        }
    }
}

private fun appointmentInstant(row: JsonObject): Instant? =
    runCatching { Instant.parse(row.str("starts_at")) }.getOrNull()

@Composable
private fun HomeAppointmentAlert(appointment: JsonObject, merchants: List<JsonObject>, title: String, critical: Boolean, open: () -> Unit) {
    val t = tr()
    val merchant = merchants.firstOrNull { it.str("id") == appointment.str("business_id") }
    val tint = if (critical) pal.statusDanger else pal.statusWarning
    AppCard(onClick = open, color = if (critical) pal.statusDangerSoft else pal.statusWarningSoft) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(AppIcons.Clock, null, Modifier.size(20.dp), tint = tint)
            Column(Modifier.weight(1f)) {
                T(title, size = 13.sp, weight = FontWeight.Bold, color = tint)
                T(listOfNotNull(merchant?.str("name"), t.label(appointment.str("kind")), time(appointment.str("starts_at"), t.arabic)).joinToString(" · "), size = 12.sp)
            }
            Icon(AppIcons.Chevron, null, Modifier.size(16.dp), tint = tint)
        }
    }
}

@Composable
internal fun DayProgress(day: String): List<JsonObject>? {
    val repo = LocalStaff.current
    val revision by repo.revision.collectAsState()
    return produceState<List<JsonObject>?>(null, repo, day, revision) {
        value = runCatching {
            (repo.rpc("daily_progress", buildJsonObject { put("p_day", day) }) as? JsonArray)?.map { it.jsonObject }
        }.getOrNull()
    }.value
}

@Composable
internal fun DailyListCard(merchants: List<JsonObject>, employee: String?, day: String, openList: (() -> Unit)? = null) {
    val t = tr()
    val nav = LocalNav.current
    val eligible = merchants.mapTo(hashSetOf()) { it.str("id") }
    val planned = rows("daily_list_items").rows
        .filter { it.str("day") == day && it.str("employee_id") == employee && it.str("business_id") in eligible }
        .sortedWith(compareBy({ it.num("position") }, { it.str("created_at") }))
    val progress = DayProgress(day)?.filter { it.str("employee_id") == employee }?.associateBy { it.str("item_id") }
    val done = planned.count { progress?.get(it.str("id"))?.bool("done") == true }
    val next = if (progress != null) planned.firstOrNull { progress[it.str("id")]?.bool("done") != true } else null
    AppCard {
        SectionTitle(t.pick("قائمة اليوم", "Today's list"), action = openList?.let { t("View all") }, onAction = openList)
        if (planned.isEmpty()) T(t.pick("لا يوجد تجار في قائمة اليوم.", "No merchants on today's list."), size = 12.sp, color = pal.textMuted)
        else {
            T(if (progress == null) t.pick("تعذّر عرض التقدم", "Progress unavailable") else t.pick("$done من ${planned.size} اكتمل", "$done of ${planned.size} completed"),
                size = 12.sp, color = pal.textMuted)
            if (progress != null) androidx.compose.material3.LinearProgressIndicator(
                progress = { done.toFloat() / planned.size }, modifier = Modifier.fillMaxWidth(), color = pal.statusSuccess, trackColor = pal.surfaceElevated,
            )
            next?.let {
                com.etsawaa.mail.ui.kit.Btn(t.pick("ابدأ بالتاجر التالي", "Start with the next merchant"),
                    { nav.open(Page.MERCHANT, it.str("business_id")) }, height = 44.dp, icon = AppIcons.Chevron)
            }
        }
    }
}

@Composable
private fun MyWorkToday(merchants: List<JsonObject>, employee: String?, day: String) {
    val t = tr()
    val byId = merchants.associateBy { it.str("id") }
    val added = merchants.count { it.str("original_owner_id") == employee && localDay(it.str("created_at"))?.toString() == day }
    val handled = listOf(rows("business_comments"), rows("business_photo_posts"), rows("business_voice_notes"))
        .flatMap { it.rows }
        .filter { it.str("author_id") == employee && localDay(it.str("created_at"))?.toString() == day }
        .mapNotNull { byId[it.str("business_id")] }.distinctBy { it.str("id") }
    val newCount = handled.count { localDay(it.str("created_at"))?.toString() == day }
    AppCard {
        SectionTitle(t.pick("عملي اليوم", "My work today"))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HomeMetric(t.pick("أضفت", "Added"), added, Modifier.weight(1f))
            HomeMetric(t.pick("جديد", "New"), newCount, Modifier.weight(1f))
            HomeMetric(t.pick("متابعة", "Followed up"), handled.size - newCount, Modifier.weight(1f))
        }
    }
}

@Composable
internal fun HomeMetric(label: String, value: Int, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        T(value.toString(), size = 19.sp, weight = FontWeight.Bold)
        T(label, size = 11.sp, color = pal.textMuted)
    }
}

@Composable
private fun EmployeePerformanceCard(id: String?, cycle: Cycle) {
    val t = tr()
    val nav = LocalNav.current
    val result = statement(id, cycle.id, "incentive")
    val rating = ratingSummary(cycle.id).firstOrNull { it.str("employee_id") == id }
    AppCard(onClick = { nav.open(Page.PERFORMANCE) }) {
        SectionTitle(t.pick("الأداء والهدف", "Performance & target"))
        if (result != null) {
            val target = result.num("target")
            val approved = result.num("approved_merchants")
            Info(t("Target"), "${approved.toInt()} / ${target.toInt()}")
            if (target > 0) androidx.compose.material3.LinearProgressIndicator(
                progress = { (approved / target).toFloat().coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth(), color = pal.brandAction, trackColor = pal.surfaceElevated,
            )
        }
        rating?.strOrNull("pct_to_date")?.let { Info(t("Cycle rating"), "$it%") }
    }
}

@Composable
private fun HomeSalary(id: String?, cycle: Cycle) {
    val t = tr()
    val nav = LocalNav.current
    val pay = statement(id, cycle.id, "payroll") ?: return
    val items = (pay["items"] as? JsonArray)?.map { it.jsonObject }.orEmpty()
    val advances = items.filter { it.str("kind") in setOf("advance", "advance_deduction") }.sumOf { kotlin.math.abs(it.num("amount")) }
    AppCard(onClick = { nav.open(Page.MY_EARNINGS) }) {
        SectionTitle(t.pick("راتبي في هذه الدورة", "My salary this cycle"))
        T(money(pay.num("amount"), t.arabic), size = 20.sp, weight = FontWeight.Bold)
        T(t("Due so far"), size = 11.sp, color = pal.textMuted)
        Info(t.pick("المستحقات", "Earnings"), money(pay.num("amount") + pay.num("penalties"), t.arabic))
        Info(t.pick("الخصومات", "Deductions"), money(pay.num("penalties"), t.arabic))
        Info(t.pick("خصم السلفة", "Advance deduction"), money(advances, t.arabic))
        cycle.salaryDue?.let { Info(t.pick("موعد الصرف", "Pay date"), day(it, t.arabic)) }
    }
}

@Composable
internal fun HomeThreads(merchants: List<JsonObject>, id: String?, admin: Boolean = false) {
    val t = tr()
    val nav = LocalNav.current
    val businesses = merchants.associateBy { it.str("id") }
    val threads = rows("business_threads").rows.filter { it.str("business_id") in businesses }.associateBy { it.str("id") }
    val messages = rows("business_thread_messages").rows
        .filter { it.str("recipient_id") == id && it.str("thread_id") in threads }
        .sortedByDescending { it.str("created_at") }.distinctBy { it.str("thread_id") }.take(3)
    AppCard {
        SectionTitle(if (admin) t.pick("ردود الموظفين", "Employee replies") else t.pick("رسائل الإدارة على تجاري", "Admin messages on my merchants"))
        if (messages.isEmpty()) T(t.pick("لا توجد رسائل جديدة.", "No recent messages."), size = 12.sp, color = pal.textMuted)
        messages.forEach { message ->
            val thread = threads.getValue(message.str("thread_id"))
            val merchantId = thread.str("business_id")
            ListRow(businesses.getValue(merchantId).str("name"), subtitle = message.str("body"),
                onClick = { nav.open(Page.MERCHANT, merchantId + ":thread:" + thread.str("id")) },
                leading = { Icon(AppIcons.Message, null, Modifier.size(17.dp), tint = pal.statusInfo) },
                trailing = { if (message.strOrNull("read_at") == null) Box(Modifier.size(7.dp).clip(RoundedCornerShape(99.dp)).background(pal.brandAction)) })
        }
    }
}

@Composable
private fun HomeEvents(id: String?) {
    val t = tr()
    val nav = LocalNav.current
    val latest = rows("notifications").rows.filter { it.str("recipient_id") == id }
        .sortedByDescending { it.str("created_at") }.take(3)
    AppCard {
        SectionTitle(t.pick("آخر المستجدات", "Latest events"), action = t("View all"), onAction = { nav.open(Page.NOTIFICATIONS) })
        latest.forEach { notice ->
            ListRow(t(notice.str("title")), subtitle = dateTime(notice.str("created_at"), t.arabic),
                onClick = { if (notificationRoute(notice.strOrNull("href")) == null) nav.open(Page.NOTIFICATIONS) else openHref(nav, notice.strOrNull("href")) })
        }
    }
}

@Composable
private fun QuickTile(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier, primary: Boolean = false, onClick: () -> Unit) {
    AppCard(modifier.heightIn(min = 70.dp), onClick = onClick, padding = PaddingValues(6.dp), color = if (primary) pal.brandAction else pal.surfaceCard) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Icon(icon, null, Modifier.size(18.dp), tint = if (primary) Color.White else pal.textPrimary)
            T(label, size = 11.sp, weight = FontWeight.Bold, color = if (primary) Color.White else pal.textPrimary,
                maxLines = 2, align = androidx.compose.ui.text.style.TextAlign.Center)
        }
    }
}

/** One bar split by merchant status, with a legend (colour is never the only cue). */
@Composable
fun PipelineBar(merchants: List<JsonObject>) {
    val t = tr()
    val stages = listOf("lead" to pal.borderStrong, "awaiting_response" to pal.accent, "initial_approval" to pal.statusInfo, "onboarded" to pal.statusSuccess, "rejected" to pal.brandAction)
    val counts = stages.map { (s, _) -> merchants.count { it.str("status") == s } }
    val total = counts.sum()
    Row(Modifier.fillMaxWidth().height(12.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        if (total == 0) Box(Modifier.fillMaxWidth().height(12.dp).clip(RoundedCornerShape(99.dp)).background(pal.borderSubtle))
        stages.forEachIndexed { i, (_, c) -> if (counts[i] > 0) Box(Modifier.weight(counts[i].toFloat()).height(12.dp).clip(RoundedCornerShape(99.dp)).background(c)) }
    }
    androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        stages.forEachIndexed { i, (s, c) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Box(Modifier.size(8.dp).clip(RoundedCornerShape(99.dp)).background(c))
                T("${t.label(s)} ${counts[i]}", size = 11.sp, color = pal.textBody)
            }
        }
    }
}

/** Admin extras on the home page: ratings waiting, requests waiting, pay reminders. */
@Composable
private fun AdminHomeCards() {
    val t = tr()
    val nav = LocalNav.current
    val requests = rows("approval_requests").rows.count { it.str("status") == "pending" }
    val reviews = rows("business_records").rows.count { it.str("status") == "initial_approval" && !it.bool("archived") }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        StatTile(t("Employee requests"), requests.toString(), Modifier.weight(1f), valueColor = if (requests > 0) pal.statusWarning else pal.textPrimary) { nav.open(Page.APPROVALS) }
        StatTile(t.pick("تجار بانتظار المراجعة", "Merchants to review"), reviews.toString(), Modifier.weight(1f)) { nav.tab(Page.MERCHANTS) }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        StatTile(t("Daily rating"), t.pick("قيّم اليوم", "Rate today"), Modifier.weight(1f)) { nav.open(Page.RATINGS) }
        StatTile(t("Pay salaries"), t.pick("صرف", "Pay run"), Modifier.weight(1f)) { nav.open(Page.PAY_RUN) }
    }
}

@Composable
fun NotificationsScreen() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val me = profile()?.str("id")
    val list = rows("notifications")
    val mine = list.rows.filter { it.str("recipient_id") == me }.sortedByDescending { it.str("created_at") }
    val (_, run) = rememberAction()
    PageFrame(
        t("Notifications"),
        t.pick("${mine.count { it.strOrNull("read_at") == null }} غير مقروءة", "${mine.count { it.strOrNull("read_at") == null }} unread"),
        onRefresh = { repo.load("notifications") },
        actions = {
            if (mine.any { it.strOrNull("read_at") == null }) T(t("Mark all as read"), Modifier.clip(RoundedCornerShape(99.dp)).background(pal.surfaceCard).clickable {
                run({ repo.command("read_notifications", JsonObject(emptyMap())) }, null)
            }.padding(horizontal = 12.dp, vertical = 8.dp), size = 12.sp, weight = FontWeight.Bold)
        },
    ) {
        if (list.loading && mine.isEmpty()) item { Loading() }
        else if (mine.isEmpty()) item { EmptyState(t.pick("لا توجد إشعارات", "No notifications"), icon = AppIcons.Bell) }
        items(mine.size) { i ->
            val n = mine[i]
            val unread = n.strOrNull("read_at") == null
            AppCard(color = if (unread) pal.surfaceCard else pal.surfaceElevated, padding = PaddingValues(0.dp), onClick = {
                if (unread) run({ repo.command("read_notifications", buildJsonObject { put("id", n.str("id")) }) }, null)
                openHref(nav, n.strOrNull("href"))
            }) {
                ListRow(
                    title = t(n.str("title")),
                    subtitle = listOfNotNull(n.strOrNull("body")?.let { t(it) }, dateTime(n.str("created_at"), ar)).joinToString("\n"),
                    leading = {
                        Box(Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(if (unread) pal.brandSoft else pal.surfaceCard), contentAlignment = Alignment.Center) {
                            Icon(AppIcons.Bell, null, Modifier.size(18.dp), tint = if (unread) pal.brandActionText else pal.textMuted)
                        }
                    },
                    trailing = { if (unread) Box(Modifier.size(9.dp).clip(RoundedCornerShape(99.dp)).background(pal.brandAction)) },
                )
            }
        }
    }
}

/** Opens the app page that matches a website link stored in a notification (e.g. "/merchants?id=..."). */
fun openHref(nav: com.etsawaa.mail.ui.app.Nav, href: String?) {
    val route = notificationRoute(href) ?: return
    nav.open(route.page, route.arg)
}

fun notificationRoute(href: String?): com.etsawaa.mail.ui.app.Route? {
    if(href.isNullOrBlank())return null
    val pathAndQuery = href.substringBefore('#').substringBefore("?") to href.substringAfter("?", "").substringBefore('#')
    val path=pathAndQuery.first.trim('/')
    val query=pathAndQuery.second.split('&').mapNotNull{part->val pair=part.split('=',limit=2);if(pair.size==2) pair[0] to runCatching{pair[1].decodeURLQueryComponent(plusIsSpace = true)}.getOrDefault(pair[1]) else null}.toMap()
    if(path=="profile" && href.substringAfter('#', "")=="ratings")return com.etsawaa.mail.ui.app.Route(Page.MY_RATING)
    if(path=="transfers")return com.etsawaa.mail.ui.app.Route(Page.MERCHANTS)
    val page=Page.entries.firstOrNull{it.key==path.substringBefore('/')} ?: if(path.isBlank())Page.HOME else return null
    val id=query["id"] ?: query["business"] ?: query["record"]
    return when {
        page in listOf(Page.MERCHANTS,Page.SHIPPING,Page.PACKAGING) && id!=null->com.etsawaa.mail.ui.app.Route(Page.MERCHANT,id + query["thread"]?.let { ":thread:$it" }.orEmpty())
        page==Page.EMPLOYEES && id!=null->com.etsawaa.mail.ui.app.Route(Page.EMPLOYEE,id)
        page==Page.CALENDAR && id!=null->com.etsawaa.mail.ui.app.Route(page,id)
        page in setOf(Page.MY_PROFILE, Page.TEAM_SPACE, Page.ANNOUNCEMENT, Page.TEAM_PHOTO)->
            com.etsawaa.mail.ui.app.Route(page,path.substringAfter('/', "").ifBlank { null })
        else->com.etsawaa.mail.ui.app.Route(page)
    }
}
