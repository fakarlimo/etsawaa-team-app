package com.etsawaa.mail.staff

import kotlinx.coroutines.IO
import com.etsawaa.mail.platform.PlatformLock
import com.etsawaa.mail.platform.newId
import kotlin.concurrent.Volatile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/** Roles exactly as the portal stores them. "Admin" pages are open to administrators and sales managers. */
object Roles {
    const val ADMIN = "administrator"
    const val LEADER = "team_leader"
    const val EMPLOYEE = "employee"
    fun isAdmin(role: String?) = role == ADMIN || role == LEADER
}

data class TableState(val rows: List<JsonObject> = emptyList(), val loading: Boolean = false, val error: String? = null, val loaded: Boolean = false)

/**
 * Shared cache of portal tables for the whole app. Screens ask for a table, the repository loads it once and
 * refreshes everything that is loaded after any write (the website does the same with React Query).
 */
class StaffRepository(
    val store: StaffSession,
    val client: StaffClient,
    val i18n: StaffI18n,
    private val platformId: String,
    private val appVersion: String,
    private val onClearAccount: () -> Unit,
) {
    @Volatile var generation: Long = 0; private set
    private var accountJob = SupervisorJob()
    private var scope = CoroutineScope(accountJob + Dispatchers.IO)
    private val json = Json { ignoreUnknownKeys = true }

    val revision = MutableStateFlow(0L)
    private val _tables = MutableStateFlow<Map<String, TableState>>(emptyMap())
    val tables: StateFlow<Map<String, TableState>> = _tables.asStateFlow()

    private val _profile = MutableStateFlow<JsonObject?>(null)
    val profile: StateFlow<JsonObject?> = _profile.asStateFlow()

    private val _directory = MutableStateFlow<List<JsonObject>>(emptyList())
    val directory: StateFlow<List<JsonObject>> = _directory.asStateFlow()

    /** Pages hidden by the admin for this user's role or account (future feature; empty until the server has it). */
    private val _hiddenPages = MutableStateFlow<Set<String>>(emptySet())
    val hiddenPages: StateFlow<Set<String>> = _hiddenPages.asStateFlow()

    private val refreshLock = Mutex()
    private var refreshJob: kotlinx.coroutines.Job? = null
    @Volatile private var refreshQueued = false
    private val loadLocks = HashMap<String, Mutex>()
    private val loadLock = PlatformLock()
    private val queueLock = PlatformLock()

    /** Link from a tapped notification, opened once the shell is showing. */
    val pendingHref = MutableStateFlow<String?>(null)
    val pendingMailOpen = MutableStateFlow(false)
    val pendingHrefOwner = MutableStateFlow<String?>(null)

    init { client.onSessionLost = { invalidate() } }

    suspend fun restoreProfile() {
        val epoch = generation
        val cached = store.cachedProfile()?.let { runCatching { json.parseToJsonElement(it).jsonObject }.getOrNull() }
        if (epoch == generation) _profile.value = cached
    }

    var onInvalidated: () -> Unit = {}
    fun invalidate(notifyAuth: Boolean = true) {
        generation++
        accountJob.cancel()
        accountJob = SupervisorJob()
        scope = CoroutineScope(accountJob + Dispatchers.IO)
        _profile.value = null
        _tables.value = emptyMap()
        _directory.value = emptyList()
        _hiddenPages.value = emptySet()
        if (notifyAuth || pendingHrefOwner.value == null) pendingHref.value = null
        if (notifyAuth) { pendingMailOpen.value=false; pendingHrefOwner.value=null }
        onClearAccount()
        if (notifyAuth) onInvalidated()
    }

    val role: String? get() = _profile.value?.str("role")
    val isAdmin: Boolean get() = Roles.isAdmin(role)

    suspend fun loadProfile(): JsonObject {
        val epoch = generation
        val id = client.userId() ?: throw StaffException("NOT_SIGNED_IN", status = 401)
        val row = client.select("profiles", "id=eq.$id").firstOrNull() ?: throw StaffException("NOT_PROVISIONED")
        if (!row.bool("active")) throw StaffException("NOT_PROVISIONED")
        if (epoch != generation) throw kotlinx.coroutines.CancellationException()
        _profile.value = row
        if (pendingHrefOwner.value != null && pendingHrefOwner.value != id) { pendingHref.value=null;pendingHrefOwner.value=null }
        store.cacheProfile(row.toString(), id)
        row.strOrNull("email")?.let { store.setEmail(it) }
        refreshPermissions()
        return row
    }

    /**
     * Reads the optional `page_permissions` system setting: {"roles":{"employee":["shipping"]},"users":{"<id>":["finance"]}}.
     * Missing setting = nothing hidden. The website will gain the same setting when page permissions ship.
     */
    private suspend fun refreshPermissions() {
        val epoch = generation
        val hidden = runCatching {
            val setting = client.select("system_settings", "key=eq.page_permissions").firstOrNull()?.obj("value")
            val r = role.orEmpty()
            val id = client.userId().orEmpty()
            val fromRole = (setting?.obj("roles")?.get(r) as? JsonArray)?.map { it.toString().trim('"') }.orEmpty()
            val fromUser = (setting?.obj("users")?.get(id) as? JsonArray)?.map { it.toString().trim('"') }.orEmpty()
            (fromRole + fromUser).toSet()
        }.getOrDefault(emptySet())
        if (epoch == generation) _hiddenPages.value = hidden
    }

    fun state(table: String): TableState = _tables.value[table] ?: TableState()

    /** Loads [table] if it is not loaded yet (or [force]). Safe to call from many screens at once. */
    fun ensure(table: String, force: Boolean = false) {
        val current = _tables.value[table]
        if (!force && current != null && (current.loaded || current.loading)) return
        scope.launch { load(table) }
    }

    suspend fun load(table: String, publishRevision: Boolean = true) {
        if (_profile.value == null) return
        val epoch = generation
        val lock = loadLock.locked { loadLocks.getOrPut(table) { Mutex() } }
        lock.withLock {
            if (epoch != generation) return
            _tables.update { it + (table to (it[table] ?: TableState()).copy(loading = true, error = null)) }
            runCatching { client.rows(table) }
                .onSuccess { rows -> if (epoch == generation) {
                    val changed = _tables.value[table]?.rows != rows
                    _tables.update { it + (table to TableState(rows, loading = false, loaded = true)) }
                    if (changed && publishRevision) revision.update { it + 1 }
                } }
                .onFailure { e ->
                    if (epoch == generation) _tables.update { it + (table to (it[table] ?: TableState()).copy(loading = false, error = (e as? StaffException)?.code ?: "OFFLINE")) }
                }
        }
    }

    fun ensureDirectory() {
        if (_directory.value.isNotEmpty()) return
        scope.launch { refreshDirectory() }
    }

    suspend fun refreshDirectory() {
        val epoch = generation
        runCatching { client.rpc("directory") }
            .onSuccess { el -> if (epoch == generation) _directory.value = (el as? JsonArray)?.map { it.jsonObject } ?: emptyList() }
    }

    /** Re-reads every loaded table, the profile and the directory (after a write or a pull to refresh). */
    suspend fun refreshAll() {
      refreshLock.withLock {
        if (_profile.value == null) return
        val epoch = generation
        val names = _tables.value.filterValues { it.loaded || it.error != null }.keys
        runCatching { loadProfile() }
        for (t in names) { if (epoch != generation) return; load(t, publishRevision = false) }
        if (epoch != generation) return
        refreshDirectory()
        revision.update { it + 1 }
      }
    }

    fun refreshAllAsync() {
        queueLock.locked {
            refreshQueued = true
            if (refreshJob?.isActive == true) return@locked
            refreshJob = scope.launch {
                while (true) {
                    val refresh = queueLock.locked {
                        if (!refreshQueued) {
                            refreshJob = null
                            false
                        } else {
                            refreshQueued = false
                            true
                        }
                    }
                    if (!refresh) return@launch
                    kotlinx.coroutines.delay(150)
                    refreshAll()
                }
            }
        }
    }

    /** app_command write; refreshes loaded data on success. */
    suspend fun command(action: String, payload: JsonObject, key: String = newId()): JsonObject {
        val epoch = generation
        val res = client.command(action, payload, key)
        if (epoch != generation) throw kotlinx.coroutines.CancellationException()
        if (action !in QUIET) refreshAllAsync()
        return res
    }

    suspend fun serverCommand(action: String, payload: JsonObject = JsonObject(emptyMap())): JsonObject {
        val epoch = generation
        val result = client.serverCommand(action, payload)
        if (epoch != generation) throw kotlinx.coroutines.CancellationException()
        if (action !in setOf("mfa_status", "health", "messaging_status", "site_store_search")) refreshAllAsync()
        return result
    }

    suspend fun rpc(name: String, args: JsonObject = JsonObject(emptyMap())): kotlinx.serialization.json.JsonElement {
        val epoch = generation
        val result = client.rpc(name, args)
        if (epoch != generation) throw kotlinx.coroutines.CancellationException()
        return result
    }

    suspend fun rpcRows(name: String, args: JsonObject): List<JsonObject> {
        val epoch = generation
        val result = client.rpcRows(name, args)
        if (epoch != generation) throw kotlinx.coroutines.CancellationException()
        return result
    }

    fun name(id: String?): String {
        if (id.isNullOrBlank()) return "—"
        return _directory.value.firstOrNull { it.str("id") == id }?.str("full_name")
            ?: state("profiles").rows.firstOrNull { it.str("id") == id }?.str("full_name")
            ?: "—"
    }

    fun avatarPath(id: String?): String? =
        (_directory.value.firstOrNull { it.str("id") == id } ?: state("profiles").rows.firstOrNull { it.str("id") == id })
            ?.strOrNull("avatar_path")?.takeIf { it.isNotBlank() }

    // ---------- push ----------

    /** Registers this phone for portal pushes. The table is created by the portal migration; failures are retried next launch. */
    suspend fun registerPush(token: String) {
        if (client.userId() == null || store.pushToken() == token) return
        val epoch = generation
        client.rpc("register_push_device", buildJsonObject {
            put("p_token", token); put("p_platform", platformId); put("p_app_version", appVersion)
        })
        if (epoch == generation) store.setPushToken(token)
    }

    suspend fun unregisterPush() {
        val token = store.pushToken() ?: return
        runCatching { client.rpc("unregister_push_device", buildJsonObject { put("p_token", token) }) }
        store.setPushToken(null)
    }

    suspend fun signOut() {
        client.signOut { invalidate() }
    }

    companion object {
        private val QUIET = setOf("ensure_cycle", "calculate_statement", "check_duplicate")
    }
}
