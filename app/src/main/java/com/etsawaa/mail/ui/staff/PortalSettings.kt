package com.etsawaa.mail.ui.staff

import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.*
import kotlinx.serialization.json.*

@Composable
fun PortalSettingsScreen() {
    val repo=LocalStaff.current
    val nav=com.etsawaa.mail.ui.app.LocalNav.current
    val t=tr()
    val settings=rows("system_settings")
    val lookups=rows("lookup_values").rows
    val jobs=rows("job_queue")
    val cycles=rows("work_cycles").rows
    var tab by rememberSaveable{mutableStateOf("General")}
    val (act,run)=rememberAction()
    val tabs=listOf("General","Salary rules","Reference data","Duplicate detection","Work cycles","Import","Messages and notifications","System health")
    fun value(key:String)=settings.rows.firstOrNull{it.str("key")==key}?.obj("value") ?: JsonObject(emptyMap())
    suspend fun save(key:String,v:JsonObject){repo.command("save_setting",buildJsonObject{put("key",key);put("value",v)})}
    PageFrame(t("Settings"),onRefresh={repo.refreshAll()}) {
        item{ChipRow(tabs.map{it to t(it)},tab,{next->nav.request{tab=next}})}
        if(!settings.loaded){item{settings.error?.let{ErrorBanner(t.error(it))} ?: Loading()};return@PageFrame}
        when(tab){
            "Import"->item{ImportRecords()}
            "General"->item{val v=value("general");NativeForm("General",listOf(textInput("name","Company name",v.str("name")),choiceInput("currency","Currency",listOf("EGP" to "EGP"),"EGP"),choiceInput("timezone","Time",listOf("Africa/Cairo" to "Africa/Cairo"),"Africa/Cairo")),identity="general:${v}"){save("general",it)}}
            "Salary rules"->item{DefaultSalaryRules();RatingSettingsForm(value("ratings"))}
            "Reference data"->{
                item{NativeForm("Add value",listOf(choiceInput("kind","Type",listOf("source","category","platform","product_type","unit","expense_category").map{it to t.label(it)},"source"),textInput("name","Name"),textInput("name_ar","Arabic name",required=false))){repo.command("save_lookup",it)}}
                items(lookups.size){i->val l=lookups[i];AppCard{SectionTitle(l.str("name_ar").ifBlank{l.str("name")});Info(t("Type"),t.label(l.str("kind")));Btn(t(if(l.bool("active"))"Archive" else "Restore"),{run({repo.command("save_lookup",buildJsonObject{put("kind",l.str("kind"));put("name",l.str("name"));put("name_ar",l.str("name_ar"));put("active",!l.bool("active"))})},null)},busy=act.busy,kind=BtnKind.Outline)}}
            }
            "Duplicate detection"->item{val v=value("duplicates");NativeForm("Duplicate detection",listOf(decimalInput("threshold","Similarity threshold",v.strOrNull("threshold") ?: "0.8"),decimalInput("name_weight","Name weight",v.strOrNull("name_weight") ?: "0.4"),decimalInput("phone_weight","Phone weight",v.strOrNull("phone_weight") ?: "0.3"),decimalInput("link_weight","Link weight",v.strOrNull("link_weight") ?: "0.2"),decimalInput("location_weight","Location weight",v.strOrNull("location_weight") ?: "0.1")),identity="duplicates:$v"){p->if(p.num("threshold") !in 0.5..1.0 || kotlin.math.abs(listOf("name_weight","phone_weight","link_weight","location_weight").sumOf{p.num(it)}-1)>0.0001)throw StaffException("INVALID_INPUT");save("duplicates",p)}}
            "Work cycles"->{
                item{val v=value("cycles");NativeForm("Work cycles",listOf(integerInput("start_day","Cycle start day",v.strOrNull("start_day") ?: "26"),integerInput("salary_day","Salary payment day",v.strOrNull("salary_day") ?: "1"),integerInput("incentive_day","Incentive payment day",v.strOrNull("incentive_day") ?: "5")),identity="cycles:$v"){p->if(p.values.any{it.jsonPrimitive.int !in 1..28})throw StaffException("INVALID_INPUT");save("cycles",p)}}
                item{NativeForm("Create",listOf(dateInput("day","Date"))){repo.command("ensure_cycle",it);repo.load("work_cycles")}}
                items(cycles.size){i->AppCard{Info(t("Work cycles"),cycleText(cycles[i].toCycle(),t.arabic));Info(t("Salary payment day"),day(cycles[i].str("salary_due_on"),t.arabic));Info(t("Incentive payment day"),day(cycles[i].str("incentive_due_on"),t.arabic))}}
            }
            "Messages and notifications"->item{MessagingSettings();val v=value("notification_channels");NativeForm("Messages and notifications",(employeeNotificationEvents+adminNotificationEvents).flatMap{event->listOf("email","whatsapp","sms").map{channel->boolInput("$event|$channel",t(event)+" / "+t(channel),v.obj(event)?.get(channel)?.jsonPrimitive?.booleanOrNull ?: (channel=="email"))}},identity="channels:$v"){p->val payload=buildJsonObject{(employeeNotificationEvents+adminNotificationEvents).forEach{event->put(event,buildJsonObject{listOf("email","whatsapp","sms").forEach{channel->put(channel,p["$event|$channel"] ?: JsonPrimitive(false))}})}};save("notification_channels",payload)}}
            "System health"->{
                item{SystemHealth()}
                items(jobs.rows.filter{it.str("status")=="failed"}.size){i->val job=jobs.rows.filter{it.str("status")=="failed"}[i];AppCard{Info(t("Type"),t.label(job.str("kind")));Info(t("Delivery attempts"),job.str("attempts"));Btn(t("Retry delivery"),{run({repo.command("retry_job",buildJsonObject{put("id",job.str("id"))})},null)},busy=act.busy)}}
            }
        }
        act.error?.let{item{ErrorBanner(t.error(it))}}
    }
}

