# Etsawaa Team app: build plan

One Android app (package stays `com.etsawaa.mail`, same signing key, so it installs over the mail app)
that holds the staff portal and the company mail. Name: "فريق اتسوء" on Arabic phones, "Etsawaa Team" on English phones.
Design: the approved canvas (dark hero, warm paper background, floating black bottom bar, red action colour),
in both light and dark mode. Native screens only (Jetpack Compose). iPhone comes later as an IPA (sideload), so
business rules stay in the server and the app keeps a thin data layer that is easy to port.

## Accounts

- Two separate links, each with its own email and password: the staff portal (Supabase, project in
  `etsawaa employ new`) and the mail (`mail.etsawaa.com` mobile API, existing code).
- The app opens only after both are linked. Each link can be removed from "My account"; removing one returns to
  the linking screen.
- Staff portal sign-in: email + password, then the two-factor step (verify, first-time setup with QR/setup key,
  required recovery question, recovery by email code + question). Same rules as the website, no skipping.
- Two profiles, shown as two sections of "My account": portal profile (photo, personal details, preferences,
  security, my rating, ID documents, notification preferences) and mail profile (display name, signature,
  auto-reply, mail password, setup for other apps).

## Roles and page permissions

- One page registry: every portal page has an id, an icon, a title, and the roles that may see it
  (administrator, sales manager, employee), copied from the website menu.
- A permission gate wraps every page: hidden from menus when not allowed; opening it anyway (deep link, old
  notification) shows "You do not have permission to open this page."
- Ready for the coming admin-controlled permissions: the registry reads an optional server list of hidden pages
  per role/user. When the server adds it, only the loader changes.

## Screens (all website pages, none left out)

- Linking: start, portal sign-in, two-factor, recovery, mail sign-in.
- Shell: top bar with language and a round light/dark button on every main page; floating bottom bar on phones,
  side rail on tablets, unfolded foldables and landscape.
- Mail: inbox, folders, reader (images blocked by default, attachments), actions (unread, move, spam, delete
  forever), compose/reply/forward with attachments, search, mail settings.
- Portal, everyone: home, notifications, merchants (list, filters, detail with comments, links, contacts,
  appointments, voice notes, photo posts, history; add/edit; status change; duplicate review request),
  calendar (book, record outcome, cancel), attendance, my earnings, target and performance, my rating,
  shipping, packaging, my requests, profile.
- Portal, admins and sales managers: employees, teams, daily rating, salary management, employee requests,
  pay salaries, pay rewards, expenses, subscriptions, finance, reports, users, settings (incl. rating rules and
  messaging), audit log.

## Updates inside the app

- On launch and from "My account", the app asks the server for the latest version (existing mobile API
  `release` endpoint). If newer: a card with "Update"; tapping downloads with a progress bar, verifies the APK
  (same signature + checksum), then opens the phone's installer. Release script uploads the APK + metadata.
- This version is the last one users install by link; every later version arrives through the app.

## Notifications (top priority: must never stop)

- Server push only, like WhatsApp: no periodic polling from the phone.
- Mail: Firebase push (existing). The old 15-minute background sync is removed.
- Portal: new `push_devices` table (FCM token per user/device, registered after linking, removed on unlink).
  A database trigger on `notifications` inserts queues a push job; the `jobs` edge function sends it through
  Firebase Cloud Messaging (HTTP v1) as a high-priority message that carries the title and text, so the phone
  shows it even when the app is closed. The Firebase service-account key is copied from the mail server into
  Supabase secrets by a script, never printed.
- Catch-up only when the app opens (and when the FCM token changes): one request for anything unread.
- Separate Android channels (mail, work, ratings and payroll, reminders), high importance, sound and
  vibration; tapping opens the right screen.
- Battery: after linking, a clear screen asks to exclude the app from battery optimisation
  (system dialog), with a short note for Xiaomi/Oppo/Samsung auto-start settings; status shown in
  "My account" with a fix button.

## Permissions (asked at the moment they are needed, with a short reason)

- Notifications (Android 13+), on first run.
- Microphone, when recording a voice note on a merchant.
- Photos: the system photo picker (no permission on Android 13+; storage permission on older versions);
  camera only if the user chooses to take a photo.
- Install unknown apps, only when installing an update.
- A denied permission shows a short explanation and a button to open the app's settings.

## Screens and devices

- Window size classes + fold posture (Jetpack WindowManager): compact phone, landscape, tablet, unfolded
  foldable, book posture. Lists and details side by side on wide screens. Not tested on foldables (none in use).

## Order of work

1. Foundation: name, theme tokens (light + dark), theme button, adaptive shell, page registry and gate,
   Supabase client (auth, tables, commands, functions, storage), secure token storage.
2. Linking flow and both sign-ins.
3. Mail screens restyled on the existing logic.
4. Portal pages for everyone.
5. Portal pages for admins.
6. Update flow polish, version 1.1.0, release build.
7. Codex: full test and analysis once its limit resets; Codex fixes; Claude reviews. Second round fixed by Claude.

The work is large; if a session ends before step 5, the remaining admin pages continue next session from
this file.
