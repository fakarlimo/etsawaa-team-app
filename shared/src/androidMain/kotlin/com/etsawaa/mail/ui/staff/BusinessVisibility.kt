package com.etsawaa.mail.ui.staff

import androidx.compose.runtime.Composable
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.time.Instant
import java.time.OffsetDateTime
import java.time.temporal.ChronoUnit

internal fun JsonObject.strings(key: String): List<String> =
    (get(key) as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.orEmpty()

internal fun merchantEmployee(row: JsonObject): String? =
    if (row.bool("hidden")) null else row.strOrNull("visible_to") ?: row.strOrNull("owner_id")

internal class BusinessVisibility(
    private val kind: String,
    private val employee: String?,
    private val rules: List<JsonObject>,
    private val overrides: List<JsonObject>,
) {
    private fun rule(status: String) = rules.firstOrNull { it.str("kind") == kind && it.str("status") == status }
    private fun visible(key: String, default: Boolean) =
        overrides.firstOrNull { it.str("kind") == kind && it.str("employee_id") == employee && it.str("filter_key") == key }
            ?.bool("visible") ?: default

    fun statusVisible(status: String): Boolean {
        val rule = rule(status)
        return visible("status:$status", rule?.str("visible") != "false" || employee in rule?.strings("employee_ids").orEmpty())
    }

    fun filterVisible(filter: JsonObject): Boolean {
        if (filter.str("active") == "false") return false
        val audience = filter.str("audience")
        return visible("filter:${filter.str("id")}", audience == "all" || (audience == "some" && employee in filter.strings("employee_ids")))
    }

    fun statuses(usable: Boolean = false): List<String> {
        val defaults = if (kind == "merchant") MERCHANT_STATUSES else SUPPLIER_STATUSES
        return defaults.withIndex()
            .sortedBy { (index, status) -> rule(status)?.strOrNull("position")?.toIntOrNull() ?: index }
            .map { it.value }
            .filter { !usable || rule(it)?.str("usable") != "false" }
    }
}

@Composable
internal fun selectableStatuses(kind: String, admin: Boolean, current: String? = null): List<String> {
    val rules = rows("status_filter_visibility")
    val statuses = if (!admin && !rules.loaded) emptyList()
    else BusinessVisibility(kind, null, rules.rows, emptyList()).statuses(usable = !admin)
    return if (current.isNullOrBlank()) statuses else (statuses + current).distinct()
}

internal fun matchesBusinessFilter(
    business: JsonObject,
    filter: JsonObject,
    manualIds: Set<String>,
    lastContact: String?,
    now: Instant = Instant.now(),
): Boolean {
    if (business.str("id") in manualIds) return true
    val conditions = (filter["conditions"] as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()
    return conditions.isNotEmpty() && conditions.all { condition ->
        val raw = condition["value"]
        val values = if (raw is JsonArray) condition.strings("value")
        else condition.str("value").split(',').map(String::trim).filter(String::isNotEmpty)
        val first = values.firstOrNull()
        val op = condition.str("op")
        val field = condition.str("field")
        when (field) {
            "visible_to" -> when (first) {
                "owner" -> !business.bool("hidden") && business.strOrNull("visible_to") == null
                "hidden" -> business.bool("hidden")
                else -> first != null && first == business.strOrNull("visible_to")
            }
            "last_contact" -> {
                val last = lastContact?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.getOrNull() }
                if (op == "none") last == null
                else last == null || last < now.minus((first?.toLongOrNull() ?: 0L).coerceIn(0, 36_500), ChronoUnit.DAYS)
            }
            "status", "source", "category", "governorate", "owner", "added_by" -> {
                val key = when (field) { "owner" -> "owner_id"; "added_by" -> "added_by_name"; else -> field }
                val value = business.str(key)
                when (op) { "eq" -> value == first; "neq" -> value != first; "in" -> value in values; else -> false }
            }
            else -> false
        }
    }
}
