package com.etsawaa.mail.ui.compose

import com.etsawaa.mail.resources.*
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.etsawaa.mail.ui.components.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.domain.EmailAddr
import com.etsawaa.mail.ui.components.SenderAvatar
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette

/** Staff-only directory (system mailboxes are hidden by the server). */
@Composable
internal fun StaffDirectoryPicker(
    load: suspend () -> List<EmailAddr>?,
    onClose: () -> Unit,
    onPick: (EmailAddr) -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    var people by remember { mutableStateOf<List<EmailAddr>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    LaunchedEffect(Unit) {
        val result = load()
        if (result == null) failed = true else people = result.sortedBy { it.displayShort().lowercase() }
    }
    val q = query.trim().lowercase()
    val shown = people.orEmpty().filter { q.isEmpty() || it.email.lowercase().contains(q) || it.name.orEmpty().lowercase().contains(q) }

    AlertDialog(
        onDismissRequest = onClose,
        containerColor = palette.surfaceElevated,
        title = { Text(stringResource(Res.string.staff_directory), color = palette.textPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = query, onValueChange = { query = it }, singleLine = true,
                    placeholder = { Text(stringResource(Res.string.search_staff)) },
                    modifier = Modifier.fillMaxWidth(),
                )
                when {
                    failed -> Text(stringResource(Res.string.error), color = palette.statusDanger)
                    people == null -> Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.Center) { CircularProgressIndicator() }
                    shown.isEmpty() -> Text(stringResource(Res.string.no_staff_found), color = palette.textMuted)
                    else -> LazyColumn(Modifier.heightIn(max = 380.dp)) {
                        items(shown, key = { it.email }) { person ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp).clickable { onPick(person) }.padding(vertical = 4.dp),
                            ) {
                                SenderAvatar(person.name, person.email, size = 32.dp)
                                Column(Modifier.weight(1f)) {
                                    Text(person.displayShort(), color = palette.textPrimary, fontWeight = FontWeight.Bold,
                                        style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(person.email, color = palette.textMuted, style = MaterialTheme.typography.labelSmall, maxLines = 1)
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onClose) { Text(stringResource(Res.string.cancel), color = palette.textMuted) } },
    )
}
