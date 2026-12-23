# Calls work, asked by the owner 2026-12-23 (approved: finish and PUBLISH while they sleep)

Owner's words, in short: calls do not arrive unless the app is open; must behave like WhatsApp/Messenger (own ringtone, ring and answer from outside, answer opens the app). Notifications must have our own tone too. iPhone (Moamen) heard Maykel (Android) but Maykel did not hear Moamen. Cannot switch off the loudspeaker / cannot listen from the earpiece; mute does not work; call icons are unclear. Look for other problems and fix them. After publishing, wait: more comments are coming.

## Facts found
- Moamen = iPhone (app 3.4.0 + OTA, sideloaded, no Apple push). Only Maykel's Android is registered for rings. push_devices rows of Mina and Moamen are from the old mail app (1.1.0). Sohaila uses the app on Android but has no push_devices row.
- expo-audio ringback sets the iOS session to `ambient` and deactivates it when it stops: kills the call mic on iPhone.
- Android had no foreground service: the app was suspended mid call (22 Dec 18:06, no polls for 21 s), then the server cancelled the ringing call when the caller's phone reconnected (call_webhook 'left' settles at once). Server part belongs to the Hug session.
- answer() while in another call: closeTimer (1.6 s) closed the NEW call. sync() 'missing' never counts to 2 (same data reference). registerPush never retried. type 'token' ignored. OTA popup shows during calls.
- FCM `staff_notification` data messages are ignored by the native service (no notification shown on Android).

## Steps
- [ ] 1 JS audio/mic/speaker fixes
- [ ] 2 Android native: foreground service, proximity, lock screen reset, notifications with own tone
- [ ] 3 iPhone native: stay alive in background + CallKit ring
- [ ] 4 own tone for notifications (both)
- [ ] 5 clearer call icons
- [ ] 6 other bugs
- [ ] 7 tsc, eslint, check-strings, screenshots, commit
- [ ] 8 version 3.7.0 build 26, push fak expo, CI, sign APK, publish APK + IPA + latest.json, OTA for 3.6.0/3.5.0/3.4.0
