package com.etsawaa.mail.ui.staff

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.obj
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.LocalNav
import com.etsawaa.mail.ui.app.Page
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.EmptyState
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.ChipRow
import com.etsawaa.mail.ui.kit.pal
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

@Composable
internal fun staffGrowth(id: String?): JsonObject? {
    val repo = LocalStaff.current
    val revision by repo.revision.collectAsState()
    return produceState<JsonObject?>(null, repo, id, revision) {
        value = if (id.isNullOrBlank()) null else runCatching {
            repo.rpc("staff_growth", buildJsonObject { put("p_profile_id", id) }) as? JsonObject
        }.getOrNull()
    }.value
}

internal fun JsonObject.growthCycles() = (get("cycles") as? JsonArray)?.map { it.jsonObject }.orEmpty()

@Composable
internal fun GrowthBadges(growth: JsonObject, onHero: Boolean = false) {
    val t = tr()
    val level = growth.strOrNull("level")
    val stars = growth.growthCycles().firstNotNullOfOrNull { it.strOrNull("average") }?.toDoubleOrNull() ?: 0.0
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        level?.let { Pill(t.pick("المستوى $it", "Level $it"), pal.accent, pal.onAccent) }
        StarCount(stars, onHero)
    }
}

@Composable
internal fun StarCount(stars: Double, onHero: Boolean = false) {
    val t = tr()
    val whole = stars.toInt().coerceIn(0, 5)
    val label = t.pick("${number(stars, true)} نجمة", "${number(stars, false)} stars")
    val tint = if (onHero) pal.accent else pal.statusWarning
    Row(Modifier.semantics { contentDescription = label }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        repeat(whole.coerceAtLeast(1)) { index ->
            Icon(AppIcons.Star, null, Modifier.size(13.dp), tint = if (index < whole || stars > 0) tint else if (onHero) pal.heroMuted else pal.textMuted)
        }
        if (stars > 5 || stars < 1 || stars % 1 != 0.0) {
            val remaining = if (stars > 5) "+${number(stars - 5, t.arabic)}" else number(stars, t.arabic)
            T(remaining, size = 11.sp, weight = FontWeight.Bold, color = tint)
        }
    }
}

@Composable
internal fun StaffProfileScreen(id: String?) {
    val t = tr()
    val nav = LocalNav.current
    val me = profile()
    val own = id == null || me?.str("id") == id
    val profileId = id ?: me?.str("id")
    var reload by androidx.compose.runtime.remember { androidx.compose.runtime.mutableIntStateOf(0) }
    val args = buildJsonObject { put("p_id", profileId.orEmpty()) }
    val public = staffDocument("team_profile", args, reload, profileId != null)?.getOrNull() as? JsonObject
    val person = public ?: me?.takeIf { own }
    val growth = staffGrowth(profileId)
    var hidden by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf(false) }
    val photos = (staffDocument(if (hidden) "team_hidden_photos" else "team_profile_photos",
        if (hidden) JsonObject(emptyMap()) else args, reload, profileId != null)?.getOrNull() as? JsonObject)?.get("rows").objects()
    val announcements = (staffDocument("team_profile_announcements", args, reload, profileId != null)?.getOrNull() as? JsonObject)?.get("rows").objects()
    PageFrame(if (own) t.pick("ملفي الشخصي", "My profile") else t.pick("الملف الشخصي", "Profile"), onRefresh = { reload++ }) {
        if (person == null) item { EmptyState(t.pick("الملف غير متاح", "Profile unavailable"), icon = AppIcons.User) }
        else item {
            AppCard(color = pal.hero) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Avatar(profileId, person.str("full_name"), 48.dp, path = person.strOrNull("avatar_path"))
                    Column(Modifier.weight(1f)) {
                        T(person.str("full_name"), size = 18.sp, weight = FontWeight.Bold, color = pal.heroText)
                        person.strOrNull("job_title")?.let { T(it, size = 12.sp, color = pal.heroMuted) }
                        person.strOrNull("team")?.let { T(it, size = 12.sp, color = pal.heroMuted) }
                    }
                }
                growth?.let { GrowthBadges(it, onHero = true) }
            }
        }
        if (own) item {
            AppCard {
                ListRow(t.pick("حسابي والإعدادات", "Account & settings"), onClick = { nav.open(Page.PROFILE_SETTINGS) })
                ListRow(t.pick("النجوم والمستوى", "Stars & level"), onClick = { nav.open(Page.MY_STARS) })
                ListRow(t("My rating"), onClick = { nav.open(Page.MY_RATING) })
            }
        }
        item {
            SectionTitle(if (own) t.pick("صوري", "My photos") else t("Photos"))
            if (own) ChipRow(listOf("photos" to t("Photos"), "hidden" to t.pick("الصور المخفية", "Hidden photos")), if (hidden) "hidden" else "photos", { hidden = it == "hidden" })
        }
        photos.chunked(2).forEach { group ->
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    group.forEach { photo ->
                        PortalImage("team-photos", photo.str("storage_path"), t("Photos"),
                            Modifier.weight(1f).height(124.dp).clickable { nav.open(Page.TEAM_PHOTO, photo.str("id")) })
                    }
                }
            }
        }
        announcements.forEach { announcement -> item { AnnouncementCard(announcement) } }
    }
}

@Composable
internal fun MyStarsScreen() {
    val t = tr()
    val id = profile()?.strOrNull("id")
    val repo = LocalStaff.current
    val growth = staffGrowth(id)
    val years = growth?.get("service_years").objects()
    PageFrame(t.pick("النجوم والمستوى", "Stars & level"), onRefresh = { repo.refreshAll() }) {
        if (growth == null) item { EmptyState(t.pick("بيانات النجوم غير متاحة", "Star history unavailable"), icon = AppIcons.Star) }
        else {
            item {
                AppCard(color = pal.hero) {
                    T(t.pick("المستوى الحالي", "Current level"), size = 13.sp, color = pal.heroMuted)
                    GrowthBadges(growth, onHero = true)
                }
            }
            item {
                AppCard {
                    SectionTitle(t.pick("متوسط النجوم حسب دورة الصرف", "Average stars by pay cycle"))
                    if (growth.growthCycles().isEmpty()) T(t.pick("لا توجد نجوم مسجّلة بعد.", "No stars recorded yet."), size = 12.sp, color = pal.textMuted)
                    growth.growthCycles().forEach { cycle ->
                        ListRow("${day(cycle.str("starts_on"), t.arabic)} – ${day(cycle.str("ends_on"), t.arabic)}",
                            trailing = {
                                val average = cycle.strOrNull("average")?.toDoubleOrNull()
                                if (average != null) StarCount(average) else T(t.pick("بلا تقييم", "Unrated"), size = 11.sp, color = pal.textMuted)
                            })
                    }
                }
            }
            item {
                AppCard {
                    SectionTitle(t.pick("النجوم حسب سنة العمل", "Stars by service year"))
                    if (years.isEmpty()) T(t.pick("يظهر المجموع بنهاية سنة العمل.", "The total appears at the end of a service year."), size = 12.sp, color = pal.textMuted)
                    years.forEach { year ->
                        ListRow(t.pick("سنة العمل ${year.str("service_year")}", "Service year ${year.str("service_year")}"),
                            subtitle = "${day(year.str("year_started_on"), t.arabic)} – ${day(year.str("ends_on"), t.arabic)}",
                            trailing = { StarCount(year.num("total")) })
                    }
                }
            }
        }
    }
}
