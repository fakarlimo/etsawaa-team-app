# Android production releases

The app uses https://mail.etsawaa.com and Firebase project `etsawaa-mail`.
The Firebase Android configuration is `androidApp/google-services.json` (ignored by Git).
The server service-account JSON is mounted read-only at
`/run/secrets/firebase-service-account.json` in `webmail`; its host location is
`/opt/mail/secrets/firebase-service-account.json`.

## Build

Run `./build-release.ps1` from PowerShell. It reuses the existing signing key.
Do not run the old `H:/Android/tmp/build-signed-release.ps1`: that script deletes
and regenerates its signing key with an unsaved random password.

The replacement key and encrypted password are stored outside the repository in
`H:/Android/signing/etsawaa-mail-firebase/`, restricted to the Windows user and SYSTEM.
`credentials.json` contains a DPAPI-encrypted password; decryption requires the
same Windows account. Back up the key and credentials securely, and export the
password to your password manager before migrating Windows accounts or computers.
Do not commit or share either signing material or the Firebase service-account key.

## Version 1.0.1 (code 2)

Includes Firebase Cloud Messaging configuration. Its signing key differs from
the original 1.0.0 APK because the old key's password was not retained.
Existing 1.0.0 installs must be uninstalled before installing 1.0.1.
This clears local sessions/cache/drafts; synchronize any pending work first.
Mail already stored on the server remains available after signing in again.
Future versions must reuse the replacement key.

Replacement signing certificate SHA-256:
`CB:91:FD:0B:E1:3B:61:AE:1D:E9:9E:0E:F0:37:23:EB:A0:C3:63:A2:A7:C0:39:40:73:FF:01:06:52:FD:DD:4C`.

## Verification

`:shared:testDebugUnitTest`: 14 tests passed after adding Firebase configuration.
Server checks: HTTPS login, bootstrap/mailboxes, settings read, token refresh/logout,
protected web download, APK checksum, and Firebase OAuth + FCM validate-only request.
Actual push delivery requires the new APK installed on a Google Play enabled device,
mailbox login, notification permission, and a registered FCM device token.
