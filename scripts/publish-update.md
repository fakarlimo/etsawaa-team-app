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

## Caddy reload (if the route ever changes)

The container hashes its proxy password at start, so a reload must do the same:

```
docker exec supabase-caddy sh -c 'export PROXY_AUTH_PASSWORD=$(caddy hash-password --plaintext "$PROXY_AUTH_PASSWORD") && caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile'
```
