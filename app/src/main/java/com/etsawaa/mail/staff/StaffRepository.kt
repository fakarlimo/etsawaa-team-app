package com.etsawaa.mail.staff

import android.content.Context
import com.etsawaa.mail.BuildConfig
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
class StaffRepository(context: Context) {
    val store = StaffSessionStore(context)
    val client = StaffClient(store)
    val i18n = StaffI18n(context)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val json = Json { ignoreUnknownKeys = true }

    private val _tables = MutableStateFlow<Map<String, TableState>>(emptyMap())
    val tables: StateFlow<Map<String, TableState>> = _tables.asStateFlow()

    private val _profile = MutableStateFlow<JsonObject?>(null)
    val profile: StateFlow<JsonObject?> = _profile.asStateFlow()

    private val _directory = MutableStateFlow<List<JsonObject>>(emptyList())
    val directory: StateFlow<List<JsonObject>> = _directory.asStateFlow()

    /** Pages hidden by the admin for this user's role or account (future feature; empty until the server has it). */
    private val _hiddenPages = MutableStateFlow<Set<String>>(emptySet())
    val hiddenPages: StateFlow<Set<String>> = _hiddenPages.asStateFlow()

    private val loadLocks = HashMap<String, Mutex>()

    /** Link from a tapped notification, opened once the shell is showing. */
    val pendingHref = MutableStateFlow<String?>(null)

    init {
        scope.launch {
            store.cachedProfile()?.let { cached -> runCatching { _profile.value = json.parseToJsonElement(cached).jsonObject } }
        }
    }

    val role: String? get() = _profile.value?.str("role")
    val isAdmin: Boolean get() = Roles.isAdmin(role)

    suspend fun loadProfile(): JsonObject {
        val id = client.userId() ?: throw StaffException("NOT_SIGNED_IN", status = 401)
        val row = client.select("profiles", "id=eq.$id").firstOrNull() ?: throw StaffException("NOT_PROVISIONED")
        if (!row.bool("active")) throw StaffException("NOT_PROVISIONED")
        _profile.value = row
        store.cacheProfile(row.toString())
        row.strOrNull("email")?.let { store.setEmail(it) }
        refreshPermissions()
        return row
    }

    /**
     * Reads the optional `page_permissions` system setting: {"roles":{"employee":["shipping"]},"users":{"<id>":["finance"]}}.
     * Missing setting = nothing hidden. The website will gain the same setting when page permissions ship.
     */
    private suspend fun refreshPermissions() {
        val hidden = runCatching {
            val setting = client.select("system_settings", "key=eq.page_permissions").firstOrNull()?.obj("value")
            val r = role.orEmpty()
            val id = client.userId().orEmpty()
            val fromRole = (setting?.obj("roles")?.get(r) as? JsonArray)?.map { it.toString().trim('"') }.orEmpty()
            val fromUser = (setting?.obj("users")?.get(id) as? JsonArray)?.map { it.toString().trim('"') }.orEmpty()
            (fromRole + fromUser).toSet()
        }.getOrDefault(emptySet())
        _hiddenPages.value = hidden
    }

    fun state(table: String): TableState = _tables.value[table] ?: TableState()

    /** Loads [table] if it is not loaded yet (or [force]). Safe to call from many screens at once. */
    fun ensure(table: String, force: Boolean = false) {
        val current = _tables.value[table]
        if (!force && current != null && (current.loaded || current.loading)) return
        scope.launch { load(table) }
    }

    suspend fun load(table: String) {
        val lock = synchronized(loadLocks) { loadLocks.getOrPut(table) { Mutex() } }
        lock.withLock {
            _tables.update { it + (table to (it[table] ?: TableState()).copy(loading = true, error = null)) }
            runCatching { client.rows(table) }
                .onSuccess { rows -> _tables.update { it + (table to TableState(rows, loading = false, loaded = true)) } }
                .onFailure { e ->
                    _tables.update { it + (table to (it[table] ?: TableState()).copy(loading = false, error = (e as? StaffException)?.code ?: "OFFLINE")) }
                }
        }
    }

    fun ensureDirectory() {
        if (_directory.value.isNotEmpty()) return
        scope.launch { refreshDirectory() }
    }

    suspend fun refreshDirectory() {
        runCatching { client.rpc("directory") }
            .onSuccess { el -> _directory.value = (el as? JsonArray)?.map { it.jsonObject } ?: emptyList() }
    }

    /** Re-reads every loaded table, the profile and the directory (after a write or a pull to refresh). */
    suspend fun refreshAll() {
        val names = _tables.value.filterValues { it.loaded || it.error != null }.keys
        runCatching { loadProfile() }
        for (t in names) load(t)
        refreshDirectory()
    }

    fun refreshAllAsync() { scope.launch { refreshAll() } }

    /** app_command write; refreshes loaded data on success. */
    suspend fun command(action: String, payload: JsonObject): JsonObject {
        val res = client.command(action, payload)
        if (action !in QUIET) scope.launch { refreshAll() }
        return res
    }

    suspend fun serverCommand(action: String, payload: JsonObject = JsonObject(emptyMap())): JsonObject =
        client.serverCommand(action, payload).also { scope.launch { refreshAll() } }

    suspend fun rpc(name: String, args: JsonObject = JsonObject(emptyMap())) = client.rpc(name, args)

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
        runCatching {
            client.rpc("register_push_device", buildJsonObject {
                put("p_token", token)
                put("p_platform", "android")
                put("p_app_version", BuildConfig.VERSION_NAME)
            })
        }.onSuccess { store.setPushToken(token) }
    }

    suspend fun unregisterPush() {
        val token = store.pushToken() ?: return
        runCatching { client.rpc("unregister_push_device", buildJsonObject { put("p_token", token) }) }
        store.setPushToken(null)
    }

    suspend fun signOut() {
        unregisterPush()
        client.signOut()
        _profile.value = null
        _tables.value = emptyMap()
        _directory.value = emptyList()
        _hiddenPages.value = emptySet()
    }

    companion object {
        private val QUIET = setOf("ensure_cycle", "calculate_statement", "check_duplicate")
    }
}
