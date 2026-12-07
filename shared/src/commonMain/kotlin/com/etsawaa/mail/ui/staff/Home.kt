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
import com.etsawaa.mail.ui.kit.*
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
    val todays = appointments.filter { (admin || it.str("employee_id") == myId) && it.str("status") != "cancelled" }
        .mapNotNull { a -> appointmentInstant(a)?.let { a to it } }
        .filter { localDay(it.second.toString()) == date }.sortedBy { it.second }
    val growth = staffGrowth(myId)
    val wide = isWide()
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val actions = com.etsawaa.mail.ui.app.LocalAppActions.current
    androidx.compose.runtime.SideEffect { actions.statusBarHero(true) }

    PullToRefreshBox(
        refreshing,
        { scope.launch { refreshing = true; try { repo.refreshAll() } finally { refreshing = false } } },
        Modifier.fillMaxSize().background(pal.hero),
    ) {
        LazyColumn(Modifier.fillMaxSize().background(pal.surfaceBackground), contentPadding = PaddingValues(bottom = if (wide) 24.dp else BottomBarSpace + 12.dp)) {
            item {
                HeroBand(bottomPadding = 52.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).clickable(enabled = viewer.can(Page.MY_PROFILE)) { nav.open(Page.MY_PROFILE) },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Avatar(myId, me?.str("full_name").orEmpty(), 46.dp, path = me?.strOrNull("avatar_path"))
                            Column(Modifier.weight(1f)) {
                                T(day(date.toString(), ar), size = 13.5.sp, color = pal.heroMuted, maxLines = 1)
                                T(
                                    t.pick("${greeting(true)}، ${me?.str("full_name")?.substringBefore(' ').orEmpty()}",
                                        "${greeting(false)}, ${me?.str("full_name")?.substringBefore(' ').orEmpty()}"),
                                    size = 24.sp, weight = FontWeight.ExtraBold, color = pal.heroText, maxLines = 1,
                                )
                            }
                        }
                        RoundIcon(AppIcons.Bell, t("Notifications"), { nav.open(Page.NOTIFICATIONS) }, onHero = true, badge = notifUnread)
                    }
                    if (admin) AdminHeroNumbers(merchants, date.toString(), todays.size)
                    else StaffHeroNumbers(merchants, myId, date.toString(), cycle, todays.size)
                    if (growth != null) GrowthBadges(growth, onHero = true)
                }
            }
            item {
                Readable(Modifier.offset(y = (-30).dp), max = 720.dp) {
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp)).background(pal.surfaceBackground)
                            .padding(start = 18.dp, end = 18.dp, top = 22.dp),
                        verticalArrangement = Arrangement.spacedBy(18.dp),
                    ) {
                        HomeQuickActions(admin, cycle)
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
                        if (!admin) {
                            DailyListCard(merchants, myId, date.toString()) { nav.open(Page.MERCHANTS, "today") }
                            if (viewer.can(Page.MY_EARNINGS)) HomeSalary(myId, cycle)
                        } else AdminDashboardTop(merchants, cycle)
                        DaySchedule(todays.map { it.first }, business, admin)
                        if (admin) AdminDashboard(merchants, cycle, date.toString(), myId)
                        else {
                            MyWorkToday(merchants, myId, date.toString())
                            EmployeePerformanceCard(myId, cycle)
                            HomeThreads(merchants.filter { (it.strOrNull("visible_to") ?: it.str("owner_id")) == myId }, myId)
                        }
                        if (upcoming.any { localDay(it.second.toString()) != date }) AppCard {
                            SectionTitle(t("Upcoming appointments"), action = t("View all"), onAction = { nav.tab(Page.CALENDAR) })
                            upcoming.filter { localDay(it.second.toString()) != date }.take(3).forEach { (a, _) ->
                                val b = business.firstOrNull { it.str("id") == a.str("business_id") }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable { nav.open(Page.CALENDAR, a.str("id")) }.padding(vertical = 2.dp)) {
                                    Column(Modifier.size(54.dp).clip(RoundedCornerShape(16.dp)).background(pal.brandSoft), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                        T(localDay(a.str("starts_at"))?.dayOfMonth?.toString().orEmpty(), size = 18.sp, weight = FontWeight.ExtraBold, color = pal.brandActionText, maxLines = 1)
                                        T(time(a.str("starts_at"), ar), size = 10.5.sp, color = pal.brandActionText, maxLines = 1)
                                    }
                                    Column(Modifier.weight(1f)) {
                                        T(b?.str("name") ?: t.label(a.str("kind")), size = 15.sp, weight = FontWeight.Bold, maxLines = 1)
                                        T("${day(localDay(a.str("starts_at"))?.toString(), ar, withYear = false)} · ${t.label(a.str("kind"))}", size = 12.5.sp, color = pal.textMuted, maxLines = 1)
                                    }
                                    b?.let { StatusPill(it.str("status"), t.label(it.str("status"))) }
                                }
                            }
                        }
                        HomeEvents(myId)
                    }
                }
            }
        }
    }
}

