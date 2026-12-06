package com.etsawaa.mail.ui.staff

import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.app.*
import com.etsawaa.mail.ui.kit.*
import kotlinx.serialization.json.*
import java.time.LocalDate
import java.util.UUID

/** Explicitly typed native forms. Contract names come from the portal, never from user input. */
data class Input(val key: String, val label: String, val type: String = "text", val initial: String = "", val required: Boolean = true, val options: List<Pair<String,String>> = emptyList())
fun textInput(key: String, label: String, initial: String = "", required: Boolean = true) = Input(key,label,initial=initial,required=required)
fun dateInput(key: String, label: String, initial: String = today().toString(), required: Boolean = true) = Input(key,label,"date",initial,required)
fun decimalInput(key: String, label: String, initial: String = "0", required: Boolean = true) = Input(key,label,"decimal",initial,required)
fun integerInput(key: String, label: String, initial: String = "0") = Input(key,label,"integer",initial)
fun choiceInput(key: String, label: String, values: List<Pair<String,String>>, initial: String = "", required: Boolean = true) = Input(key,label,"choice",initial,required,values)
fun boolInput(key: String, label: String, initial: Boolean = false) = Input(key,label,"bool",initial.toString(),false)

@Composable
fun NativeForm(title: String, fields: List<Input>, identity: String = title, submit: String = "Save", onSaved: () -> Unit = {}, onSave: suspend (JsonObject) -> Unit) {
    val t = tr()
    val (act, run) = rememberAction()
    val toast = LocalToast.current
    val values = fields.map { field -> field to if (field.type in listOf("password","answer","secret")) remember(identity, field.key) { mutableStateOf(field.initial) } else rememberSaveable(identity, field.key) { mutableStateOf(field.initial) } }
    var invalid by remember { mutableStateOf(false) }
    var dirty by rememberSaveable(identity) { mutableStateOf(false) }
    ProtectUnsavedChanges(dirty, act.busy) { values.forEach { (field,state) -> state.value=field.initial }; dirty=false }
    AppCard {
        SectionTitle(t(title))
        values.forEach { (f,state) ->
            val label = t(f.label) + if (f.required) " *" else ""
            when(f.type) {
                "multi" -> {
                    val selected=(Json.parseToJsonElement(state.value) as JsonArray).map{it.jsonPrimitive.content}
                    SectionTitle(label)
                    f.options.forEach{(key,title)->Check(t(title),key in selected){on->if(!act.busy){dirty=true;state.value=JsonArray((if(on)selected+key else selected-key).map{JsonPrimitive(it)}).toString()}}}
                }
                "bool" -> Check(label, state.value == "true") { if(!act.busy){dirty=true;state.value = it.toString()} }
                "choice" -> Select(label, state.value, f.options.map { it.first to t(it.second) }) { if(!act.busy){dirty=true;state.value = it} }
                else -> Field(state.value, { if(!act.busy){dirty=true;state.value = it} }, label, password = f.type in listOf("password","answer","secret"), ltr = f.type in listOf("date","decimal","signed_decimal","integer","email"), keyboard = when(f.type) { "integer" -> KeyboardType.Number; "decimal", "signed_decimal" -> KeyboardType.Decimal; "email" -> KeyboardType.Email; else -> KeyboardType.Text }, help = if (f.type == "date") "YYYY-MM-DD" else null, enabled = !act.busy)
            }
        }
        if(invalid) ErrorBanner(t("Please complete the required fields."))
        act.error?.let { ErrorBanner(t.error(it)) }
        Btn(t(submit), {
            invalid = values.any { (f,s) -> (f.required && s.value.isBlank()) || (s.value.isNotBlank() && when(f.type) { "date" -> runCatching { LocalDate.parse(s.value) }.isFailure; "integer" -> s.value.toIntOrNull()?.let { it >= 0 } != true; "decimal" -> s.value.toDoubleOrNull()?.let { it.isFinite() && it >= 0 } != true; "signed_decimal" -> s.value.toDoubleOrNull()?.isFinite() != true; "password" -> s.value.length < 6; else -> false }) }
            if (!invalid) run({
                val payload = buildJsonObject { values.forEach { (f,s) ->
                    if (s.value.isNotBlank() || f.type == "text" || f.type in listOf("choice", "date", "email", "password", "answer", "secret")) when(f.type) {
                        "multi" -> put(f.key,Json.parseToJsonElement(s.value))
                        "integer" -> put(f.key,s.value.toInt())
                        "decimal", "signed_decimal" -> put(f.key,s.value.toDouble())
                        "bool" -> put(f.key,s.value == "true")
                        "password", "answer", "secret" -> put(f.key,s.value)
                        else -> put(f.key,s.value.trim())
                    }
                } }
                onSave(payload)
                dirty=false
                values.filter{it.first.type in listOf("password","answer","secret")}.forEach{it.second.value=""}
            }, { toast(t("Saved successfully")); onSaved() })
        }, Modifier.fillMaxWidth(), busy = act.busy)
    }
}

