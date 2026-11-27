@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.etsawaa.mail.ui.staff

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
    val admin = Roles.isAdmin(me?.str("role"))
    val cycles = rows("work_cycles").rows
    val cycle = cycleFor(cycles)
    val business = rows("business_records")
    val appointments = rows("appointments").rows
    val outcomes = rows("appointment_outcomes").rows
    rows("daily_ratings"); rows("attendance_records")
    val showOver100 = rows("system_settings").rows.firstOrNull { it.str("key") == "ratings" }?.obj("value")?.get("show_over_100")?.toString() != "false"
    val summary = ratingSummary(cycle.id)
    val mine = summary.firstOrNull { it.str("employee_id") == myId }
    val pay = if (!viewer.isPrimary) statement(myId, cycle.id, "payroll") else null
    val attendanceToday = rows("attendance_records").rows.firstOrNull { it.str("employee_id") == myId && it.str("day") == today().toString() }
    val merchants = business.rows.filter { it.str("kind") == "merchant" && !it.bool("archived") && (admin || it.str("owner_id") == myId) }
    val inCycle = merchants.filter { (it.strOrNull("added_on") ?: "") >= cycle.start.toString() }
    val resolvedIds = outcomes.map { it.str("appointment_id") }.toSet()
    val now = java.time.Instant.now().toString()
    val mineAppts = appointments.filter { (admin || it.str("employee_id") == myId) && it.str("status") == "scheduled" }
    val needOutcome = mineAppts.filter { it.str("starts_at") < now && it.str("id") !in resolvedIds && it.str("employee_id") == myId }
    val upcoming = mineAppts.filter { it.str("starts_at") >= now }.sortedBy { it.str("starts_at") }.take(4)
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val wide = isWide()

    PullToRefreshBox(refreshing, { scope.launch { refreshing = true; repo.refreshAll(); refreshing = false } }, Modifier.fillMaxSize().background(pal.surfaceBackground)) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = if (wide) 24.dp else BottomBarSpace + 12.dp)) {
            item {
                HeroBand(bottomPadding = 52.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(Modifier.clip(RoundedCornerShape(99.dp))) { Avatar(myId, me?.str("full_name").orEmpty(), 44.dp) }
                        Column(Modifier.weight(1f)) {
                            T(day(today().toString(), ar), size = 12.sp, color = pal.heroMuted)
                            T("${greeting(ar)}، ${me?.str("full_name")?.substringBefore(' ').orEmpty()}", size = 17.sp, weight = FontWeight.Bold, color = pal.heroText, maxLines = 1)
                        }
                        RoundIcon(AppIcons.Bell, t("Notifications"), { nav.open(Page.NOTIFICATIONS) }, onHero = true, badge = notifUnread)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) { ThemeLangButtons(onHero = true) }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                        val pct = mine?.strOrNull("pct_to_date")?.toDoubleOrNull() ?: mine?.strOrNull("pct")?.toDoubleOrNull()
                        Box(Modifier.clip(RoundedCornerShape(99.dp))) {
                            Ring(((pct ?: 0.0) / 100).toFloat(), size = 124.dp, color = pal.brandPrimary.copy(alpha = 1f)) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    T(pct?.let { "${(if(showOver100) it else it.coerceAtMost(100.0)).toInt()}%" } ?: "—", size = 28.sp, weight = FontWeight.Bold, color = pal.heroText)
                                    T(t("Cycle rating"), size = 11.sp, color = pal.heroMuted)
                                }
                            }
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (pay != null) {
                                T(t.pick("المستحق حتى اليوم", "Due so far"), size = 12.sp, color = pal.heroMuted)
                                T(money(pay.num("amount"), ar), size = 24.sp, weight = FontWeight.Bold, color = pal.heroText, maxLines = 1)
                            } else {
                                T(t.pick("دورة العمل", "Work cycle"), size = 12.sp, color = pal.heroMuted)
                                T(cycleText(cycle, ar), size = 14.sp, weight = FontWeight.Bold, color = pal.heroText)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                mine?.strOrNull("outcome")?.let { o ->
                                    val noCut = o == "none" || o == "ok" || mine.num("amount") == 0.0
                                    Pill(if (noCut) t.pick("لا يوجد خصم", "No deduction") else t.pick("خصم ${money(mine.num("amount"), ar)}", "Deduction ${money(mine.num("amount"), ar)}"), pal.accent, pal.onAccent)
                                }
                                attendanceToday?.let { Pill(t.label(it.str("status")), pal.heroChip, pal.heroText) }
                            }
                        }
                    }
                }
            }
            item {
                Readable(Modifier.offset(y = (-28).dp)) {
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)).background(pal.surfaceBackground).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        HealthCard()
                        needOutcome.firstOrNull()?.let { a ->
                            val b = business.rows.firstOrNull { it.str("id") == a.str("business_id") }
                            AppCard(onClick = { nav.open(Page.CALENDAR, "outcome:${a.str("id")}") }) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Box(Modifier.size(40.dp).clip(RoundedCornerShape(14.dp)).background(pal.statusWarningSoft), contentAlignment = Alignment.Center) {
                                        Icon(AppIcons.Clock, null, Modifier.size(20.dp), tint = pal.statusWarning)
                                    }
                                    Column(Modifier.weight(1f)) {
                                        T(t("Appointment outcome required"), size = 14.sp, weight = FontWeight.Bold)
                                        T("${b?.str("name") ?: "—"} · ${t.label(a.str("kind"))} ${time(a.str("starts_at"), ar)}", size = 12.sp, color = pal.textMuted)
                                    }
                                    Icon(AppIcons.Chevron, null, Modifier.size(18.dp), tint = pal.textMuted)
                                }
                            }
                        }
                        AppCard(onClick = { nav.tab(Page.MERCHANTS) }) {
                            SectionTitle(t.pick("تجاري في الدورة", "My merchants this cycle"))
                            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                T(number(inCycle.size, ar), size = 30.sp, weight = FontWeight.Bold)
                                T(t.pick("تاجر · الإجمالي ${number(merchants.size, ar)}", "merchants · ${merchants.size} in total"), size = 12.sp, color = pal.textMuted, modifier = Modifier.padding(bottom = 6.dp))
                            }
                            PipelineBar(merchants)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            QuickTile(t("Add merchant"), AppIcons.Plus, Modifier.weight(1f), primary = true) { nav.open(Page.MERCHANT, "new:merchant") }
                            QuickTile(t("Book appointment"), AppIcons.Calendar, Modifier.weight(1f)) { nav.open(Page.CALENDAR, "new") }
                            if (viewer.can(Page.MY_EARNINGS)) QuickTile(t("My earnings"), AppIcons.Wallet, Modifier.weight(1f)) { nav.open(Page.MY_EARNINGS) }
                            else QuickTile(t("Reports"), AppIcons.Chart, Modifier.weight(1f)) { nav.open(Page.REPORTS) }
                        }
                        AppCard {
                            SectionTitle(t("Upcoming appointments"), action = t("View all"), onAction = { nav.tab(Page.CALENDAR) })
                            if (appointments.isEmpty() && rows("appointments").loading) Loading()
                            else if (upcoming.isEmpty()) T(t.pick("لا توجد مواعيد قادمة.", "No upcoming appointments."), size = 13.sp, color = pal.textMuted)
                            upcoming.forEach { a ->
                                val b = business.rows.firstOrNull { it.str("id") == a.str("business_id") }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    T(time(a.str("starts_at"), ar), Modifier.clip(RoundedCornerShape(8.dp)).background(pal.brandSoft).padding(horizontal = 8.dp, vertical = 3.dp), size = 12.sp, weight = FontWeight.Bold, color = pal.brandActionText)
                                    Column(Modifier.weight(1f)) {
                                        T(b?.str("name") ?: t.label(a.str("kind")), size = 13.sp, weight = FontWeight.SemiBold, maxLines = 1)
                                        T("${day(localDay(a.str("starts_at"))?.toString(), ar, withYear = false)} · ${t.label(a.str("kind"))}", size = 11.sp, color = pal.textMuted)
                                    }
                                }
                            }
                        }
                        if (admin) AdminHomeCards()
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickTile(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier, primary: Boolean = false, onClick: () -> Unit) {
    AppCard(modifier.heightIn(min = 88.dp), onClick = onClick, color = if (primary) pal.brandAction else pal.surfaceCard) {
        Icon(icon, null, Modifier.size(22.dp), tint = if (primary) Color.White else pal.textPrimary)
        Spacer(Modifier.weight(1f))
        T(label, size = 13.sp, weight = FontWeight.Bold, color = if (primary) Color.White else pal.textPrimary, maxLines = 2)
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
    val uri=runCatching{java.net.URI(href)}.getOrNull() ?: return null
    val path=uri.path.orEmpty().trim('/')
    val query=uri.rawQuery.orEmpty().split('&').mapNotNull{part->val pair=part.split('=',limit=2);if(pair.size==2) pair[0] to runCatching{java.net.URLDecoder.decode(pair[1],"UTF-8")}.getOrDefault(pair[1]) else null}.toMap()
    if(path=="profile" && uri.fragment=="ratings")return com.etsawaa.mail.ui.app.Route(Page.MY_RATING)
    if(path=="transfers")return com.etsawaa.mail.ui.app.Route(Page.MERCHANTS)
    val page=Page.entries.firstOrNull{it.key==path.substringBefore('/')} ?: if(path.isBlank())Page.HOME else return null
    val id=query["id"] ?: query["business"] ?: query["record"]
    return when {
        page in listOf(Page.MERCHANTS,Page.SHIPPING,Page.PACKAGING) && id!=null->com.etsawaa.mail.ui.app.Route(Page.MERCHANT,id)
        page==Page.EMPLOYEES && id!=null->com.etsawaa.mail.ui.app.Route(Page.EMPLOYEE,id)
        else->com.etsawaa.mail.ui.app.Route(page)
    }
}