/** Staff hero: today's list ring, target bar, today's appointments. */
@Composable
private fun StaffHeroNumbers(merchants: List<JsonObject>, employee: String?, day: String, cycle: Cycle, appointmentsToday: Int) {
    val t = tr()
    val eligible = merchants.mapTo(hashSetOf()) { it.str("id") }
    val planned = rows("daily_list_items").rows.filter { it.str("day") == day && it.str("employee_id") == employee && it.str("business_id") in eligible }
    val progress = DayProgress(day)?.filter { it.str("employee_id") == employee }?.associateBy { it.str("item_id") }
    val done = planned.count { progress?.get(it.str("id"))?.bool("done") == true }
    val result = statement(employee, cycle.id, "incentive")
    val target = result?.num("target") ?: 0.0
    val approved = result?.num("approved_merchants") ?: 0.0
    val rating = ratingSummary(cycle.id).firstOrNull { it.str("employee_id") == employee }?.strOrNull("pct_to_date")
    HeroNumbers(
        fraction = if (planned.isEmpty()) 0f else done.toFloat() / planned.size,
        center = "$done/${planned.size}",
        centerLabel = t.pick("تجار اليوم", "Today's merchants"),
    ) {
        if (target > 0) HeroStat(t.pick("الهدف", "Target"), "${approved.toInt()} / ${target.toInt()}", (approved / target).toFloat())
        HeroStat(t.pick("مواعيد اليوم", "Appointments today"), appointmentsToday.toString())
        rating?.let { HeroStat(t("Cycle rating"), "$it%") }
    }
}

/** Admin hero: staff who started work today, plus the waiting work. */
@Composable
private fun AdminHeroNumbers(merchants: List<JsonObject>, date: String, appointmentsToday: Int) {
    val t = tr()
    val staff = rows("profiles").rows.filter { it.str("role") == Roles.EMPLOYEE && it.bool("active") }
    val activity = adminWorkActivity(date)
    val started = activity?.rows.orEmpty().map { it.str("author_id") }.toSet().count { id -> staff.any { it.str("id") == id } }
    val requests = rows("approval_requests").rows.count { it.str("status") == "pending" }
    val reviews = merchants.count { it.str("status") == "initial_approval" }
    HeroNumbers(
        fraction = if (staff.isEmpty()) 0f else started.toFloat() / staff.size,
        center = "$started/${staff.size}",
        centerLabel = t.pick("بدأوا العمل", "Started work"),
    ) {
        HeroStat(t.pick("طلبات الموظفين", "Employee requests"), requests.toString())
        HeroStat(t.pick("تجار بانتظار المراجعة", "Merchants to review"), reviews.toString())
        HeroStat(t.pick("مواعيد اليوم", "Appointments today"), appointmentsToday.toString())
    }
}

@Composable
private fun HeroNumbers(fraction: Float, center: String, centerLabel: String, stats: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(20.dp)) {
        Ring(fraction, size = 108.dp, stroke = 10.dp) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                T(center, size = 26.sp, weight = FontWeight.ExtraBold, color = pal.heroText, maxLines = 1)
                T(centerLabel, size = 11.5.sp, color = pal.heroMuted, maxLines = 1)
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp), content = stats)
    }
}

@Composable
private fun HomeQuickActions(admin: Boolean, cycle: Cycle) {
    val t = tr()
    val nav = LocalNav.current
    val viewer = LocalViewer.current
    QuickActions {
        QuickAction(t("Add merchant"), AppIcons.Plus, Modifier.weight(1f)) { nav.open(Page.MERCHANT, "new:merchant") }
        QuickAction(t("Book appointment"), AppIcons.Calendar, Modifier.weight(1f)) { nav.open(Page.CALENDAR, "new") }
        if (admin) {
            if (viewer.can(Page.RATINGS)) QuickAction(t.pick("تقييم اليوم", "Rate today"), AppIcons.Star, Modifier.weight(1f)) { nav.open(Page.RATINGS) }
            if (viewer.can(Page.APPROVALS)) QuickAction(t.pick("الطلبات", "Requests"), AppIcons.Check, Modifier.weight(1f),
                badge = rows("approval_requests").rows.count { it.str("status") == "pending" }) { nav.open(Page.APPROVALS) }
            else QuickAction(t("Reports"), AppIcons.Chart, Modifier.weight(1f)) { nav.open(Page.REPORTS) }
        } else {
            QuickAction(t.pick("قائمة اليوم", "Today's list"), AppIcons.Target, Modifier.weight(1f)) { nav.open(Page.MERCHANTS, "today") }
            if (viewer.can(Page.MY_EARNINGS)) QuickAction(t("My earnings"), AppIcons.Wallet, Modifier.weight(1f)) { nav.open(Page.MY_EARNINGS) }
            else QuickAction(t("Performance"), AppIcons.Chart, Modifier.weight(1f)) { nav.open(Page.PERFORMANCE) }
        }
    }
}

