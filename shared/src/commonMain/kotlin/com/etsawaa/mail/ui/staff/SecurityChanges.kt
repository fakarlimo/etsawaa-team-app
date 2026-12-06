package com.etsawaa.mail.ui.staff

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.app.OtpBoxes
import com.etsawaa.mail.ui.kit.*
import kotlinx.coroutines.delay
import kotlinx.serialization.json.*

/** The same email proof and purpose values used by the website's EmailChallenge. */
@Composable
fun SecurityChanges() {
    val repo=LocalStaff.current
    val t=tr()
    if(!repo.isAdmin)return
    var purpose by rememberSaveable { mutableStateOf("") }
    var stage by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    var until by rememberSaveable { mutableLongStateOf(0L) }
    var now by remember{mutableLongStateOf(Clock.System.now().toEpochMilliseconds())}
    var code by remember{mutableStateOf("")}
    var enrollment by remember{mutableStateOf<TotpEnrollment?>(null)}
    val (act,run)=rememberAction()
    LaunchedEffect(until){while(Clock.System.now().toEpochMilliseconds()<until){now=Clock.System.now().toEpochMilliseconds();delay(1000)};now=Clock.System.now().toEpochMilliseconds()}
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(stage.isNotBlank(), act.busy || stage in listOf("setup","question")) { stage="";code="";enrollment=null }
    AppCard {
        if(stage.isBlank()) {
            listOf("authenticator" to "Change authenticator app","question" to "Change recovery question").forEach{(p,label)->
                Btn(t(label),{purpose=p;run({val res=repo.serverCommand("mfa_change_send",buildJsonObject{put("purpose",p)});email=res.str("email");until=Clock.System.now().toEpochMilliseconds()+60000}){stage="code"}},busy=act.busy,kind=BtnKind.Outline)
            }
        }
        if(stage=="code"){
            T(t("We sent a code to {{email}}","email" to email))
            OtpBoxes(!act.busy,onComplete={code=it},onChange={code=it},resetKey=until)
            Btn(t("Verify"),{run({repo.serverCommand("mfa_change_verify",buildJsonObject{put("purpose",purpose);put("code",code);put("answer","")});stage=if(purpose=="authenticator")"setup" else "question";if(purpose=="authenticator")enrollment=repo.client.enrollTotp()}){stage=if(purpose=="authenticator")"setup" else "question";code=""}},enabled=code.length==6,busy=act.busy)
            val seconds=((until-now)/1000).coerceAtLeast(0)
            Btn(if(seconds>0)t("Resend in {{seconds}} seconds","seconds" to seconds) else t("Resend code"),{run({val res=repo.serverCommand("mfa_change_send",buildJsonObject{put("purpose",purpose)});email=res.str("email");until=Clock.System.now().toEpochMilliseconds()+60000},null)},enabled=seconds==0L,busy=act.busy,kind=BtnKind.Outline)
        }
        if(stage=="setup"){
            val e=enrollment
            if(e==null)Btn(t("Set up authenticator"),{run({enrollment=repo.client.enrollTotp()},null)},busy=act.busy)
            else{
                androidx.compose.foundation.text.selection.SelectionContainer { T(e.secret) }
                val context=rememberPlatformUi()
                Btn(t("Copy setup key"), {
                    context.copy("Authenticator setup", e.secret, sensitive = true)
                },kind=BtnKind.Outline)
                Btn(t("Open authenticator app"), { runCatching { context.openUrl(e.uri) } },kind=BtnKind.Outline)
                OtpBoxes(!act.busy,onComplete={code=it},onChange={code=it})
                Btn(t("Verify"),{run({repo.client.verifyTotp(e.factorId,code)}){stage="";enrollment=null;code=""}},enabled=code.length==6,busy=act.busy)
            }
        }
        if(stage=="question")NativeForm("Set your recovery question",listOf(textInput("p_question","Recovery question"),Input("p_answer","Recovery answer","answer"),Input("repeat","Repeat recovery answer","answer"))) {p->if(p.str("p_answer").trim().lowercase()!=p.str("repeat").trim().lowercase() || p.str("p_answer").trim().length<3)throw StaffException("INVALID_INPUT");repo.rpc("save_security_question",JsonObject(p.filterKeys{it!="repeat"}));stage=""}
        act.error?.let{ErrorBanner(t.error(it))}
        if(stage=="code")Btn(t("Back"),{stage="";code="";enrollment=null},kind=BtnKind.Ghost,enabled=!act.busy)
    }
}
