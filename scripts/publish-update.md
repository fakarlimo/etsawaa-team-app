# Publishing an app update

The app reads `https://apps.etsawaa.com/team-app/latest.json` when it opens (and again when it
comes back after 6 hours). If `build` is higher than the installed build, it shows
«يوجد إصدار جديد من التطبيق» with a download button (src/features/update/UpdateCheck.tsx).

Files live on the VPS in `/opt/supabase/volumes/proxy/caddy/team-app/` (served by supabase-caddy,
route in `etsawaa-apps.caddy`, `handle_path /team-app/*`).

## Steps for a release (after the APK and IPA are built)

1. Upload the signed APK:
   `scp -i ~/.ssh/etsawa_vps dist-apk/etsawaa-team-X.Y.Z.apk root@77.216.145.160:/opt/supabase/volumes/proxy/caddy/team-app/`
2. Point the fixed Android link (used by the Hug website) at the new file:
   `ssh ... 'cd /opt/supabase/volumes/proxy/caddy/team-app && ln -sfn etsawaa-team-X.Y.Z.apk etsawaa-team.apk'`
   -> https://apps.etsawaa.com/team-app/etsawaa-team.apk always downloads the newest APK.
   Publish the IPA on apps.etsawaa.com as before (apps row 775f6678).
3. Only then update `latest.json` in the same folder (LF line endings):

```json
{
  "version": "X.Y.Z",
  "build": 21,
  "android": "https://apps.etsawaa.com/team-app/etsawaa-team-X.Y.Z.apk",
  "ios": "https://apps.etsawaa.com",
  "notes_ar": "ما الجديد، بجملة أو جملتين.",
  "notes_en": "What is new, in one or two sentences.",
  "required": false
}
```

- `build` must equal the new `ios.buildNumber` / `android.versionCode` in app.json.
- `required: true` hides «لاحقًا» (use only when the old version no longer works).
- «لاحقًا» hides the notice for 24 hours for that build.
- Keep the previous APK for a while, then delete old ones to save disk.

## Over-the-air update (no new version, no install)

From 3.4.0 the app has expo-updates with its own server (free, self-hosted). For a change in
screens or JavaScript only, nothing is installed and the version does not change: the app
downloads the update in the background and shows «يوجد تحديث جاهز» with «إعادة التشغيل للتحديث»
(src/features/update/OtaUpdate.tsx). It never offers the restart during a meeting.

- Runtime version = app.json `version` (policy `appVersion`). An update reaches only installs of
  that exact version. Do NOT bump the version for an OTA update.
- A native change (new library, permission, plugin, app.json native field) needs a full build
  with a NEW version; that version starts with no OTA updates.

Steps:

1. `node scripts/ota-publish.mjs` (runs `expo export`, writes `ota-out/<version>/`).
2. Upload: `tar -C ota-out -cf - . | ssh -i ~/.ssh/etsawa_vps root@77.216.145.160 'mkdir -p /opt/supabase/volumes/proxy/caddy/team-app/updates && tar -xf - -C /opt/supabase/volumes/proxy/caddy/team-app/updates'`
   The manifests are replaced last by tar order is not guaranteed; if in doubt upload `files/`
   first, then the two `manifest.json` files.
3. Check: `curl -s -H 'expo-platform: android' -H 'expo-runtime-version: X.Y.Z' -H 'expo-protocol-version: 1' https://apps.etsawaa.com/team-app/updates/manifest | head -c 300`
4. Delete `dist-ota/` and `ota-out/` locally. Old files under `updates/<version>/files/` can be
   removed once the next update is out.
5. Undo an update: put the previous `manifest.json` files back (keep a copy before step 2).

Server route (etsawaa-apps.caddy, inside `handle_path /team-app/*`): `/updates/manifest` is
rewritten by the `expo-platform` and `expo-runtime-version` headers to
`/updates/<version>/<platform>/manifest.json`, with `expo-protocol-version: 1`,
`expo-sfv-version: 0` and `cache-control: private, max-age=0`; when there is no manifest for that
version it answers 204 (no update).

## Caddy reload (if the route ever changes)

The container hashes its proxy password at start, so a reload must do the same:

```
docker exec supabase-caddy sh -c 'export PROXY_AUTH_PASSWORD=$(caddy hash-password --plaintext "$PROXY_AUTH_PASSWORD") && caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile'
```

## Two runtimes since 3.5.0 (2026-12-22)

3.5.0 (build 24) added native call rings for Android only. `latest.json` lists only the Android
file, so iPhones are not asked to install and stay on 3.4.0. Every over-the-air update must
therefore be published twice, from the same code:

1. `node scripts/ota-publish.mjs` (runtime 3.5.0), upload, check.
2. `OTA_RUNTIME=3.4.0 node scripts/ota-publish.mjs` (runtime 3.4.0), upload, check.

The calls code checks whether the native ring module exists, so the same bundle runs on both.

## Three runtimes since 3.6.0 (2026-12-22)

3.6.0 (build 25) is Android only: new launcher icon and splash. iPhones stay on 3.4.0 with the old
icon until the owner asks for a new IPA. Publish every over-the-air update for 3.6.0 (default),
`OTA_RUNTIME=3.5.0` (Android phones that have not installed 3.6.0 yet) and `OTA_RUNTIME=3.4.0`
(iPhones). Upload `files/` first, then the manifests.

## Four runtimes since 3.7.0 (2026-12-23)

3.7.0 (build 26) is a full build for Android and iPhone: calls ring outside the app, the call service,
our own notification tone. `latest.json` offers both files again. Publish every over-the-air update for
3.7.0 (default), 3.6.0, 3.5.0 and 3.4.0. The bundles are the same, so build them once:

1. `node scripts/ota-publish.mjs`
2. `OTA_REUSE=1 OTA_RUNTIME=3.6.0 node scripts/ota-publish.mjs`, then 3.5.0 and 3.4.0 the same way.

New native functions must stay optional in JavaScript (`callsNative?.fn?.()`), because older installs lack them.

If this computer is short of memory (hermesc exits with 3765269347), build on GitHub instead: push the commit to the
`ota` branch of `fak` and download the `ota-out` artifact (.github/workflows/ota.yml).

## Five runtimes since 3.8.0 (2026-12-23)

3.8.0 (build 27) is a full build for Android and iPhone: a closed Android phone tells the caller that it rings.
Over-the-air updates now go to 3.8.0, 3.7.0, 3.6.0, 3.5.0 and 3.4.0. `.github/workflows/ota.yml` builds all five.

## Three Android files since 3.9.0 (2026-12-25)

The Android build makes three APKs (plugins/withReleaseSigning.js), with compressed native libraries:

- `app-arm64-v8a-release.apk` -> `etsawaa-team-X.Y.Z-64.apk`: current phones, the smallest useful file.
- `app-armeabi-v7a-release.apk` -> `etsawaa-team-X.Y.Z-32.apk`: old 32-bit phones only.
- `app-universal-release.apk` -> `etsawaa-team-X.Y.Z.apk`: every phone.

Sign and upload all three. Links that never change: `etsawaa-team.apk` (every phone), `etsawaa-team-64.apk`,
`etsawaa-team-32.apk`. `latest.json` has `android` (every phone, also read by apps without the choice),
`android64` and `android32`; the app picks one by the phone's CPU (UpdateCheck.tsx).

Over-the-air updates now go to 3.9.0, 3.8.0, 3.7.0, 3.6.0, 3.5.0 and 3.4.0. `.github/workflows/ota.yml` builds only
the older five; add 3.9.0 there for the first update after this release.