@Composable
fun AttendanceEditor(employeeId: String) {
    val repo = LocalStaff.current
    val t = tr()
    val statuses = listOf("present","absent","paid_leave","unpaid_leave").map { it to t.label(it) }
    NativeForm("Save attendance",listOf(dateInput("day","Date"),choiceInput("status","Status",statuses,"present"),textInput("note","Notes",required=false)),identity="attendance:$employeeId") { p ->
        repo.command("submit_attendance", buildJsonObject {
            put("day", p["day"]!!)
            put("items", buildJsonArray {
                add(buildJsonObject {
                    put("employee_id", employeeId)
                    put("status", p["status"]!!)
                    put("note", p["note"] ?: JsonPrimitive(""))
                })
            })
        })
    }
    NativeForm("Date range",listOf(dateInput("from","From"),dateInput("to","To"),choiceInput("status","Status",statuses,"present"),boolInput("overwrite","Overwrite existing records"),boolInput("all","All employees")),identity="range:$employeeId") { p ->
        require(p.str("from") <= p.str("to"))
        val targets=if(p.bool("all"))repo.state("employees").rows.filter{it.str("joined_on")<=p.str("to") && (it.strOrNull("ended_on")==null || it.str("ended_on")>=p.str("from"))}.map{it.str("id")} else listOf(employeeId)
        for(target in targets)repo.command("submit_attendance_range",JsonObject(p.filterKeys{it!="all"} + ("employee_id" to JsonPrimitive(target))))
    }
    NativeForm("Clear attendance",listOf(dateInput("day","Date")),identity="clear:$employeeId",submit="Clear") { p -> repo.command("clear_attendance",JsonObject(p + ("employee_id" to JsonPrimitive(employeeId)))) }
}

