package com.etsawaa.mail.staff

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.etsawaa.mail.EtsawaaMailApp
import com.etsawaa.mail.notifications.PushManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Where the portal link stands. READY means signed in with two-factor and a recovery question. */
enum class StaffStage { CHECKING, SIGNED_OUT, MFA_INTRO, MFA_SETUP, MFA_CODE, QUESTION, RECOVERY, READY }

data class StaffAuthState(
    val stage: StaffStage = StaffStage.CHECKING,
    val busy: Boolean = false,
    val error: String? = null,
    val email: String = "",
    val factorId: String = "",
    val setupSecret: String = "",
    val setupUri: String = "",
    // recovery by email code + question
    val recoveryEmail: String = "",
    val recoveryQuestion: String = "",
    val resendAt: Long = 0L,
)

class StaffAuthViewModel(app: Application) : AndroidViewModel(app) {
    val repo: StaffRepository = (app as EtsawaaMailApp).staff
    private val _state = MutableStateFlow(StaffAuthState())
    val state: StateFlow<StaffAuthState> = _state.asStateFlow()

    init {
        repo.onInvalidated = { _state.update { StaffAuthState(stage = StaffStage.SIGNED_OUT) } }
        viewModelScope.launch {
            runCatching { repo.restoreProfile() }
            val linked = runCatching { repo.store.linked.first() }.getOrDefault(false)
            if (!linked) {
                _state.value = StaffAuthState(stage = StaffStage.SIGNED_OUT)
            } else {
                // Open at once from the cache; confirm with the server in the background.
                if (repo.profile.value != null && (repo.role == Roles.EMPLOYEE || repo.client.currentAal() == "aal2")) _state.update { it.copy(stage = StaffStage.READY) }
                route(silent = true)
            }
        }
    }

    private fun run(task: suspend () -> Unit) {
        if (_state.value.busy) return
        _state.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try { task() } catch (e: StaffException) {
                _state.update { it.copy(error = e.code) }
            } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) {
                _state.update { it.copy(error = "REQUEST_FAILED") }
            } finally {
                _state.update { it.copy(busy = false) }
            }
        }
    }

    fun signIn(email: String, password: String) = run {
        if (!repo.client.configured) throw StaffException("NOT_CONFIGURED")
        repo.invalidate(notifyAuth = false)
        repo.client.signIn(email, password)
        _state.update { it.copy(email = email.trim()) }
        route()
    }

    /** Decides the next step after sign-in or after any security change, exactly like the website's MfaGate. */
    private suspend fun route(silent: Boolean = false) {
        try {
            repo.loadProfile()
            if (repo.role == Roles.EMPLOYEE) {
                _state.update { it.copy(stage = StaffStage.READY) }; afterReady(); return
            }
            val status = repo.rpc("security_status") as? JsonObject ?: JsonObject(emptyMap())
            val aal2 = repo.client.currentAal() == "aal2"
            val hasFactor = status.bool("has_factor")
            val hasQuestion = status.bool("has_question")
            when {
                aal2 && hasFactor && hasQuestion -> { _state.update { it.copy(stage = StaffStage.READY) }; afterReady() }
                aal2 && hasFactor -> _state.update { it.copy(stage = StaffStage.QUESTION) }
                else -> {
                    val verified = repo.client.factors().firstOrNull { it.str("status") == "verified" }
                    if (verified != null) _state.update { it.copy(stage = StaffStage.MFA_CODE, factorId = verified.str("id")) }
                    else _state.update { it.copy(stage = StaffStage.MFA_INTRO) }
                }
            }
        } catch (e: StaffException) {
            if (e.code == "OFFLINE" && silent && _state.value.stage == StaffStage.READY) return
            if (e.code == "NOT_PROVISIONED" || e.status == 401) {
                repo.signOut()
                _state.update { StaffAuthState(stage = StaffStage.SIGNED_OUT, error = if (e.code == "NOT_PROVISIONED") "NOT_PROVISIONED" else null) }
            } else if (!silent) throw e
            else _state.update { it.copy(stage = StaffStage.SIGNED_OUT, error = e.code) }
        } catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) {
            if (!silent) throw e
            _state.update { it.copy(stage = StaffStage.SIGNED_OUT, error = "REQUEST_FAILED") }
        }
    }

    private fun afterReady() {
        viewModelScope.launch {
            runCatching { repo.command("ensure_cycle", buildJsonObject { put("day", java.time.LocalDate.now(java.time.ZoneId.of("Africa/Cairo")).toString()) }); repo.load("work_cycles") }
            repo.ensureDirectory()
            val app = getApplication<EtsawaaMailApp>()
            if (PushManager.isFirebaseAvailable(app)) {
                runCatching {
                    val token = com.google.firebase.messaging.FirebaseMessaging.getInstance().token.await()
                    repo.registerPush(token)
                }
            }
        }
    }

    fun startSetup() = run {
        val enrollment = repo.client.enrollTotp()
        _state.update { it.copy(stage = StaffStage.MFA_SETUP, factorId = enrollment.factorId, setupSecret = enrollment.secret, setupUri = enrollment.uri) }
    }

    fun toCode() { _state.update { it.copy(stage = StaffStage.MFA_CODE, error = null) } }

    fun verify(code: String) = run {
        repo.client.verifyTotp(_state.value.factorId, code)
        _state.update { it.copy(setupSecret = "", setupUri = "") }
        route()
    }

    fun saveQuestion(question: String, answer: String) = run {
        repo.rpc("save_security_question", buildJsonObject { put("p_question", question); put("p_answer", answer) })
        route()
    }

    // ----- recovery: email code, then the recovery answer, then a new authenticator -----

    fun startRecovery() {
        _state.update { it.copy(stage = StaffStage.RECOVERY, recoveryQuestion = "", recoveryEmail = "", error = null) }
        sendRecoveryCode()
    }

    fun sendRecoveryCode() = run {
        val res = repo.client.serverCommand("mfa_recovery_send", buildJsonObject { put("purpose", "recovery") })
        _state.update { it.copy(recoveryEmail = res.str("email"), resendAt = System.currentTimeMillis() + 60_000) }
    }

    fun checkRecoveryCode(code: String) = run {
        val res = repo.client.serverCommand("mfa_recovery_question", buildJsonObject { put("code", code) })
        _state.update { it.copy(recoveryQuestion = res.str("question")) }
    }

    fun finishRecovery(code: String, answer: String) = run {
        repo.client.serverCommand("mfa_recovery_verify", buildJsonObject { put("purpose", "recovery"); put("code", code); put("answer", answer) })
        _state.update { it.copy(stage = StaffStage.MFA_INTRO, recoveryQuestion = "") }
    }

    fun cancelRecovery() { _state.update { it.copy(stage = StaffStage.MFA_CODE, error = null) } }

    fun clearError() { _state.update { it.copy(error = null) } }

    fun signOut() {
        viewModelScope.launch {
            repo.signOut()
        }
    }
}