/** Today's appointments as a timeline (design 4). */
@Composable
private fun DaySchedule(today: List<JsonObject>, business: List<JsonObject>, admin: Boolean) {
    val t = tr()
    val nav = LocalNav.current
    val people = if (admin) rows("profiles").rows.associateBy { it.str("id") } else emptyMap()
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        SectionTitle(t.pick("جدول اليوم", "Today's schedule"), action = t.pick("المواعيد", "Appointments"), onAction = { nav.tab(Page.CALENDAR) })
        if (today.isEmpty()) AppCard { T(t.pick("لا توجد مواعيد اليوم.", "No appointments today."), size = 13.5.sp, color = pal.textMuted) }
        today.take(6).forEachIndexed { i, a ->
            val b = business.firstOrNull { it.str("id") == a.str("business_id") }
            val status = b?.str("status").orEmpty()
            val tone = statusTone(status)
            val who = if (admin) people[a.str("employee_id")]?.str("full_name")?.substringBefore(' ') else null
            TimelineRow(
                time = time(a.str("starts_at"), t.arabic),
                title = b?.str("name") ?: t.label(a.str("kind")),
                subtitle = listOfNotNull(t.label(a.str("kind")), who).joinToString(" · "),
                dot = tone?.first ?: pal.brandAction,
                last = i == minOf(today.size, 6) - 1,
                onClick = { nav.open(Page.CALENDAR, a.str("id")) },
                trailing = if (b != null && tone != null) { { StatusPill(status, t.label(status)) } } else null,
            )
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
    AppCard(onClick = open, color = if (critical) pal.statusDangerSoft else pal.statusWarningSoft, padding = PaddingValues(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(pal.surfaceCard), contentAlignment = Alignment.Center) {
                Icon(AppIcons.Clock, null, Modifier.size(22.dp), tint = tint)
            }
            Column(Modifier.weight(1f)) {
                T(title, size = 15.sp, weight = FontWeight.ExtraBold, color = tint)
                T(listOfNotNull(merchant?.str("name"), t.label(appointment.str("kind")), time(appointment.str("starts_at"), t.arabic)).joinToString(" · "), size = 13.sp, color = pal.textBody, maxLines = 2)
            }
            Icon(AppIcons.Chevron, null, Modifier.size(18.dp), tint = tint)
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
    val byId = merchants.associateBy { it.str("id") }
    val planned = rows("daily_list_items").rows
        .filter { it.str("day") == day && it.str("employee_id") == employee && it.str("business_id") in byId }
        .sortedWith(compareBy({ it.num("position") }, { it.str("created_at") }))
    val progress = DayProgress(day)?.filter { it.str("employee_id") == employee }?.associateBy { it.str("item_id") }
    val done = planned.count { progress?.get(it.str("id"))?.bool("done") == true }
    val next = if (progress != null) planned.firstOrNull { progress[it.str("id")]?.bool("done") != true } else null
    AppCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            T(t.pick("قائمة اليوم", "Today's list"), Modifier.weight(1f), size = 17.sp, weight = FontWeight.ExtraBold)
            if (planned.isNotEmpty()) T(if (progress == null) t.pick("تعذّر عرض التقدم", "Progress unavailable") else t.pick("$done من ${planned.size} اكتمل", "$done of ${planned.size} completed"),
                size = 13.sp, color = pal.textMuted)
        }
        if (planned.isEmpty()) T(t.pick("لا يوجد تجار في قائمة اليوم.", "No merchants on today's list."), size = 13.5.sp, color = pal.textMuted)
        else {
            if (progress != null) Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(pal.surfaceElevated)) {
                Box(Modifier.fillMaxWidth(done.toFloat() / planned.size).height(8.dp).clip(RoundedCornerShape(4.dp)).background(pal.brandAction))
            }
            next?.let { item ->
                val m = byId[item.str("business_id")]
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(pal.surfaceElevated).clickable { nav.open(Page.MERCHANT, item.str("business_id")) }.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    InitialsAvatar(m?.str("name").orEmpty(), 46.dp, square = true)
                    Column(Modifier.weight(1f)) {
                        T(t.pick("التاجر التالي", "Next merchant"), size = 12.5.sp, color = pal.textMuted)
                        T(m?.str("name").orEmpty(), size = 15.5.sp, weight = FontWeight.Bold, maxLines = 1)
                    }
                    m?.let { StatusPill(it.str("status"), t.label(it.str("status"))) }
                }
                Btn(t.pick("ابدأ بالتاجر التالي", "Start with the next merchant"), { nav.open(Page.MERCHANT, item.str("business_id")) }, Modifier.fillMaxWidth())
            }
            if (openList != null) T(t.pick("عرض القائمة كاملة", "Open the full list"), Modifier.align(Alignment.CenterHorizontally).clip(RoundedCornerShape(10.dp)).clickable(onClick = openList).padding(horizontal = 10.dp, vertical = 8.dp),
                size = 13.5.sp, weight = FontWeight.Medium, color = pal.brandActionText)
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
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle(t.pick("عملي اليوم", "My work today"))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatTile(t.pick("أضفت", "Added"), added.toString(), Modifier.weight(1f))
            StatTile(t.pick("جديد", "New"), newCount.toString(), Modifier.weight(1f))
            StatTile(t.pick("متابعة", "Followed up"), (handled.size - newCount).toString(), Modifier.weight(1f))
        }
    }
}

