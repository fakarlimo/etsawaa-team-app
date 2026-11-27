package com.etsawaa.mail.ui.staff

import androidx.compose.runtime.*
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.kit.*
import kotlinx.serialization.json.*

@Composable
fun MessagingSettings() {
    val repo=LocalStaff.current
    val t=tr()
    val owner=profile()?.str("role")==Roles.ADMIN
    val senders=rows("wa_senders").rows
    var refresh by remember{mutableIntStateOf(0)}
    var failure by remember{mutableStateOf<String?>(null)}
    val status by produceState<JsonObject?>(null,refresh){try{value=repo.serverCommand("messaging_status");failure=null}catch(e:Exception){failure=(e as? StaffException)?.code ?: "REQUEST_FAILED"}}
    val (act,run)=rememberAction()
    AppCard {
        SectionTitle(t("Rasvio connection"))
        failure?.let{ErrorBanner(t.error(it),onRetry={refresh++},retryLabel=t("Retry"))}
        status?.let{s->
            Info(t("Status"),t(if(s.bool("connected"))"Connected" else "Setup required"))
            Info(t("Webhook"),t(if(s.bool("webhook_configured"))"Enabled" else "Setup required"))
            s.strOrNull("webhook_url")?.let{androidx.compose.foundation.text.selection.SelectionContainer{T(it)}}
            s.obj("balance")?.let{balance->listOf("whatsapp","sms").forEach{channel->balance.obj(channel)?.let{item->Info(t(channel),if(item.bool("unlimited"))t("Unlimited") else item.str("remaining"))}}}
            (s["sessions"] as? JsonArray)?.forEach{value->val session=value.jsonObject;Info(session.str("label").ifBlank{session.str("session_id")},t.label(session.str("status")))}
            if(s.bool("connected")) listOf("whatsapp" to "Send a WhatsApp test to me","sms" to "Send an SMS test to me").forEach{(channel,label)->Btn(t(label),{run({repo.serverCommand("messaging_test",buildJsonObject{put("channel",channel)})},null)},busy=act.busy,kind=BtnKind.Outline)}
        }
        act.error?.let{ErrorBanner(t.error(it))}
    }
    if(owner){
        NativeForm("Rasvio connection",listOf(Input("api_key","API key","secret")),identity="messaging-key",onSaved={refresh++}) {repo.serverCommand("set_messaging_key",it)}
        NativeForm("Webhook",listOf(Input("api_key","Webhook secret","secret")),identity="messaging-webhook",onSaved={refresh++}) {p->repo.serverCommand("set_messaging_key",JsonObject(p+("name" to JsonPrimitive("rasvio_webhook_secret"))))}
        NativeForm("Add number",listOf(textInput("label","Name"),textInput("session_id","Session ID")),onSaved={refresh++}) {repo.serverCommand("wa_sender_add",it)}
    }
    senders.forEach{sender->AppCard{
        SectionTitle(sender.str("label").ifBlank{sender.str("session_id")})
        Info(t("Status"),t.label(sender.str("status")))
        if(owner){
            if(sender.bool("is_active") && !sender.bool("is_default"))Btn(t("Make default"),{run({repo.serverCommand("wa_sender_default",buildJsonObject{put("id",sender.str("id"))})},null)},busy=act.busy,kind=BtnKind.Outline)
            Btn(t(if(sender.bool("is_active"))"Stop" else "Activate"),{run({repo.serverCommand("wa_sender_active",buildJsonObject{put("id",sender.str("id"));put("active",!sender.bool("is_active"))})},null)},busy=act.busy,kind=BtnKind.Outline)
            var confirm by remember(sender.str("id")){mutableStateOf(false)}
            Check(t("Remove number"),confirm){confirm=it}
            Btn(t("Remove"),{run({repo.serverCommand("wa_sender_remove",buildJsonObject{put("id",sender.str("id"))})}){confirm=false}},enabled=confirm,busy=act.busy,kind=BtnKind.Danger)
        }
    }}
}
