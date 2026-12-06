package com.etsawaa.mail.data

import android.content.Context
import androidx.room.Room

fun openMailDatabase(context: Context): MailDatabase = buildMailDatabase(
    Room.databaseBuilder<MailDatabase>(
        context.applicationContext,
        context.getDatabasePath(MAIL_DATABASE_NAME).absolutePath,
    )
)