@Composable
private fun SystemHealth(){
    val repo=LocalStaff.current
    val t=tr()
    var error by remember{mutableStateOf<String?>(null)}
    val health by produceState<JsonObject?>(null){try{value=repo.serverCommand("health")}catch(e:Exception){error=(e as? StaffException)?.code ?: "REQUEST_FAILED"}}
    AppCard{SectionTitle(t("System health"));error?.let{ErrorBanner(t.error(it))};health?.let{Info(t("Email configured"),t(if(it.bool("mail_configured"))"Enabled" else "Setup required"));Info(t("Scheduled jobs"),t(if(it.bool("cron_enabled"))"Enabled" else "Setup required"))}}
}

@Composable
fun RatingSettingsForm(saved: JsonObject) {
    val repo=LocalStaff.current
    val t=tr()
    val (act,run)=rememberAction()
    val initialBands=(saved["bands"] as? JsonArray)?.map{it.jsonObject}.orEmpty()
    val bands=rememberSaveable(saved.toString(),saver=androidx.compose.runtime.saveable.listSaver<androidx.compose.runtime.snapshots.SnapshotStateList<JsonObject>,String>(
        save={list->list.map{it.toString()}},
        restore={list->mutableStateListOf<JsonObject>().apply{addAll(list.map{Json.parseToJsonElement(it).jsonObject})}}
    )){mutableStateListOf<JsonObject>().apply{addAll(initialBands)}}
    var normal by rememberSaveable(saved.toString()){mutableStateOf(saved.strOrNull("normal_max") ?: "5")}
    var over by rememberSaveable(saved.toString()){mutableStateOf(saved.strOrNull("over_max") ?: "10")}
    var show by rememberSaveable(saved.toString()){mutableStateOf(saved["show_over_100"]?.jsonPrimitive?.booleanOrNull ?: true)}
    var attendance by rememberSaveable(saved.toString()){mutableStateOf(saved["commission_attendance"]?.jsonPrimitive?.booleanOrNull ?: true)}
    var rated by rememberSaveable(saved.toString()){mutableStateOf(saved["commission_rated"]?.jsonPrimitive?.booleanOrNull ?: true)}
    var dirty by rememberSaveable(saved.toString()){mutableStateOf(false)}
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(dirty,act.busy){
        bands.clear();bands.addAll(initialBands)
        normal=saved.strOrNull("normal_max") ?: "5";over=saved.strOrNull("over_max") ?: "10"
        show=saved["show_over_100"]?.jsonPrimitive?.booleanOrNull ?: true
        attendance=saved["commission_attendance"]?.jsonPrimitive?.booleanOrNull ?: true
        rated=saved["commission_rated"]?.jsonPrimitive?.booleanOrNull ?: true
        dirty=false
    }
    AppCard{
        SectionTitle(t("Daily rating rules"))
        Field(normal,{if(!act.busy){dirty=true;normal=it}},t("Full score for a normal day"));Field(over,{if(!act.busy){dirty=true;over=it}},t("Highest score above target"))
        bands.toList().forEachIndexed{i,b->
            Field(b.str("min"),{v->if(!act.busy){dirty=true;bands[i]=JsonObject(b+("min" to JsonPrimitive(v)))}},t("Minimum cycle rating"))
            Select(t("Result"),b.str("outcome"),listOf("none" to t("No deduction"),"penalty" to t("Salary deduction"),"commission" to t("Suggested: move to commission"))){v->if(!act.busy){dirty=true;bands[i]=JsonObject(b+("outcome" to JsonPrimitive(v)))}}
            if(b.str("outcome")=="penalty")Field(b.str("amount"),{v->if(!act.busy){dirty=true;bands[i]=JsonObject(b+("amount" to JsonPrimitive(v)))}},t("Amount"))
            Btn(t("Remove band"),{if(!act.busy){dirty=true;bands.removeAt(i)}},kind=BtnKind.Ghost)
        }
        Btn(t("Add band"),{if(!act.busy){dirty=true;bands.add(buildJsonObject{put("min",0);put("outcome","none")})}},kind=BtnKind.Outline)
        Check(t("Show the real number"),show){if(!act.busy){dirty=true;show=it}};Check(t("Commission employees record attendance"),attendance){if(!act.busy){dirty=true;attendance=it}};Check(t("Commission employees are rated daily"),rated){if(!act.busy){dirty=true;rated=it}}
        act.error?.let{ErrorBanner(t.error(it))}
        Btn(t("Save"),{run({
            val n=normal.toIntOrNull() ?: 0;val o=over.toIntOrNull() ?: 0
            if(n !in 1..20 || o !in n..50 || bands.isEmpty())throw StaffException("INVALID_INPUT")
            var previous=201.0
            val parsed=JsonArray(bands.map{b->val min=b.str("min").toDoubleOrNull() ?: -1.0;val amount=b.str("amount").toDoubleOrNull();if(!min.isFinite() || min !in 0.0..200.0 || min>=previous || (b.str("outcome")=="penalty" && (amount==null || !amount.isFinite() || amount<=0)))throw StaffException("INVALID_INPUT");previous=min;buildJsonObject{put("min",min);put("outcome",b.str("outcome"));if(b.str("outcome")=="penalty")put("amount",amount!!)}})
            if(previous!=0.0)throw StaffException("INVALID_INPUT")
            repo.rpc("save_rating_settings",buildJsonObject{put("p",buildJsonObject{put("enabled_from",saved.strOrNull("enabled_from") ?: "2026-11-26");put("normal_max",n);put("over_max",o);put("show_over_100",show);put("commission_attendance",attendance);put("commission_rated",rated);put("bands",parsed)})});dirty=false;repo.refreshAll()
        },null)},busy=act.busy)
    }
}

@Composable
private fun DefaultSalaryRules() {
    val repo=LocalStaff.current
    val rules=rows("compensation_rules")
    val cycle=cycleFor(rows("work_cycles").rows)
    if(!rules.loaded || cycle.id==null){Loading();return}
    val rule=rules.rows.filter{it.strOrNull("employee_id")==null}.maxByOrNull{it.str("effective_on")}
    NativeForm("Salary rules",listOf(dateInput("effective_on","Effective from cycle",cycle.start.toString()),decimalInput("base_salary","Base salary",rule?.str("base_salary") ?: "3000"),integerInput("target","Target",rule?.str("target") ?: "80"),decimalInput("reward","Reward per extra merchant",rule?.str("reward") ?: "100"),decimalInput("commission","Default commission per approved merchant",rule?.str("commission") ?: "0")),identity="default-salary:${rule?.str("id")}"){repo.command("save_default_compensation",it)}
}