@Composable
internal fun HomeMetric(label: String, value: Int, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        T(value.toString(), size = 22.sp, weight = FontWeight.ExtraBold)
        T(label, size = 12.5.sp, color = pal.textMuted)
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
            Row(verticalAlignment = Alignment.Bottom) {
                T("${approved.toInt()}", size = 30.sp, weight = FontWeight.ExtraBold)
                T(" / ${target.toInt()} ${t.pick("تاجر", "merchants")}", Modifier.padding(bottom = 5.dp), size = 14.sp, color = pal.textMuted)
            }
            if (target > 0) Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(pal.surfaceElevated)) {
                Box(Modifier.fillMaxWidth((approved / target).toFloat().coerceIn(0f, 1f)).height(8.dp).clip(RoundedCornerShape(4.dp)).background(StatusColors.green))
            }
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
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Column(Modifier.weight(1f)) {
                T(t.pick("مستحقاتي هذه الدورة", "My earnings this cycle"), size = 13.sp, color = pal.textMuted)
                T(money(pay.num("amount"), t.arabic), size = 26.sp, weight = FontWeight.ExtraBold, maxLines = 1)
            }
            cycle.salaryDue?.let {
                Column(Modifier.clip(RoundedCornerShape(14.dp)).background(pal.brandSoft).padding(horizontal = 12.dp, vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    T(t.pick("الصرف", "Pay date"), size = 11.5.sp, color = pal.textMuted)
                    T(day(it, t.arabic, withYear = false), size = 15.sp, weight = FontWeight.Bold, color = pal.brandActionText, maxLines = 1)
                }
            }
        }
        if (pay.num("penalties") > 0 || advances > 0) {
            Divider()
            Info(t.pick("المستحقات", "Earnings"), money(pay.num("amount") + pay.num("penalties"), t.arabic))
            if (pay.num("penalties") > 0) Info(t.pick("الخصومات", "Deductions"), money(pay.num("penalties"), t.arabic))
            if (advances > 0) Info(t.pick("خصم السلفة", "Advance deduction"), money(advances, t.arabic))
        }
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
                leading = { Box(Modifier.size(40.dp).clip(RoundedCornerShape(13.dp)).background(pal.statusInfoSoft), contentAlignment = Alignment.Center) { Icon(AppIcons.Message, null, Modifier.size(19.dp), tint = pal.statusInfo) } },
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
        if (latest.isEmpty()) T(t.pick("لا توجد مستجدات.", "Nothing new."), size = 13.sp, color = pal.textMuted)
        latest.forEach { notice ->
            ListRow(t(notice.str("title")), subtitle = dateTime(notice.str("created_at"), t.arabic),
                leading = { Box(Modifier.size(40.dp).clip(RoundedCornerShape(13.dp)).background(pal.brandSoft), contentAlignment = Alignment.Center) { Icon(AppIcons.Bell, null, Modifier.size(19.dp), tint = pal.brandActionText) } },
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
    val stages = listOf("lead" to StatusColors.purple, "awaiting_response" to StatusColors.amber, "initial_approval" to StatusColors.blue, "onboarded" to StatusColors.green, "rejected" to StatusColors.red)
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