@Composable
fun PayRunActions(employee: String, cycle: String, kind: String, saved: JsonObject?, data: JsonObject?) {
    val repo = LocalStaff.current
    val t = tr()
    val (act, run) = rememberAction()
    var confirm by rememberSaveable { mutableStateOf(false) }
    var statementForm by rememberSaveable(saved?.str("id")){mutableStateOf(false)}
    val nav=LocalNav.current
    AppCard {
        SectionTitle(repo.name(employee))
        data?.let {
            Info(t("Amount"),money(it.num("amount"),t.arabic))
            if (kind == "payroll" && it.num("missing_days") > 0) Info(t("Not marked"),it.str("missing_days"))
            if (it.num("pending_requests") > 0) Info(t("Employee requests"), it.str("pending_requests"))
        }
        val tracksCommissionAttendance = rows("system_settings").rows.firstOrNull { it.str("key")=="ratings" }?.obj("value")?.get("commission_attendance")?.toString() != "false"
        val ready = data != null && data.str("ends_on") < today().toString() && (kind != "payroll" || (data.str("pay_mode")=="commission" && !tracksCommissionAttendance) || data.num("missing_days") == 0.0) && data.num("pending_requests") == 0.0
        saved?.let { StatusPill(it.str("status"),t.label(it.str("status"))) }
        act.error?.let { ErrorBanner(t.error(it)) }
        if(saved?.str("status") !in listOf("approved","paid")) {
            Check(t("I reviewed this statement"),confirm) { confirm=it }
            Btn(t("Approve"),{ run({ repo.command("approve_statement",buildJsonObject { put("employee_id",employee);put("cycle_id",cycle);put("kind",kind) }) }) { confirm=false } },enabled=confirm && ready,busy=act.busy)
        }
        if(saved?.str("status") in listOf("approved","paid")) {
            val paid=saved?.str("status")=="paid"
            val title=if(paid)"Create settlement" else "Reopen for correction"
            Btn(t(title),{nav.request{statementForm=!statementForm}},kind=BtnKind.Outline)
            if(statementForm && saved!=null) {
                val key=rememberSaveable(saved.str("id"),paid){UUID.randomUUID().toString()}
                NativeForm(title,if(paid) listOf(Input("amount","Amount","signed_decimal",""),dateInput("due_on","Due date"),textInput("reason","Reason")) else listOf(textInput("reason","Correction reason")),identity="statement-change:${saved.str("id")}:$paid",onSaved={statementForm=false}) { p ->
                    if(paid && p.num("amount")==0.0)throw StaffException("INVALID_INPUT")
                    repo.command(if(paid)"create_settlement" else "correct_statement",JsonObject(p+((if(paid)"statement_id" else "id") to JsonPrimitive(saved.str("id")))),key)
                }
            }
        }
        if(saved?.str("status") == "approved" && saved.num("amount") > 0) {
            var key by rememberSaveable(saved.str("id")) { mutableStateOf(UUID.randomUUID().toString()) }
            NativeForm("Mark as received",listOf(choiceInput("method","Payment method",listOf("cash" to "Cash","bank_transfer" to "Bank transfer"),"cash")),identity="receive:${saved.str("id")}") { p ->
                repo.command("mark_received",buildJsonObject { put("statement_ids",buildJsonArray { add(saved["id"]!!) });put("method",p["method"]!!) },key)
            }
        }
    }
}

@Composable
fun SalaryManagementScreen() {
    val repo=LocalStaff.current
    val t=tr()
    val employees=rows("employees").rows
    val profiles=rows("profiles").rows
    val primary=rows("system_settings").rows.firstOrNull{it.str("key")=="primary_admin"}?.str("value")?.trim('"')
    val rules=rows("compensation_rules")
    val cycle=cycleFor(rows("work_cycles").rows)
    var employee by rememberSaveable { mutableStateOf("") }
    PageFrame(t("Salary management"),onRefresh={repo.refreshAll()}) {
        item { Select(t("Employee"),employee,listOf("" to t("Default"))+profiles.filter{it.bool("active") && it.str("id")!=primary}.map{it.str("id") to it.str("full_name")}){employee=it} }
        if(rules.error != null) item { ErrorBanner(t.error(rules.error)) }
        if(rules.loaded && cycle.id != null) item {
            val rule=ruleFor(rules.rows,employee,cycle.start.toString()) ?: rules.rows.filter{it.strOrNull("employee_id")==null && it.str("effective_on")<=cycle.start.toString()}.maxByOrNull{it.str("effective_on")}
            NativeForm(if(employee.isBlank()) "Default" else "Employment",listOf(dateInput("effective_on","Effective from cycle",cycle.start.toString()),decimalInput("base_salary","Base salary",rule?.str("base_salary") ?: "3000"),integerInput("target","Target",rule?.str("target") ?: "80"),decimalInput("reward","Reward per extra merchant",rule?.str("reward") ?: "100"))+(if(employee.isBlank()) listOf(decimalInput("commission","Default commission per approved merchant",rule?.str("commission") ?: "0")) else listOf(textInput("reason","Reason"))),identity="salary:$employee:${rule?.str("id")}") { p ->
                repo.command(if(employee.isBlank()) "save_default_compensation" else "save_employment",if(employee.isBlank()) p else JsonObject(p+("employee_id" to JsonPrimitive(employee))))
            }
        }
        if(employee.isNotBlank() && cycle.id != null) item { PayModeForm(employee,cycle) }
    }
}

