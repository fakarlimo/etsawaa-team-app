package com.etsawaa.mail.ui.app

import androidx.compose.runtime.*
import androidx.compose.material3.AlertDialog
import androidx.compose.foundation.layout.Column
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

class LeaveGuard(val dirty: () -> Boolean, val busy: () -> Boolean, val discard: suspend () -> Unit)

@Composable
fun ProtectUnsavedChanges(dirty: Boolean, busy: Boolean = false, discard: suspend () -> Unit) {
    val nav=LocalNav.current
    val token=remember{Any()}
    val latestDirty by rememberUpdatedState(dirty)
    val latestBusy by rememberUpdatedState(busy)
    val latestDiscard by rememberUpdatedState(discard)
    DisposableEffect(nav,token){
        nav.guards[token]=LeaveGuard({latestDirty},{latestBusy},{latestDiscard()})
        onDispose{nav.guards.remove(token)}
    }
}

@Composable
fun UnsavedChangesDialog(nav: Nav) {
    if(nav.pending.value==null)return
    val t=tr()
    val scope=rememberCoroutineScope()
    var error by remember{mutableStateOf<String?>(null)}
    var discarding by remember{mutableStateOf(false)}
    AlertDialog(
        onDismissRequest={if(!discarding)nav.pending.value=null},
        title={Column{ThemeLangButtons();T(t("Unsaved changes"))}},
        text={Column{T(t(if(nav.guards.values.any{it.busy()}) "Finish the current operation before leaving." else "Discard unsaved changes and leave this page?"));error?.let{ErrorBanner(t.error(it))}}},
        confirmButton={Btn(t("Discard"),{discarding=true;scope.launch{try{nav.discardAndContinue()}catch(e:CancellationException){throw e}catch(e:Exception){error=(e as? com.etsawaa.mail.staff.StaffException)?.code ?: "REQUEST_FAILED"}finally{discarding=false}}},enabled=!discarding && nav.guards.values.none{it.busy()},kind=BtnKind.Danger)},
        dismissButton={Btn(t("Keep editing"),{nav.pending.value=null},enabled=!discarding,kind=BtnKind.Outline)},
    )
}
