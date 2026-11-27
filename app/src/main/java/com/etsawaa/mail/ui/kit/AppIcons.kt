package com.etsawaa.mail.ui.kit

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** Lucide-style stroke icons for the team app, built from 24x24 path data. No emoji anywhere. */
object AppIcons {
    private fun icon(name: String, vararg paths: String, mirror: Boolean = false): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f, autoMirror = mirror)
        for (d in paths) {
            b.addPath(
                pathData = addPathNodes(d),
                fill = null,
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 2f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
        }
        return b.build()
    }

    val Home = icon("Home", "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z")
    val Store = icon("Store", "M3 9 4.5 4h15L21 9", "M4 9v11h16V9", "M9 20v-6h6v6")
    val Calendar = icon("Calendar", "M4 5h16v16H4z", "M8 3v4M16 3v4M4 10h16")
    val Mail = icon("Mail", "M3 5h18v14H3z", "m21 7-9 6-9-6")
    val Menu = icon("Menu", "M4 6h16M4 12h16M4 18h16")
    val Bell = icon("Bell", "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0")
    val Sun = icon("Sun", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41")
    val Moon = icon("Moon", "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z")
    val Languages = icon("Languages", "m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1", "m22 22-5-10-5 10M14 18h6")
    val Back = icon("Back", "M19 12H5M11 6l-6 6 6 6", mirror = true)
    val Chevron = icon("Chevron", "m9 18 6-6-6-6", mirror = true)
    val ChevronDown = icon("ChevronDown", "m6 9 6 6 6-6")
    val Plus = icon("Plus", "M12 5v14M5 12h14")
    val Close = icon("Close", "M18 6 6 18M6 6l12 12")
    val Check = icon("Check", "M20 6 9 17l-5-5")
    val Search = icon("Search", "M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z", "m21 21-4.3-4.3")
    val Filter = icon("Filter", "M22 3H2l8 9.46V19l4 2v-8.54z")
    val Star = icon("Star", "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z")
    val Wallet = icon("Wallet", "M3 7h18v13H3z", "M3 10h18M16 15h2")
    val Target = icon("Target", "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z", "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z")
    val Clipboard = icon("Clipboard", "M8 2h8v4H8z", "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2", "m9 14 2 2 4-4")
    val Truck = icon("Truck", "M2 6h12v10H2z", "M14 10h4l4 4v2h-8", "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z")
    val Package = icon("Package", "m7.5 4.27 9 5.15", "M21 8 12 3 3 8v8l9 5 9-5z", "M3.3 7 12 12l8.7-5M12 22V12")
    val Users = icon("Users", "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75")
    val User = icon("User", "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z")
    val Shield = icon("Shield", "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z", "m9 12 2 2 4-4")
    val Banknote = icon("Banknote", "M2 6h20v12H2z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M6 12h.01M18 12h.01")
    val Gift = icon("Gift", "M3 8h18v4H3z", "M12 8v13M19 12v9H5v-9", "M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5")
    val Card = icon("Card", "M2 5h20v14H2z", "M2 10h20")
    val Repeat = icon("Repeat", "m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14", "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3")
    val Chart = icon("Chart", "M3 3v18h18", "M7 16V9M12 16V5M17 16v-4")
    val Settings = icon("Settings", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z")
    val Activity = icon("Activity", "M22 12h-4l-3 9L9 3l-3 9H2")
    val Phone = icon("Phone", "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z")
    val Link = icon("Link", "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71")
    val Message = icon("Message", "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z")
    val Mic = icon("Mic", "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z", "M19 10v2a7 7 0 0 1-14 0v-2M12 19v3")
    val Image = icon("Image", "M3 3h18v18H3z", "M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "m21 15-5-5L5 21")
    val Play = icon("Play", "m6 3 14 9-14 9z")
    val Pause = icon("Pause", "M6 4h4v16H6zM14 4h4v16h-4z")
    val Trash = icon("Trash", "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2")
    val Edit = icon("Edit", "M12 20h9", "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z")
    val Clock = icon("Clock", "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2")
    val Alert = icon("Alert", "M12 9v4M12 17h.01", "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z")
    val Lock = icon("Lock", "M5 11h14v10H5z", "M7 11V7a5 5 0 0 1 10 0v4")
    val LogOut = icon("LogOut", "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5M21 12H9", mirror = true)
    val Download = icon("Download", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m7 10 5 5 5-5M12 15V3")
    val Upload = icon("Upload", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m17 8-5-5-5 5M12 3v12")
    val File = icon("File", "M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z", "M14 2v6h6")
    val Copy = icon("Copy", "M8 8h14v14H8z", "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2")
    val Battery = icon("Battery", "M2 7h16v10H2z", "M22 11v2", "M6 11v2")
    val Refresh = icon("Refresh", "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", "M21 3v5h-5", "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16", "M8 16H3v5")
    val Eye = icon("Eye", "M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z")
    val EyeOff = icon("EyeOff", "M9.88 9.88a3 3 0 1 0 4.24 4.24", "M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68", "M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61", "M2 2l20 20")
    val History = icon("History", "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5", "M12 7v5l4 2")
    val Archive = icon("Archive", "M3 3h18v5H3z", "M5 8v13h14V8", "M10 12h4")
    val Send = icon("Send", "m22 2-7 20-4-9-9-4z", "M22 2 11 13", mirror = true)
    val Swap = icon("Swap", "M16 3l4 4-4 4", "M20 7H4", "M8 21l-4-4 4-4", "M4 17h16")
    val Info = icon("Info", "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 16v-4M12 8h.01")
    val Id = icon("Id", "M3 5h18v14H3z", "M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M5 16c.5-1.5 1.7-2 3-2s2.5.5 3 2M14 9h4M14 13h4")
}