@Composable
fun PayModeForm(employee: String,cycle: Cycle) {
    val repo=LocalStaff.current
    val t=tr()
    val statementsState=rows("statements")
    val terms=rows("employee_cycle_terms")
    val rules=rows("compensation_rules")
    if (!statementsState.loaded || !terms.loaded || !rules.loaded) {
        listOf(statementsState,terms,rules).firstOrNull{it.error!=null}?.error?.let{ErrorBanner(t.error(it))} ?: Loading()
        return
    }
    val statements=statementsState.rows
    val rule=terms.rows.firstOrNull{it.str("employee_id")==employee && it.str("cycle_id")==cycle.id} ?: ruleFor(rules.rows,employee,cycle.start.toString())
    val defaults=ruleFor(rules.rows.filter{it.strOrNull("employee_id")==null},employee,cycle.start.toString())
    val locked=statements.any{it.str("employee_id")==employee && it.str("cycle_id")==cycle.id && it.str("status") in listOf("approved","paid")}
    NativeForm("Change pay system",listOf(choiceInput("p_mode","Pay system",listOf("salary" to "Salary","commission" to "Commission"),rule?.strOrNull("pay_mode") ?: "salary"),decimalInput("p_commission","Commission per approved merchant",rule?.strOrNull("commission") ?: defaults?.strOrNull("commission") ?: "0"),choiceInput("p_effective_on","Starts from cycle",(if(locked) emptyList() else listOf(cycle.start.toString() to t("Current cycle")))+listOf(cycle.end.plusDays(1).toString() to t("Next cycle")),cycle.end.plusDays(1).toString()),textInput("p_reason","Reason")),identity="paymode:$employee:${rule}:${locked}") { p -> repo.rpc("set_pay_mode",JsonObject(p+("p_employee" to JsonPrimitive(employee))));repo.refreshAll() }
}

@Composable
fun UserActions(person: JsonObject) {
    val repo=LocalStaff.current
    val me=profile()
    val viewer=LocalViewer.current
    val primary=rows("system_settings").rows.firstOrNull{it.str("key")=="primary_admin"}?.str("value")?.trim('"')
    val id=person.str("id")
    val employmentState=rows("employees")
    if (!employmentState.loaded) { employmentState.error?.let { ErrorBanner(tr().error(it)) } ?: Loading(); return }
    val employment=employmentState.rows.firstOrNull{it.str("id")==id}
    val (act,run)=rememberAction()
    val t=tr()
    if(person.str("role")!="administrator") NativeForm("Employment",listOf(choiceInput("role","Role",listOf("employee" to "Employee","team_leader" to "Sales manager"),person.str("role")),dateInput("joined_on","Joined on",employment?.str("joined_on") ?: today().toString()),dateInput("ended_on","Ended on",employment?.str("ended_on").orEmpty(),false),textInput("title","Job title",employment?.str("title").orEmpty(),false),textInput("reason","Reason")),identity="employment:$id:${employment}") { p ->repo.command("save_employment",JsonObject(p+("employee_id" to JsonPrimitive(id)))) }
    NativeForm("Job title",listOf(textInput("p_title","Job title",person.str("job_title"),false)),identity="job:$id") { p ->require(p.str("p_title").length<=60);repo.rpc("set_job_title",JsonObject(p+("p_user" to JsonPrimitive(id))));repo.refreshAll() }
    if(id!=me?.str("id") && id!=primary) {
        NativeForm("Change password",listOf(Input("password","New password","password")),identity="password:$id") { p ->repo.serverCommand("set_password",JsonObject(p+("id" to JsonPrimitive(id)))) }
        AppCard {
            var confirmed by rememberSaveable(id) { mutableStateOf(false) }
            Check(t("Confirm account change"),confirmed){confirmed=it}
            act.error?.let{ErrorBanner(t.error(it))}
            Btn(t(if(person.bool("active")) "Disable account" else "Enable account"),{run({repo.command("set_user_active",buildJsonObject{put("id",id);put("active",!person.bool("active"))})}) {confirmed=false}},enabled=confirmed,busy=act.busy,kind=BtnKind.Danger)
            if(me?.str("role")==Roles.ADMIN && Roles.isAdmin(person.str("role")) && (viewer.isPrimary || rows("system_settings").rows.firstOrNull{it.str("key")=="primary_admin"}?.str("value")?.trim('"')!=id)) Btn(t("Reset authenticator"),{run({repo.serverCommand("mfa_admin_reset",buildJsonObject{put("id",id)})}) {confirmed=false}},enabled=confirmed,busy=act.busy)
        }
    }
    NotificationPreferences(id,person.str("role"))
}

