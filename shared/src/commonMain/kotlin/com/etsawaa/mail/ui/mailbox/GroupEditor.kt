package com.etsawaa.mail.ui.mailbox

import com.etsawaa.mail.resources.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.etsawaa.mail.ui.components.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.domain.MailboxFolder
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette

/** Same keys and colours as the webmail (Mail-Portal app/lib/group-colors.ts). */
internal val GroupColors = listOf(
    "slate" to 0xFF526071, "red" to 0xFFB91C1C, "orange" to 0xFFB45309, "olive" to 0xFF75700A,
    "green" to 0xFF28734B, "teal" to 0xFF0F766E, "blue" to 0xFF245BB5, "indigo" to 0xFF5146AC,
    "violet" to 0xFF793FA7, "rose" to 0xFFAA3563,
)

private fun colorKeyOf(hex: String?): String =
    GroupColors.firstOrNull { ("#" + (it.second and 0xFFFFFF).toString(16).padStart(6, '0')).equals(hex, ignoreCase = true) }?.first ?: "slate"

/** Create (group == null), rename/recolour or delete a user group. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun GroupEditorDialog(
    group: MailboxFolder?,
    onSave: (name: String, color: String, onDone: (Boolean) -> Unit) -> Unit,
    onDelete: (onDone: (Boolean) -> Unit) -> Unit,
    onClose: () -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    var name by remember(group?.id) { mutableStateOf(group?.name.orEmpty()) }
    var color by remember(group?.id) { mutableStateOf(colorKeyOf(group?.color)) }
    var busy by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    val done: (Boolean) -> Unit = { ok -> busy = false; if (ok) onClose() }

    if (confirmDelete && group != null) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            containerColor = palette.surfaceElevated,
            title = { Text(stringResource(Res.string.delete_group), color = palette.textPrimary) },
            text = { Text(stringResource(Res.string.delete_group_help), color = palette.textBody) },
            confirmButton = {
                TextButton(enabled = !busy, onClick = { busy = true; confirmDelete = false; onDelete(done) }) {
                    Text(stringResource(Res.string.delete_group), color = palette.statusDanger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text(stringResource(Res.string.cancel), color = palette.textMuted) } },
        )
        return
    }

    AlertDialog(
        onDismissRequest = { if (!busy) onClose() },
        containerColor = palette.surfaceElevated,
        title = { Text(stringResource(if (group == null) Res.string.new_group else Res.string.edit_group), color = palette.textPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { if (it.length <= 80) name = it },
                    label = { Text(stringResource(Res.string.group_name)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(stringResource(Res.string.group_color), style = MaterialTheme.typography.labelMedium, color = palette.textMuted)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GroupColors.forEach { (key, argb) ->
                        val picked = key == color
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(32.dp)
                                .background(Color(argb), CircleShape)
                                .border(if (picked) 3.dp else 0.dp, if (picked) palette.textPrimary else Color.Transparent, CircleShape)
                                .clickable { color = key }
                                .semantics { contentDescription = key; selected = picked },
                        ) {
                            if (picked) Icon(AppIcons.Check, null, tint = Color.White, modifier = Modifier.size(16.dp))
                        }
                    }
                }
                if (group != null) {
                    TextButton(enabled = !busy, onClick = { confirmDelete = true }, modifier = Modifier.padding(top = 4.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(AppIcons.Trash, null, tint = palette.statusDanger, modifier = Modifier.size(16.dp))
                            Text(stringResource(Res.string.delete_group), color = palette.statusDanger)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy && name.isNotBlank(), onClick = { busy = true; onSave(name.trim(), color, done) }) {
                Text(stringResource(Res.string.save), fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(enabled = !busy, onClick = onClose) { Text(stringResource(Res.string.cancel), color = palette.textMuted) } },
    )
}
