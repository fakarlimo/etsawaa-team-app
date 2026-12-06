package com.etsawaa.mail.staff

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * The staff portal's own wording, copied from the website (`src/lib/i18n.ts`) into assets, so the app says
 * exactly what the portal says. App-only text uses [Tr.pick] with an Arabic and an English string.
 */
class StaffI18n(context: Context) {
    private val ar: Map<String, String> = load(context, "staff_ar.json")
    private val en: Map<String, String> = load(context, "staff_en.json")
    private val labels: Map<String, String> = load(context, "staff_labels.json")

    private fun load(context: Context, name: String): Map<String, String> = runCatching {
        val text = context.assets.open(name).bufferedReader().use { it.readText() }
        (Json.parseToJsonElement(text) as JsonObject).mapValues { it.value.jsonPrimitive.content }
    }.getOrDefault(emptyMap())

    fun t(key: String, arabic: Boolean, vararg args: Pair<String, Any?>): String {
        var s = if (arabic) AR_EXTRA[key] ?: ar[key] ?: ar[en[key] ?: key] ?: en[key] ?: key else en[key] ?: key
        for ((k, v) in args) s = s.replace("{{$k}}", v?.toString().orEmpty())
        return s
    }

    fun label(status: String, arabic: Boolean): String = t(labels[status] ?: status.replace('_', ' ').replaceFirstChar { it.uppercase() }, arabic)

    companion object {
        /** Wording the website shows through other paths (or keys it renamed). */
        private val AR_EXTRA = mapOf(
            "Sales manager" to "مدير المبيعات",
            "Administrator" to "مدير النظام",
            "Employee" to "موظف",
        )
    }
}

/** Turns a server or app error code into the portal's message (same table as the website's errorText). */
fun Tr.error(code: String?): String {
    if (code.isNullOrBlank()) return ""
    val en = ERROR_MESSAGES[code] ?: ERROR_MESSAGES.entries.firstOrNull { code.contains(it.key) }?.value
    return when (code) {
        "INVALID_LOGIN" -> pick("البريد الإلكتروني أو كلمة المرور غير صحيحة.", "The email or password is incorrect.")
        "OFFLINE" -> pick("لا يوجد اتصال بالإنترنت. تأكد من الاتصال ثم حاول مرة أخرى.", "No internet connection. Check your connection and try again.")
        "NOT_PROVISIONED" -> this("Your account has not been provisioned. Contact your administrator.")
        "NOT_CONFIGURED" -> pick("التطبيق غير مهيأ للاتصال ببوابة الموظفين.", "The app is not set up to reach the staff portal.")
        "RATE_LIMIT" -> pick("محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.", "Too many attempts. Wait a little and try again.")
        else -> this(en ?: "Something went wrong")
    }
}

val ERROR_MESSAGES = mapOf(
    "RECOVERY_UNAVAILABLE" to "Recovery is unavailable here. Contact your system administrator to reset two-factor authentication.",
    "RECOVERY_LOCKED" to "Recovery is locked for one hour. Try again later.",
    "CODE_RATE_LIMIT" to "Wait 60 seconds between sends. Only 3 codes can be sent per hour.",
    "CODE_INVALID" to "The code is incorrect or expired. Request a new code and try again.",
    "ANSWER_INVALID" to "The recovery answer is incorrect. Try again.",
    "EMAIL_CODE_REQUIRED" to "Verify the email code before changing your recovery question.",
    "EMAIL_SEND_FAILED" to "The email could not be sent. Try again after 60 seconds.",
    "NOT_ALLOWED" to "You do not have permission to perform this action.",
    "INVALID_PHONE" to "Write the phone number in international format, for example +201001234567.",
    "DUPLICATE_RECORD" to "A matching record already exists.",
    "RECORD_ALREADY_EXISTS" to "This record already exists.",
    "RECORD_CHANGED" to "The record changed. Refresh and try again.",
    "PERIOD_LOCKED" to "This period is locked. Use an administrative correction or settlement.",
    "ATTENDANCE_INCOMPLETE" to "Complete attendance before approving payroll.",
    "PENDING_REQUESTS" to "Resolve pending requests first.",
    "DEDUCTIONS_EXCEED_SALARY" to "Deductions exceed the salary. Review the statement.",
    "CYCLE_NOT_ENDED" to "This cycle has not ended yet.",
    "COMMENT_REQUIRED" to "A comment is required for status changes.",
    "STORE_URL_REQUIRED" to "Enter a valid store page URL.",
    "REJECTION_REASON_REQUIRED" to "Enter a rejection reason.",
    "INVALID_INPUT" to "Please complete the required fields.",
    "REASON_REQUIRED" to "Please complete the required fields.",
    "FIELD_REQUIRED" to "Please complete the required fields.",
    "DOCUMENT_LOCKED" to "Locked",
)

/** Translator bound to the current language; provided at the top of the staff UI. */
class Tr(private val i18n: StaffI18n?, val arabic: Boolean) {
    operator fun invoke(key: String, vararg args: Pair<String, Any?>): String = i18n?.t(key, arabic, *args) ?: key
    fun label(status: String): String = i18n?.label(status, arabic) ?: status
    fun pick(ar: String, en: String): String = if (arabic) ar else en
}

val LocalTr = staticCompositionLocalOf { Tr(null, false) }

@Composable
fun tr(): Tr = LocalTr.current