@Composable
fun CreateUserForm(users: Boolean, onSaved: () -> Unit = {}) {
    val repo=LocalStaff.current
    NativeForm("Create account",listOf(textInput("full_name","Full name"),Input("email","Email","email"),Input("password","Initial password","password"),choiceInput("role","Role",listOf("employee" to "Employee","team_leader" to "Sales manager")+(if(users) listOf("administrator" to "Administrator") else emptyList()),"employee"),dateInput("joined_on","Joined on")),onSaved=onSaved) { p ->repo.serverCommand("create_user",p) }
}

@Composable
fun TeamsScreen() {
    val repo=LocalStaff.current
    val t=tr()
    val teams=rows("teams")
    val memberships=rows("team_memberships").rows
    val people=rows("profiles").rows
    var selected by rememberSaveable{mutableStateOf("")}
    PageFrame(t("Teams"),onRefresh={repo.refreshAll()}) {
        item { Select(t("Teams"),selected,listOf("" to t("Add team"))+teams.rows.map{it.str("id") to it.str("name")}){selected=it} }
        item {
            val saved=teams.rows.firstOrNull{it.str("id")==selected}
            NativeForm("Teams",listOf(textInput("name","Arabic name",saved?.str("name").orEmpty()),textInput("name_en","English name",saved?.str("name_en").orEmpty()),choiceInput("leader_id","Sales manager",people.filter{Roles.isAdmin(it.str("role")) && it.bool("active")}.map{it.str("id") to it.str("full_name")},saved?.str("leader_id").orEmpty())),identity="team:$selected") { p ->repo.command("save_team",if(selected.isBlank())p else JsonObject(p+("id" to JsonPrimitive(selected)))) }
        }
        item { NativeForm("Assign team",listOf(choiceInput("employee_id","Employee",people.filter{it.bool("active")}.map{it.str("id") to it.str("full_name")}),choiceInput("team_id","Teams",listOf("" to t("No team"))+teams.rows.filter{!it.bool("archived")}.map{it.str("id") to it.str("name")},required=false),dateInput("started_on","Effective on"))) {repo.command("assign_team",it)} }
        items(memberships.size) { i ->val m=memberships[i];AppCard{Info(repo.name(m.str("employee_id")),teams.rows.firstOrNull{it.str("id")==m.str("team_id")}?.str("name").orEmpty());Info(t("Effective on"),day(m.str("started_on"),t.arabic));m.strOrNull("ended_on")?.let{Info(t("Ended on"),day(it,t.arabic))}} }
    }
}

