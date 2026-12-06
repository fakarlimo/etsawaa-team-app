package com.etsawaa.mail.ui.staff

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import com.etsawaa.mail.staff.Tr
import com.etsawaa.mail.staff.arr
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/**
 * The website's printable pay slip: builds a self-contained page and hands it to Android's print service, which
 * offers "Save as PDF", printers and sharing. Nothing is sent anywhere by the app itself.
 */
object Payslip {
    private fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

    fun html(t: Tr, kind: String, employee: String, cycle: Cycle, s: JsonObject, credits: List<Pair<String, String>>): String {
        val ar = t.arabic
        val commission = s.str("pay_mode") == "commission"
        val status = when (s.str("status")) { "paid" -> t("Paid"); "approved" -> t("Fixed for payment"); else -> t("Estimate") }
        val due = if (kind == "incentive") cycle.incentiveDue else cycle.salaryDue
        val rows = StringBuilder()
        fun line(label: String, value: String, strong: Boolean = false) {
            rows.append("<tr${if (strong) " class=\"total\"" else ""}><td>${esc(label)}</td><td class=\"num\">${esc(value)}</td></tr>")
        }
        if (kind == "payroll" && !commission) {
            line(t("Monthly salary"), money(s.num("base_salary"), ar))
            line(t("Daily rate"), money(s.num("daily_rate"), ar))
            line(t.pick("أيام مدفوعة", "Paid days"), number(s.num("paid_days").toInt(), ar))
        }
        if (commission) line(t.pick("${number(s.num("approved_merchants").toInt(), ar)} تاجر × ${money(s.num("commission"), ar)}", "${s.num("approved_merchants").toInt()} merchants × ${money(s.num("commission"), ar)}"), "")
        if (kind == "incentive" && !commission) {
            line(t("Target"), number(s.num("target").toInt(), ar))
            line(t.pick("التجار المقبولون", "Approved merchants"), number(s.num("approved_merchants").toInt(), ar))
            line(t("Reward per extra merchant"), money(s.num("reward"), ar))
        }
        s.arr("items").map { it.jsonObject }.forEach { i -> line(t(i.strOrNull("label") ?: i.strOrNull("reason") ?: t.label(i.str("kind"))), money(i.num("amount"), ar)) }
        if (s.num("bonuses") > 0) line(t("Bonuses"), money(s.num("bonuses"), ar))
        if (s.num("penalties") > 0) line(t("Penalties"), "−" + money(s.num("penalties"), ar))
        line(t("Total"), money(s.num("amount"), ar), strong = true)

        val attendance = if (kind == "payroll") "<tr><th>${esc(t("Attendance"))}</th><td colspan=\"3\">" + esc(listOf(
            t("Present") + " " + number(s.num("present_days").toInt(), ar),
            t("Paid leave") + " " + number(s.num("paid_leave_days").toInt(), ar),
            t("Absent") + " " + number(s.num("absent_days").toInt(), ar),
            t("Unpaid leave") + " " + number(s.num("unpaid_leave_days").toInt(), ar),
            t("No record") + " " + number(s.num("missing_days").toInt(), ar),
        ).joinToString(" · ")) + "</td></tr>" else ""

        val merchants = if (credits.isEmpty()) "" else "<h2>${esc(t("Merchants"))}</h2><table class=\"lines\"><tr><th>${esc(t("Name"))}</th><th>${esc(t("Status"))}</th></tr>" +
            credits.joinToString("") { (name, st) -> "<tr><td>${esc(name)}</td><td>${esc(st)}</td></tr>" } + "</table>"

        return """<!doctype html><html lang="${if (ar) "ar" else "en"}" dir="${if (ar) "rtl" else "ltr"}"><head><meta charset="utf-8">
<style>
@page{size:A4;margin:16mm}
body{font-family:sans-serif;color:#17120F;font-size:12pt;margin:0}
.head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #D0201A;padding-bottom:8px;margin-bottom:14px}
.brand{font-size:20pt;font-weight:700;color:#D0201A}
h1{font-size:16pt;margin:0}
h2{font-size:13pt;margin:18px 0 6px}
p{margin:2px 0;color:#5b524c}
table{width:100%;border-collapse:collapse}
.facts th{text-align:start;background:#F5F1EC;width:18%;padding:6px;font-weight:600}
.facts td{padding:6px;width:32%}
.facts th,.facts td{border:1px solid #e2dbd3}
.lines td,.lines th{border-bottom:1px solid #e2dbd3;padding:7px 4px;text-align:start}
.num{text-align:end!important;white-space:nowrap}
.total td{font-weight:700;border-top:2px solid #17120F;font-size:13pt}
.foot{margin-top:24px;font-size:9pt;color:#8a817a}
</style></head><body>
<div class="head"><div><div class="brand">${esc(if (ar) "اتسوء" else "Etsawaa")}</div><p>${esc(t("Etsawaa staff portal"))}</p></div><h1>${esc(t(if (kind == "incentive") "Reward slip" else "Pay slip"))}</h1></div>
<table class="facts">
<tr><th>${esc(t("Employee"))}</th><td>${esc(employee)}</td><th>${esc(t("Work cycle"))}</th><td>${esc(cycleText(cycle, ar))}</td></tr>
<tr><th>${esc(t("Payment date"))}</th><td>${esc(due?.let { day(it, ar) } ?: "—")}</td><th>${esc(t("Status"))}</th><td>${esc(status)}</td></tr>
$attendance
</table>
<h2>${esc(t("Statement"))}</h2>
<table class="lines">$rows</table>
$merchants
<p class="foot">${esc(t.pick("تم إنشاء هذا الكشف من تطبيق فريق اتسوء", "Generated by the Etsawaa Team app"))} · ${esc(day(today().toString(), ar))}</p>
</body></html>"""
    }

    /** Opens the system print dialog for the page (keeps the WebView alive until printing starts). */
    fun print(context: Context, html: String, jobName: String) {
        val web = WebView(context)
        web.settings.javaScriptEnabled = false
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                val manager = context.getSystemService(Context.PRINT_SERVICE) as PrintManager
                manager.print(jobName, view.createPrintDocumentAdapter(jobName), PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
                held.remove(view)
            }
        }
        held.add(web)
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    private val held = mutableListOf<WebView>()
}
