package com.etsawaa.mail.ui.staff

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.kit.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*

/** RFC 4180 parsing, including quoted commas, CRLF, escaped quotes and multiline values. */
fun parseImportCsv(text: String): List<Map<String,String>> {
    val records=mutableListOf<List<String>>()
    var row=mutableListOf<String>();val cell=StringBuilder();var quoted=false;var afterQuote=false;var index=0
    fun field(){row.add(cell.toString());cell.setLength(0);afterQuote=false}
    fun record(){field();if(row.any{it.isNotBlank()})records.add(row);row=mutableListOf()}
    while(index<text.length){val c=text[index]
        if(quoted){if(c=='"'){if(index+1<text.length && text[index+1]=='"'){cell.append('"');index++}else{quoted=false;afterQuote=true}}else cell.append(c)}
        else when(c){
            '"'->{require(cell.isEmpty() && !afterQuote);quoted=true}
            ','->field()
            '\r','\n'->{record();if(c=='\r' && index+1<text.length && text[index+1]=='\n')index++}
            else->{require(!afterQuote);cell.append(c)}
        }
        index++
    }
    require(!quoted)
    if(cell.isNotEmpty() || row.isNotEmpty() || afterQuote)record()
    require(records.isNotEmpty() && records.size<=501)
    val headers=records.first().map{it.removePrefix("\uFEFF").trim()}
    require(headers.toSet().size==headers.size && headers.all{it.isNotBlank()})
    return records.drop(1).map{values->require(values.size==headers.size);headers.zip(values).toMap()}
}

@Composable
fun ImportRecords(){
    val repo=LocalStaff.current
    val t=tr()
    val context=LocalContext.current
    val scope=rememberCoroutineScope()
    val people=rows("profiles")
    var parsed by remember{mutableStateOf<List<Map<String,String>>>(emptyList())}
    var problem by remember{mutableStateOf(false)}
    val (act,run)=rememberAction()
    val template=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")){uri->if(uri!=null)scope.launch{
        try{withContext(Dispatchers.IO){context.contentResolver.openOutputStream(uri)?.use{out->out.write(("\uFEFFname,kind,owner_email,status,phone,source,category,governorate,address,store_url,onboarded_on,added_on,comment\n").toByteArray(Charsets.UTF_8))} ?: error("File unavailable")}}catch(_:Exception){problem=true}
    }}
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null)scope.launch{
        try{val text=withContext(Dispatchers.IO){context.contentResolver.openInputStream(uri)?.use{stream->val bytes=stream.readBounded(2*1024*1024);require(bytes.size<=2*1024*1024);String(bytes,Charsets.UTF_8)} ?: error("File unavailable")};parsed=parseImportCsv(text);problem=false}catch(_:Exception){parsed=emptyList();problem=true}
    }}
    val normalized=parsed.map{raw->val owner=people.rows.firstOrNull{it.str("email").equals(raw["owner_email"]?.trim(),true) && it.str("role")!=Roles.ADMIN};buildJsonObject{raw.forEach{(k,v)->put(k,v)};put("kind",raw["kind"].orEmpty().ifBlank{"merchant"});put("status",raw["status"].orEmpty().ifBlank{"lead"});put("owner_id",owner?.get("id") ?: JsonNull);put("added_on",raw["added_on"].orEmpty().ifBlank{today().toString()})}}
    val valid=normalized.isNotEmpty() && normalized.all{it.str("name").trim().length>=2 && it.str("kind") in listOf("merchant","shipping","packaging") && it["owner_id"]!=JsonNull && (it.str("status")!="onboarded" || Regex("^https?://[^ /]+/.+").matches(it.str("store_url"))) && (it.str("status")!="rejected" || it.str("rejection_reason").isNotBlank())}
    AppCard{
        SectionTitle(t("Import historical records"))
        T(t("All rows are saved together. A failed row prevents the entire import."))
        Btn(t("Download template"),{template.launch("etsawaa-business-import.csv")},kind=BtnKind.Outline)
        Btn(t("Choose CSV file"),{picker.launch(arrayOf("text/csv","text/comma-separated-values","text/plain"))},enabled=people.loaded,kind=BtnKind.Outline)
        if(problem || (parsed.isNotEmpty() && !valid))ErrorBanner(t("Please complete the required fields."))
        normalized.take(5).forEach{Info(it.str("name"),repo.name(it.str("owner_id")))}
        act.error?.let{ErrorBanner(t.error(it))}
        Btn(t("Import"),{run({repo.command("import_businesses",buildJsonObject{put("rows",JsonArray(normalized))})}){parsed=emptyList()}},enabled=valid,busy=act.busy)
    }
}