@Composable
fun FinanceManagementScreen(table: String) {
    val repo=LocalStaff.current
    val t=tr()
    val data=rows(table)
    val lookup=rows("lookup_values").rows.filter{it.str("kind")=="expense_category" && it.bool("active")}.map{it.str("name") to it.str("name")}
    val (act,run)=rememberAction()
    var selected by rememberSaveable(table){mutableStateOf("")}
    val context=androidx.compose.ui.platform.LocalContext.current
    var receiptUri by rememberSaveable { mutableStateOf<String?>(null) }
    var receiptPath by rememberSaveable { mutableStateOf<String?>(null) }
    val receiptPicker=androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null){runCatching{context.contentResolver.takePersistableUriPermission(uri,android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)};receiptUri=uri.toString();receiptPath=null}
    }
    PageFrame(t(when(table){"expenses"->"Expenses";"subscriptions"->"Subscriptions";else->"Finance"}),onRefresh={repo.refreshAll()}) {
        if(table=="expenses") item{Btn(t("Upload receipt"),{receiptPicker.launch(arrayOf("image/jpeg","image/png","image/webp","application/pdf"))},kind=BtnKind.Outline)}
        if(table!="financial_obligations") item {
            NativeForm(if(table=="expenses")"Add expense" else "Add subscription",listOf(textInput("name","Name"),choiceInput("category","Category",lookup,if(table=="expenses")"Operating expenses" else "Other"),decimalInput("amount","Amount",""))+
                (if(table=="expenses")listOf(dateInput("due_on","Due date")) else listOf(textInput("provider","Provider"),dateInput("starts_on","Starts on"),dateInput("renews_on","Renews on"),integerInput("interval_months","Every (months)","1"),integerInput("reminder_days","Reminder (days)","7"),boolInput("auto_renew","Auto renewal")))+listOf(textInput("note","Notes",required=false))) {p->
                if(p.num("amount")<=0 || (table=="subscriptions" && (p.num("interval_months") !in 1.0..120.0 || p.num("reminder_days") !in 0.0..365.0)))throw StaffException("INVALID_INPUT")
                if(table=="expenses" && receiptUri!=null && receiptPath==null){
                    val uri=android.net.Uri.parse(receiptUri)
                    val mime=context.contentResolver.getType(uri) ?: ""
                    val extension=mapOf("image/jpeg" to "jpg","image/png" to "png","image/webp" to "webp","application/pdf" to "pdf")[mime] ?: throw StaffException("INVALID_INPUT")
                    val path="${UUID.randomUUID()}/receipt.$extension"
                    val bytes=kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO){context.contentResolver.openInputStream(uri)?.use{it.readBounded(10485760)} ?: throw StaffException("INVALID_INPUT")}
                    if(bytes.size>10485760)throw StaffException("INVALID_INPUT")
                    repo.client.upload("receipts",path,bytes,mime,false);receiptPath=path
                }
                repo.command(if(table=="expenses")"save_expense" else "save_subscription",JsonObject(p+buildJsonObject{put("currency","EGP");receiptPath?.let{put("receipt_path",it)}}))
                receiptUri=null;receiptPath=null
            }
        }
        act.error?.let{item{ErrorBanner(t.error(it))}}
        items(data.rows.size) { i ->
            val row=data.rows[i]
            val id=row.str("id")
            AppCard(onClick={selected=if(selected==id)"" else id}) {
                SectionTitle(row.strOrNull("name") ?: t(row.str("label")))
                Info(t("Amount"),money(row.num("amount"),t.arabic,row.strOrNull("currency") ?: "EGP"))
                Info(t("Due date"),day(row.strOrNull("due_on") ?: row.strOrNull("renews_on"),t.arabic))
                if(selected==id && table=="subscriptions") {
                    Btn(t(if(row.bool("active"))"Cancel" else "Restore"),{run({repo.command("set_subscription_active",buildJsonObject{put("id",id);put("active",!row.bool("active"))})},null)},busy=act.busy,kind=BtnKind.Outline)
                    val next=runCatching{LocalDate.parse(row.str("renews_on")).plusMonths(row.num("interval_months").toLong()).toString()}.getOrDefault(today().toString())
                    val key=rememberSaveable(id,row.str("renews_on")){UUID.randomUUID().toString()}
                    NativeForm("Renew subscription",listOf(dateInput("paid_on","Paid on"),textInput("method","Payment method",required=false),textInput("reference","Reference",required=false),decimalInput("amount","Renewal payment amount",row.str("amount")),dateInput("next_renews_on","Next renewal date",next),decimalInput("next_amount","Next renewal amount",row.str("amount"))),identity="renew:$id:${row.str("renews_on")}") {p->repo.command("renew_subscription",JsonObject(p+mapOf("id" to JsonPrimitive(id),"expected_due_on" to row["renews_on"]!!)),key)}
                    NativeForm("Change renewal",listOf(decimalInput("amount","Next renewal amount",row.str("amount")),dateInput("renews_on","Next renewal date",row.str("renews_on"))),identity="schedule:$id:${row.str("renews_on")}") {p->repo.command("update_subscription_schedule",JsonObject(p+mapOf("id" to JsonPrimitive(id),"expected_due_on" to row["renews_on"]!!)))}
                }
                if(selected==id && table=="financial_obligations" && !row.bool("voided") && row.str("status")!="paid") {
                    val key=rememberSaveable(id){UUID.randomUUID().toString()}
                    NativeForm("Record payment",listOf(dateInput("paid_on","Paid on"),textInput("method","Payment method",required=false),textInput("reference","Reference",required=false)),identity="payment:$id") {p->repo.command("record_payment",JsonObject(p+("obligation_id" to JsonPrimitive(id))),key)}
                }
            }
        }
    }
}

