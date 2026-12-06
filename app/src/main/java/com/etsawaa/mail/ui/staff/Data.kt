package com.etsawaa.mail.ui.staff

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import com.etsawaa.mail.staff.StaffException
import com.etsawaa.mail.staff.StaffRepository
import com.etsawaa.mail.staff.TableState
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

val LocalStaff = staticCompositionLocalOf<StaffRepository> { error("StaffRepository not provided") }

/** Snackbar-style message sink shown by the shell. */
val LocalToast = staticCompositionLocalOf<(String) -> Unit> { {} }

val CAIRO: ZoneId = ZoneId.of("Africa/Cairo")

/** Rows of a portal table; loads it on first use and stays live after writes. */
@Composable
fun rows(table: String): TableState {
    val repo = LocalStaff.current
    LaunchedEffect(table) { repo.ensure(table) }
    val all by repo.tables.collectAsState()
    return all[table] ?: TableState(loading = true)
}

@Composable
fun directory(): List<JsonObject> {
    val repo = LocalStaff.current
    LaunchedEffect(Unit) { repo.ensureDirectory() }
    return repo.directory.collectAsState().value
}

@Composable
fun profile(): JsonObject? = LocalStaff.current.profile.collectAsState().value

/** Busy/error wrapper for a button action. */
class ActionState {
    var busy by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
}

@Composable
fun rememberAction(): Pair<ActionState, (suspend () -> Unit, (() -> Unit)?) -> Unit> {
    val state = remember { ActionState() }
    val scope = rememberCoroutineScope()
    val run: (suspend () -> Unit, (() -> Unit)?) -> Unit = { task, done ->
        if (!state.busy) {
            state.busy = true; state.error = null
            scope.launch {
                try { task(); done?.invoke() } catch (e: StaffException) { state.error = e.code } catch (e: Exception) { state.error = "REQUEST_FAILED" }
                state.busy = false
            }
        }
    }
    return state to run
}

// ---------- formatting ----------

private fun locale(arabic: Boolean): Locale = if (arabic) Locale.forLanguageTag("ar-EG-u-nu-latn") else Locale.ENGLISH

fun money(value: Double, arabic: Boolean, currency: String = "EGP"): String {
    val f = NumberFormat.getNumberInstance(locale(arabic)).apply { maximumFractionDigits = 2; minimumFractionDigits = 0 }
    return f.format(value) + if (arabic && currency == "EGP") " ج.م" else " $currency"
}

fun number(value: Number, arabic: Boolean): String = NumberFormat.getNumberInstance(locale(arabic)).format(value)

fun day(value: String?, arabic: Boolean, withYear: Boolean = true): String {
    if (value.isNullOrBlank()) return "—"
    val d = runCatching { LocalDate.parse(value.take(10)) }.getOrNull() ?: return value
    return d.format(DateTimeFormatter.ofPattern(if (withYear) "d MMMM yyyy" else "d MMMM", locale(arabic)))
}

fun dateTime(value: String?, arabic: Boolean): String {
    if (value.isNullOrBlank()) return "—"
    val i = runCatching { Instant.parse(value) }.getOrNull()
        ?: runCatching { java.time.OffsetDateTime.parse(value).toInstant() }.getOrNull() ?: return value
    return i.atZone(CAIRO).format(DateTimeFormatter.ofPattern("d MMMM yyyy، h:mm a", locale(arabic)))
}

fun time(value: String?, arabic: Boolean): String {
    val i = value?.let { runCatching { java.time.OffsetDateTime.parse(it).toInstant() }.getOrNull() } ?: return "—"
    return i.atZone(CAIRO).format(DateTimeFormatter.ofPattern("h:mm a", locale(arabic)))
}

fun localDay(value: String?): LocalDate? = value?.let {
    runCatching { java.time.OffsetDateTime.parse(it).atZoneSameInstant(CAIRO).toLocalDate() }.getOrNull()
        ?: runCatching { LocalDate.parse(it.take(10)) }.getOrNull()
}

fun today(): LocalDate = LocalDate.now(CAIRO)

/** "Morning/evening" greeting like the website. */
fun greeting(arabic: Boolean): String {
    val h = java.time.LocalTime.now(CAIRO).hour
    return if (h in 5..11) (if (arabic) "صباح الخير" else "Good morning") else (if (arabic) "مساء الخير" else "Good evening")
}

// ---------- work cycles ----------

data class Cycle(val id: String?, val start: LocalDate, val end: LocalDate, val salaryDue: String?, val incentiveDue: String?)

/** The cycle containing [on], from work_cycles or computed from the cycle start day (default 26). */
fun cycleFor(cycles: List<JsonObject>, on: LocalDate = today(), startDay: Int = 26): Cycle {
    cycles.firstOrNull { it.str("starts_on") <= on.toString() && it.str("ends_on") >= on.toString() }?.let { return it.toCycle() }
    val start = if (on.dayOfMonth >= startDay) on.withDayOfMonth(startDay) else on.minusMonths(1).withDayOfMonth(startDay)
    return Cycle(null, start, start.plusMonths(1).minusDays(1), null, null)
}

fun JsonObject.toCycle() = Cycle(strOrNull("id"), LocalDate.parse(str("starts_on")), LocalDate.parse(str("ends_on")), strOrNull("salary_due_on"), strOrNull("incentive_due_on"))

fun cycleText(c: Cycle, arabic: Boolean) = "${day(c.start.toString(), arabic)} – ${day(c.end.toString(), arabic)}"

/** The compensation rule that applies to an employee at a date (latest effective_on not after it). */
fun ruleFor(rules: List<JsonObject>, employeeId: String, on: String): JsonObject? {
    val applicable = rules.filter { it.str("effective_on") <= on }
    return applicable.filter { it.str("employee_id") == employeeId }.maxByOrNull { it.str("effective_on") }
        ?: applicable.filter { it.strOrNull("employee_id")==null }.maxByOrNull { it.str("effective_on") }
}

fun JsonObject.amount(name: String) = num(name)
