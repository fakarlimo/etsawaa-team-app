# Calls work, asked by the owner 2026-12-23 (approved: finish and PUBLISH while they sleep)

Owner's words, in short: calls do not arrive unless the app is open; must behave like WhatsApp/Messenger (own ringtone, ring and answer from outside, answer opens the app). Notifications must have our own tone too. iPhone (Moamen) heard Maykel (Android) but Maykel did not hear Moamen. Cannot switch off the loudspeaker / cannot listen from the earpiece; mute does not work; call icons are unclear. Look for other problems and fix them. After publishing, wait: more comments are coming.

## Facts found
- Moamen = iPhone (app 3.4.0 + OTA, sideloaded, no Apple push). Only Maykel's Android is registered for rings. push_devices rows of Mina and Moamen are from the old mail app (1.1.0). Sohaila uses the app on Android but has no push_devices row.
- expo-audio ringback sets the iOS session to `ambient` and deactivates it when it stops: kills the call mic on iPhone.
- Android had no foreground service: the app was suspended mid call (22 Dec 18:06, no polls for 21 s), then the server cancelled the ringing call when the caller's phone reconnected (call_webhook 'left' settles at once). Server part belongs to the Hug session.
- answer() while in another call: closeTimer (1.6 s) closed the NEW call. sync() 'missing' never counts to 2 (same data reference). registerPush never retried. type 'token' ignored. OTA popup shows during calls.
- FCM `staff_notification` data messages are ignored by the native service (no notification shown on Android).

## Steps
- [x] 1 JS (commit 6183026) audio/mic/speaker fixes
- [x] 2 Android native: foreground service, proximity, lock screen reset, notifications with own tone
- [x] 3 iPhone native: stay alive in background + CallKit ring
- [x] 4 own tone for notifications (both)
- [x] 5 clearer call icons
- [x] 6 other bugs
- [x] 7 tsc, eslint, check-strings, screenshots, commit
- [x] 8 version 3.7.0 build 26, push fak expo, CI, sign APK, publish APK + IPA + latest.json, OTA for 3.6.0/3.5.0/3.4.0

## Design decided for the remaining steps
CallHost.tsx (JS): sync effect depends on active.dataUpdatedAt; after handling a live onCallAction call takeLaunchAction() so it is not replayed; `answer` now returns boolean: on false un-hide the incoming screen; onCallPush type 'token' -> registerPush; retry registerPush on foreground until registered; poll every 3 s while incoming; when native push is registered ring in JS only while AppState is active, and cancelCall(id) when JS starts ringing (no double ring); status text: ringing + call.status live = Connecting; keep the screen awake during a call with requireOptionalNativeModule('ExpoKeepAwake').
callStore dispose: after stopAudioSession restore setupIOSAudioManagement(true) and the default Android preferredOutputList (bluetooth, headset, speaker, earpiece), else meetings inherit the earpiece.
New string needed: 'Allow the microphone to answer the call.' Mute/speaker buttons may now be enabled while connecting (store supports it).
Android module: CallService (foreground, types microphone + camera when granted, partial wake lock, ongoing notification with Hang up), proximity wake lock when earpiece, reset setShowWhenLocked(false) after the call; staff_notification data message -> show own notification (GET /rest/v1/notifications?id=eq.X&select=title,body,href,kind with the stored token, generic text if it fails), channel etsawaa_notices_v1 with own tone, manifest meta-data default_notification_channel_id (chat_message comes with a notification payload), tap opens href. In front: chat -> JS only.
iPhone module (Swift, same EtsawaaCalls name, needs new IPA): no Apple push, so keep the app alive in background with a silent looping AVAudioPlayer (playback + mixWithOthers, watchdog restart, resume after interruption), JS realtime keeps running (hug.ts must not stopAutoRefresh on iPhone then); ring with a LOCAL notification using a 30 s ringtone .wav (respects the silent switch) with Answer (foreground) / Decline actions, repeated until 45 s; not CallKit (audio session risk that cannot be tested). Own tone for local notices too. Limit: swiping the app away stops it. Do not start silent audio while a call is active.
Tones: ffmpeg is installed; ringtone in assets/sounds/ringtone.mp3; make a short notice tone matching it.
All native calls from JS must be optional (`?.`) because the same JS goes OTA to 3.4.0/3.5.0/3.6.0.
notifications columns: id, recipient_id, kind, title, body, href, read_at, event_key, created_at (realtime is on).
Server report for the Hug session (do not change the server): call_webhook 'left' of the starter while ringing cancels the call at once, so a network reconnect kills the call; needs ~20 s grace.
Disk: C ~240 MB, H ~870 MB free. Release: 3.7.0 build 26 for BOTH Android and iPhone.

Status 23 Dec: code for steps 1-6 written, tsc/eslint/strings clean, version bumped 3.7.0/26, pushed to fak expo to compile. Next: CI green, screenshots of call screen, publish.
Final code: commit d3e6c7b, CI runs 51298690235 (Android) and 51298690353 (iOS). ota-publish.mjs has OTA_REUSE=1. publish370.mjs in the scratchpad publishes the IPA.
Local OTA build fails (no memory, C full): build by pushing HEAD to fak ota branch (ota.yml), artifact ota-out. Leftover H:/tmp-ota could not be deleted (blocked): tell the owner.
OTA for 3.6.0/3.5.0/3.4.0 LIVE (run 51300700500; old manifests /root/team-app-manifests-before-d3e6c7b).
iOS run 51298690353 failed only because GitHub had no free Mac; re-run started, repeat 'gh run rerun' if it happens again.
FOUND: 3.7.0 APK of d3e6c7b has no etsawaa_ringtone (resource shrinker; same fault in 3.5.0/3.6.0). Fixed (R.raw, etsawaa_keep.xml, channel v2). The APK already uploaded to the server is the faulty one and is NOT linked: overwrite it with the new build. iOS keeps run 51298690353.
ANDROID 3.7.0 PUBLISHED (8b0f242, latest.json without ios). Left: IPA from run 51298690353, then add ios to latest.json; memory; cron delete.
ALL DONE 23 Dec 2026: iPhone 3.7.0 published too, latest.json has ios.