val employeeNotificationEvents = listOf("Your earnings have been approved","Your payment has been recorded","Your request has been approved","Your request was declined","An appointment needs your outcome","A merchant eligibility decision was updated")
val adminNotificationEvents = listOf("A new request needs your review","A payment is due","Review today’s unmarked attendance","The work cycle ends soon","Salaries were fixed automatically","Target rewards were fixed automatically","Salaries are not fixed for payment yet","Automatic fixing failed")

@Composable
fun NotificationPreferences(user: String, role: String) {
    val repo=LocalStaff.current
    val t=tr()
    var reload by remember{mutableIntStateOf(0)}
    var error by remember{mutableStateOf<String?>(null)}
    val saved by produceState<List<JsonObject>?>(null,user,reload) { value=null; try{value=repo.client.select("notification_preferences","user_id=eq.$user")}catch(e:Exception){error=(e as? StaffException)?.code ?: "REQUEST_FAILED"} }
    val events=if(role==Roles.LEADER) employeeNotificationEvents+adminNotificationEvents else if(role==Roles.ADMIN) adminNotificationEvents else employeeNotificationEvents
    if(saved==null){error?.let{ErrorBanner(t.error(it),onRetry={error=null;reload++},retryLabel=t("Retry"))} ?: Loading();return}
    NativeForm("Notifications",events.flatMap{event->listOf("email","whatsapp","sms").map{channel->choiceInput("$event|$channel",t(event)+" / "+t(channel),listOf("null" to "Default","true" to "Enabled","false" to "Disabled"),saved!!.firstOrNull{it.str("event")==event && it.str("channel")==channel}?.str("enabled") ?: "null")}},identity="preferences:$user:$reload") { p ->
        val prefs=buildJsonObject{events.forEach{event->put(event,buildJsonObject{listOf("email","whatsapp","sms").forEach{channel->val v=p.str("$event|$channel");put(channel,if(v=="null")JsonNull else JsonPrimitive(v=="true"))}})}}
        repo.rpc("save_notification_preferences",buildJsonObject{put("p_user",user);put("p_prefs",prefs)});reload++
    }
}

@Composable
fun UsersScreen() {
    val t=tr()
    val repo=LocalStaff.current
    val people=rows("profiles")
    var chosen by rememberSaveable{mutableStateOf("")}
    PageFrame(t("Users"),onRefresh={repo.refreshAll()}){
        item{CreateUserForm(true)}
        item{Select(t("Users"),chosen,people.rows.map{it.str("id") to it.str("full_name")}){chosen=it}}
        people.rows.firstOrNull{it.str("id")==chosen}?.let{p->item{UserActions(p)}}
    }
}

