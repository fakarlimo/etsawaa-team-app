package com.etsawaa.mail.ui.staff

import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.app.*
import com.etsawaa.mail.ui.kit.*
import kotlinx.serialization.json.*

/** TargetReview from the website, with the same business-id based actions. */
@Composable
fun CreditReviewScreen(cycleId: String?) {
    val repo=LocalStaff.current
    val nav=LocalNav.current
    val t=tr()
    val credits=rows("target_credits")
    val business=rows("business_records").rows
    directory()
    val mine=credits.rows.filter{it.str("cycle_id")==cycleId}
    val waiting=mine.filter{!it.bool("excluded") && it.strOrNull("reviewed_at")==null && !it.bool("settled")}
    var all by rememberSaveable(cycleId){mutableStateOf(false)}
    var picked by rememberSaveable(cycleId){mutableStateOf(emptyList<String>())}
    var exclude by rememberSaveable(cycleId){mutableStateOf<String?>(null)}
    val (act,run)=rememberAction()
    val shown=if(all)mine else waiting
    fun accept(ids: List<String>) {
        if(ids.isNotEmpty())run({
            repo.command("review_credits",buildJsonObject{put("business_ids",JsonArray(ids.map{JsonPrimitive(it)}))})
        }) {picked=emptyList()}
    }
    PageFrame(t("Review merchants"),onRefresh={repo.refreshAll()}) {
        item {
            Check(t("Show all"),all){nav.request{all=it;exclude=null}}
            Btn(t("Accept selected ({{count}})","count" to picked.size),{accept(waiting.map{it.str("business_id")}.filter{it in picked})},enabled=picked.any{id->waiting.any{it.str("business_id")==id}},busy=act.busy)
            Btn(t("Accept all waiting"),{accept(waiting.map{it.str("business_id")})},enabled=waiting.isNotEmpty(),busy=act.busy,kind=BtnKind.Outline)
            act.error?.let{ErrorBanner(t.error(it))}
            credits.error?.let{ErrorBanner(t.error(it))}
        }
        if(!credits.loaded)item{Loading()}
        else if(shown.isEmpty())item{EmptyState(t("No results"),icon=AppIcons.Shield)}
        items(shown.size){i->
            val c=shown[i]
            val id=c.str("business_id")
            val b=business.firstOrNull{it.str("id")==id}
            AppCard {
                SectionTitle(b?.str("name").orEmpty())
                Info(t("Employee"),repo.name(c.str("employee_id")))
                b?.strOrNull("first_onboarded_on")?.let{Info(t("Onboarded on"),day(it,t.arabic))}
                c.strOrNull("exclusion_reason")?.let{Info(t("Reason"),it)}
                Btn(t("View details"),{nav.open(Page.MERCHANT,id)},kind=BtnKind.Ghost)
                Info(t("Status"),t(if(c.bool("excluded"))"Excluded" else if(c in waiting)"Pending" else "Accepted"))
                if(c in waiting)Check(t("Select"),id in picked){on->if(!act.busy)picked=if(on)(picked+id).distinct() else picked-id}
                if(c.bool("excluded") && !c.bool("settled"))Btn(t("Reinstate"),{run({repo.command("exclude_credit",buildJsonObject{put("business_id",id);put("excluded",false);put("reason",t("Reinstated"))})},null)},busy=act.busy,kind=BtnKind.Outline)
                else if(!c.bool("excluded") && !c.bool("settled")) {
                    Btn(t("Exclude merchant"),{nav.request{exclude=if(exclude==id)null else id}},busy=act.busy,kind=BtnKind.Outline)
                    if(exclude==id)NativeForm("Exclude merchant",listOf(textInput("reason","Reason")),identity="exclude:$id",submit="Exclude",onSaved={exclude=null}){p->repo.command("exclude_credit",JsonObject(p+mapOf("business_id" to JsonPrimitive(id),"excluded" to JsonPrimitive(true))))}
                }
            }
        }
    }
}
