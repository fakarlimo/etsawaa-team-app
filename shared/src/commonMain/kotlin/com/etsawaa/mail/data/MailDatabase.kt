package com.etsawaa.mail.data

import kotlinx.coroutines.IO
import androidx.room.ConstructedBy
import androidx.room.RoomDatabaseConstructor
import androidx.room.migration.Migration
import androidx.sqlite.SQLiteConnection
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import androidx.sqlite.execSQL
import kotlinx.coroutines.Dispatchers
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "mailboxes")
data class MailboxEntity(
    @PrimaryKey val id: String,
    val name: String,
    val role: String?,
    val parentId: String?,
    val totalEmails: Int,
    val unreadEmails: Int,
    val sortOrder: Int,
    val displayIndex: Int,
    val color: String? = null,
)

@Entity(tableName = "messages")
data class MessageEntity(
    @PrimaryKey val id: String,
    val threadId: String,
    val primaryMailboxId: String,
    val mailboxIdsJson: String,
    val keywordsJson: String,
    val fromJson: String,
    val toJson: String,
    val subject: String,
    val preview: String,
    val receivedAt: String,
    val hasAttachment: Boolean,
    val isUnread: Boolean,
    val isFlagged: Boolean,
    val isDraft: Boolean,
    val searchableText: String,
)

@Entity(tableName = "message_details")
data class MessageDetailEntity(
    @PrimaryKey val id: String,
    val detailJson: String,
    val showImagesCached: Boolean,
    val cachedAt: Long,
)

@Entity(tableName = "local_drafts")
data class DraftEntity(
    @PrimaryKey val localId: String,
    val serverDraftId: String?,
    val toRaw: String,
    val ccRaw: String,
    val bccRaw: String,
    val subject: String,
    val htmlBody: String,
    val textBody: String,
    val quoteHead: String,
    val quoteText: String,
    val inReplyTo: String,
    val referencesJson: String,
    val attachmentsJson: String,
    val dirtySync: Boolean,
    val updatedAt: Long,
)

@Entity(tableName = "outbox_queue")
data class OutboxEntity(
    @PrimaryKey val id: String,
    val payloadJson: String,
    val createdAt: Long,
)

@Entity(tableName = "pending_actions")
data class PendingActionEntity(
    @PrimaryKey(autoGenerate = true) val seq: Long = 0,
    val idsJson: String,
    val action: String,
    val targetMailboxId: String?,
    val createdAt: Long,
)

@Entity(tableName = "notified_messages")
data class NotifiedMessageEntity(
    @PrimaryKey val messageId: String,
    val sender: String,
    val subject: String,
    val preview: String,
    val notifiedAt: Long,
    val isActiveInShade: Boolean,
)

@Dao
interface MailDao {
    @Query("SELECT * FROM mailboxes ORDER BY displayIndex ASC")
    fun observeMailboxes(): Flow<List<MailboxEntity>>

    @Query("SELECT * FROM mailboxes ORDER BY displayIndex ASC")
    suspend fun getMailboxes(): List<MailboxEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMailboxes(list: List<MailboxEntity>)

    @Query("DELETE FROM mailboxes WHERE id NOT IN (:keepIds)")
    suspend fun deleteMailboxesNotIn(keepIds: List<String>)

    @Query("SELECT * FROM messages WHERE mailboxIdsJson LIKE '%\"' || :mailboxId || '\":true%' ORDER BY receivedAt DESC")
    fun observeMessagesInMailbox(mailboxId: String): Flow<List<MessageEntity>>

    @Query("SELECT * FROM messages ORDER BY receivedAt DESC")
    fun observeAllMessages(): Flow<List<MessageEntity>>

    @Query("SELECT * FROM messages WHERE id IN (:ids)")
    suspend fun getMessagesByIds(ids: List<String>): List<MessageEntity>

    @Query("SELECT * FROM messages WHERE id = :id LIMIT 1")
    suspend fun getMessageById(id: String): MessageEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMessages(items: List<MessageEntity>)

    @Query("DELETE FROM messages WHERE id IN (:ids)")
    suspend fun deleteMessagesByIds(ids: List<String>)

    @Query("DELETE FROM messages WHERE mailboxIdsJson LIKE '%\"' || :mailboxId || '\":true%' AND id NOT IN (:keepIds)")
    suspend fun pruneMailboxMessagesNotIn(mailboxId: String, keepIds: List<String>)

    @Query("SELECT * FROM message_details WHERE id = :id LIMIT 1")
    suspend fun getMessageDetail(id: String): MessageDetailEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMessageDetail(entity: MessageDetailEntity)