@Composable
fun MerchantActions(business: JsonObject) {
    val repo=LocalStaff.current
    val t=tr()
    val id=business.str("id")
    if(repo.isAdmin) NativeForm("Move to employee",listOf(choiceInput("to_id","Move to",directory().filter{it["active"]?.toString()!="false"}.map{it.str("id") to it.str("full_name")}),choiceInput("appointment_action","Appointment handling",listOf("reassign" to "Reassign appointments","cancel" to "Cancel appointments"),"reassign")),identity="transfer:$id") {p->repo.command("admin_transfer",JsonObject(p+("business_ids" to buildJsonArray{add(JsonPrimitive(id))})))}
    if(business.str("kind")=="shipping") {
        val offers=rows("shipping_offers").rows.filter{it.str("business_id")==id}
        val coverage=rows("shipping_coverage").rows.filter{it.str("business_id")==id}
        AppCard{SectionTitle(t("Coverage"));coverage.forEach{c->Info(t(c.str("governorate")),money(c.num("price"),t.arabic))}}
        NativeForm("Add offer",listOf(decimalInput("price","Price",""),integerInput("min_orders","Minimum orders"),Input("governorates","Coverage","multi","[]",false,GOVERNORATES.map{it to it}),dateInput("effective_on","Effective on"),dateInput("expires_on","Expires on","",false),textInput("notes","Notes",required=false)),identity="offer:$id") {p->repo.command("add_shipping_offer",JsonObject(p+("business_id" to JsonPrimitive(id))))}
        offers.forEach{o->AppCard{Info(t("Price"),money(o.num("price"),t.arabic));Info(t("Minimum orders"),o.str("min_orders"));Info(t("Effective on"),day(o.str("effective_on"),t.arabic));Info(t("Notes"),o.str("notes"))}}
    }
    if(business.str("kind")=="packaging") {
        val lookup=rows("lookup_values").rows
        val products=rows("packaging_products").rows.filter{it.str("business_id")==id}
        val prices=rows("packaging_prices").rows
        fun opts(kind:String)=lookup.filter{it.str("kind")==kind && it.bool("active")}.map{it.str("name") to it.str("name")}
        NativeForm("Add product",listOf(textInput("name","Name"),choiceInput("product_type","Product type",opts("product_type")),choiceInput("unit","Unit",opts("unit")),textInput("material","Material",required=false),textInput("dimensions","Dimensions",required=false),decimalInput("units_per_pack","Units per pack / roll length","1"),decimalInput("price","Price",""),integerInput("min_quantity","Minimum quantity","1"),boolInput("custom_printing","Custom printing"),textInput("notes","Notes",required=false)),identity="product:$id") {p->repo.command("add_packaging_product",JsonObject(p+mapOf("business_id" to JsonPrimitive(id),"effective_on" to JsonPrimitive(today().toString()))))}
        products.forEach{product->AppCard{
            SectionTitle(product.str("name"))
            prices.filter{it.str("product_id")==product.str("id")}.sortedByDescending{it.str("effective_on")}.forEach{price->Info(day(price.str("effective_on"),t.arabic),money(price.num("price"),t.arabic))}
            NativeForm("Add price",listOf(decimalInput("price","Price",""),integerInput("min_quantity","Minimum quantity","1"),dateInput("effective_on","Effective on")),identity="price:${product.str("id")}") {p->repo.command("add_packaging_price",JsonObject(p+("product_id" to product["id"]!!)))}
        }}
    }
}

@Composable
fun DuplicateReviews() {
    val repo=LocalStaff.current
    val t=tr()
    val reviews=rows("duplicate_reviews").rows
    val (act,run)=rememberAction()
    reviews.forEach{r->AppCard{
        SectionTitle(r.obj("candidate")?.str("name").orEmpty())
        Info(t("Reason"),r.str("reason"));StatusPill(r.str("status"),t.label(r.str("status")))
        if(repo.isAdmin && r.str("status")=="pending") Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            listOf(true,false).forEach{approve->Btn(t(if(approve)"Approve" else "Reject"),{run({repo.command("review_duplicate",buildJsonObject{put("id",r.str("id"));put("approve",approve)})},null)},busy=act.busy,kind=BtnKind.Outline)}
        }
        act.error?.let{ErrorBanner(t.error(it))}
    }}
}

/** Bonus and deduction fields are the portal AdjustmentForm contract. */
@Composable
fun AdjustmentEditor(employee: String) {
    val repo=LocalStaff.current
    val t=tr()
    val nav=LocalNav.current
    var open by rememberSaveable(employee){mutableStateOf(false)}
    Btn(t("Bonus or deduction"),{nav.request{open=!open}},kind=BtnKind.Outline)
    if(open) NativeForm("Bonus or deduction",listOf(choiceInput("kind","Type",listOf("bonus" to "Bonus","penalty" to "Deduction"),"bonus"),decimalInput("amount","Amount",""),dateInput("effective_on","Effective date"),textInput("reason","Reason")),identity="adjustment:$employee",onSaved={open=false}) { p ->
        if(p.num("amount")<=0)throw StaffException("INVALID_INPUT")
        repo.command("submit_adjustment",JsonObject(p+("employee_id" to JsonPrimitive(employee))))
    }
}
