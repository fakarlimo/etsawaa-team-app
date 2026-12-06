package com.etsawaa.mail.ui.staff

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.StaffException
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

internal fun needsSiteLink(person: JsonObject?): Boolean =
    person?.str("role") in setOf(Roles.EMPLOYEE, Roles.LEADER) && person?.strOrNull("site_user_id") == null

@Composable
internal fun SiteLinkRequired() {
    val t = tr()
    PageFrame(t.pick("ربط حساب إتسوق", "Link your Etsawaa account")) {
        item {
            AppCard {
                T(t.pick(
                    "اربط حسابك على إتسوق حتى تُسجَّل المتاجر التي تضيفها باسمك. سجّل الدخول في المتصفح، ثم أكّد الربط وعد إلى التطبيق.",
                    "Link your Etsawaa shopping account so the stores you add are recorded under your name. Sign in in the browser, confirm the link, then return to the app.",
                ), size = 14.sp)
                SiteLinkActions(relink = false)
            }
        }
    }
}

@Composable
internal fun SiteAccountCard(person: JsonObject?) {
    val t = tr()
    val repo = LocalStaff.current
    val linked = person?.strOrNull("site_user_id") != null
    var confirm by remember { mutableStateOf(false) }
    val (unlink, run) = rememberAction()
    AppCard {
        SectionTitle(t.pick("حساب إتسوق المرتبط", "Linked Etsawaa account"))
        if (linked) {
            T(person?.strOrNull("site_name") ?: t.pick("حساب مرتبط", "Linked account"))
            person?.strOrNull("site_linked_at")?.let { Info(t.pick("مرتبط منذ", "Linked since"), day(it, t.arabic)) }
        } else T(t.pick("لم تربط حساب إتسوق بعد.", "Your Etsawaa account has not been linked."), size = 12.sp, color = pal.textMuted)
        SiteLinkActions(relink = linked)
        if (linked) {
            if (repo.isAdmin) Btn(t.pick("إلغاء الربط", "Unlink"), { confirm = true }, kind = BtnKind.Outline, busy = unlink.busy)
            else T(t.pick("يمكن للإدارة إلغاء الربط.", "An administrator can unlink this account."), size = 12.sp, color = pal.textMuted)
        }
        unlink.error?.let { ErrorBanner(t.error(it)) }
    }
    if (confirm && person != null) AlertDialog(
        onDismissRequest = { confirm = false },
        title = { T(t.pick("إلغاء ربط حساب إتسوق؟", "Unlink the Etsawaa account?")) },
        confirmButton = {
            TextButton(onClick = {
                confirm = false
                run({
                    repo.rpc("reset_site_link", buildJsonObject { put("p_employee", person.str("id")) })
                    repo.loadProfile()
                }, null)
            }) { T(t.pick("إلغاء الربط", "Unlink"), color = pal.statusDanger) }
        },
        dismissButton = { TextButton(onClick = { confirm = false }) { T(t("Cancel")) } },
    )
}

@Composable
private fun SiteLinkActions(relink: Boolean) {
    val t = tr()
    val repo = LocalStaff.current
    val context = LocalContext.current
    val (action, run) = rememberAction()
    var opened by rememberSaveable { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Btn(
            if (relink) t.pick("ربط حساب آخر", "Link another account") else t.pick("ربط حسابي", "Link my account"),
            {
                run({
                    val response = repo.rpc("start_site_link") as? JsonObject
                    val code = response?.strOrNull("code") ?: throw StaffException("REQUEST_FAILED")
                    val url = Uri.Builder().scheme("https").authority("etsawaa.com").appendPath(if (t.arabic) "ar" else "en")
                        .appendPath("staff-link").appendQueryParameter("code", code).build()
                    context.startActivity(Intent(Intent.ACTION_VIEW, url))
                }) { opened = true }
            },
            Modifier.fillMaxWidth(), icon = AppIcons.Link, busy = action.busy,
        )
        if (opened) Btn(t.pick("أكّدت الربط، تحقّق الآن", "I confirmed, check again"), {
            run({ repo.loadProfile(); Unit }, null)
        }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, icon = AppIcons.Refresh, busy = action.busy)
        action.error?.let { ErrorBanner(t.error(it)) }
    }
}

@Composable
internal fun MyPayoutMethods(back: () -> Unit) {
    val t = tr()
    val repo = LocalStaff.current
    val person = profile()?.str("id")
    val methods = rows("payout_methods").rows.filter { it.str("profile_id") == person }.sortedByDescending { it.str("slot") }
    var editing by rememberSaveable { mutableStateOf<String?>(null) }
    var deleting by rememberSaveable { mutableStateOf<String?>(null) }
    val (action, run) = rememberAction()
    BackScreen(t.pick("طرق استلام المال", "Payout methods"), back) {
        methods.forEach { method ->
            val slot = method.str("slot")
            item(key = slot) {
                AppCard {
                    SectionTitle(t.pick(if (slot == "primary") "الطريقة الأساسية" else "الطريقة الاحتياطية", if (slot == "primary") "Primary method" else "Backup method"))
                    Info(t("Type"), if (method.str("kind") == "wallet") t.pick("محفظة إلكترونية", "Mobile wallet") else "InstaPay")
                    Info(t.pick("الحساب", "Account"), method.str("account"))
                    Info(t("Name"), method.str("holder_name"))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Btn(t("Edit"), { editing = slot }, kind = BtnKind.Outline)
                        Btn(t("Delete"), { deleting = slot }, kind = BtnKind.Outline)
                        if (slot == "backup") Btn(t.pick("اجعلها أساسية", "Make primary"), {
                            run({ repo.rpc("make_payout_primary", buildJsonObject { put("p_slot", slot) }); repo.load("payout_methods") }, null)
                        }, kind = BtnKind.Outline, busy = action.busy)
                    }
                }
            }
        }
        if (methods.size < 2 && editing == null) item {
            Btn(t.pick("إضافة طريقة استلام", "Add payout method"), { editing = if (methods.isEmpty()) "primary" else "backup" }, icon = AppIcons.Plus)
        }
        editing?.let { slot ->
            item {
                val method = methods.firstOrNull { it.str("slot") == slot }
                NativeForm(t.pick("بيانات الاستلام", "Payout details"), listOf(
                    choiceInput("kind", "Type", listOf("wallet" to t.pick("محفظة إلكترونية", "Mobile wallet"), "instapay" to "InstaPay"), method?.str("kind") ?: "wallet"),
                    textInput("account", t.pick("رقم الهاتف أو عنوان إنستاباي", "Phone number or InstaPay address"), method?.str("account").orEmpty()),
                    textInput("holder_name", t.pick("اسم صاحب الحساب", "Account holder"), method?.str("holder_name").orEmpty()),
                ), identity = "payout:$slot", onSaved = { editing = null }) { payload ->
                    repo.rpc("save_payout_method", buildJsonObject { put("p", buildJsonObject {
                        payload.forEach { (key, value) -> put(key, value) }
                        put("slot", slot)
                    }) })
                    repo.load("payout_methods")
                }
            }
        }
        action.error?.let { item { ErrorBanner(t.error(it)) } }
    }
    deleting?.let { slot ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { T(t.pick("حذف طريقة الاستلام؟", "Delete this payout method?")) },
            confirmButton = { TextButton(onClick = {
                deleting = null
                run({ repo.rpc("delete_payout_method", buildJsonObject { put("p_slot", slot) }); repo.load("payout_methods") }, null)
            }) { T(t("Delete"), color = pal.statusDanger) } },
            dismissButton = { TextButton(onClick = { deleting = null }) { T(t("Cancel")) } },
        )
    }
}