    @Query("DELETE FROM message_details WHERE id IN (:ids)")
    suspend fun deleteMessageDetails(ids: List<String>)

    @Query("DELETE FROM message_details WHERE id NOT IN (SELECT id FROM message_details ORDER BY cachedAt DESC LIMIT 80)")
    suspend fun trimDetailCache()

    @Query("SELECT * FROM local_drafts ORDER BY updatedAt DESC")
    fun observeDrafts(): Flow<List<DraftEntity>>

    @Query("SELECT * FROM local_drafts WHERE localId = :localId LIMIT 1")
    suspend fun getDraft(localId: String): DraftEntity?

    @Query("SELECT * FROM local_drafts WHERE serverDraftId = :serverDraftId LIMIT 1")
    suspend fun getDraftByServerId(serverDraftId: String): DraftEntity?

    @Query("SELECT * FROM local_drafts WHERE dirtySync = 1 ORDER BY updatedAt ASC")
    suspend fun getDirtyDrafts(): List<DraftEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDraft(draft: DraftEntity)

    @Query("DELETE FROM local_drafts WHERE localId = :localId")
    suspend fun deleteDraft(localId: String)

    @Query("SELECT * FROM outbox_queue ORDER BY createdAt ASC")
    suspend fun getOutboxQueue(): List<OutboxEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertOutbox(entity: OutboxEntity)

    @Query("DELETE FROM outbox_queue WHERE id = :id")
    suspend fun deleteOutbox(id: String)

    @Query("SELECT * FROM pending_actions ORDER BY seq ASC")
    suspend fun getPendingActions(): List<PendingActionEntity>

    @Insert
    suspend fun insertPendingAction(entity: PendingActionEntity)

    @Query("DELETE FROM pending_actions WHERE seq = :seq")
    suspend fun deletePendingAction(seq: Long)

    @Query("SELECT * FROM notified_messages")
    suspend fun getAllNotified(): List<NotifiedMessageEntity>

    @Query("SELECT * FROM notified_messages WHERE isActiveInShade = 1 ORDER BY notifiedAt DESC")
    suspend fun getActiveShadeNotifications(): List<NotifiedMessageEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertNotified(items: List<NotifiedMessageEntity>)

    @Query("UPDATE notified_messages SET isActiveInShade = 0 WHERE messageId IN (:ids)")
    suspend fun markNotificationsCleared(ids: List<String>)

    @Query("DELETE FROM mailboxes")
    suspend fun clearMailboxes()
    @Query("DELETE FROM messages")
    suspend fun clearMessages()
    @Query("DELETE FROM message_details")
    suspend fun clearDetails()
    @Query("DELETE FROM local_drafts")
    suspend fun clearDrafts()
    @Query("DELETE FROM outbox_queue")
    suspend fun clearOutbox()
    @Query("DELETE FROM pending_actions")
    suspend fun clearPendingActions()
    @Query("DELETE FROM notified_messages")
    suspend fun clearNotified()
}

@ConstructedBy(MailDatabaseConstructor::class)
@Database(
    entities = [
        MailboxEntity::class,
        MessageEntity::class,
        MessageDetailEntity::class,
        DraftEntity::class,
        OutboxEntity::class,
        PendingActionEntity::class,
        NotifiedMessageEntity::class,
    ],
    version = 2,
    exportSchema = false,
)
abstract class MailDatabase : RoomDatabase() {
    abstract fun mailDao(): MailDao

    suspend fun wipeAllTables() {
        val dao = mailDao()
        dao.clearMailboxes()
        dao.clearMessages()
        dao.clearDetails()
        dao.clearDrafts()
        dao.clearOutbox()
        dao.clearPendingActions()
        dao.clearNotified()
    }
}

@Suppress("NO_ACTUAL_FOR_EXPECT")
expect object MailDatabaseConstructor : RoomDatabaseConstructor<MailDatabase> {
    override fun initialize(): MailDatabase
}

const val MAIL_DATABASE_NAME = "etsawaa_mail.db"

fun buildMailDatabase(builder: RoomDatabase.Builder<MailDatabase>): MailDatabase = builder
    .setDriver(BundledSQLiteDriver())
    .setQueryCoroutineContext(Dispatchers.IO)
    .addMigrations(object : Migration(1, 2) {
        override fun migrate(connection: SQLiteConnection) {
            connection.execSQL("ALTER TABLE mailboxes ADD COLUMN color TEXT")
        }
    })
    .build()
