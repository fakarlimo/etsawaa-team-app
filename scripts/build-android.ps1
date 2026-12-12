# Builds the signed release APK locally. Password is unlocked from Windows DPAPI and never printed.
# Usage: powershell -File scripts/build-android.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sign = 'H:\Android\signing\etsawaa-mail-firebase'
$cred = Get-Content "$sign\credentials.json" -Raw | ConvertFrom-Json
$secure = ConvertTo-SecureString $cred.passwordDpapi
$pass = [System.Net.NetworkCredential]::new('', $secure).Password

$env:ANDROID_HOME = 'H:\Android\sdk'
$env:JAVA_HOME = 'H:\Android\jdk-21'
$env:GRADLE_USER_HOME = 'H:\Android\gradle-home'
$env:ETSAWAA_STORE_FILE = "$sign\etsawaa-mail-firebase.jks"
$env:ETSAWAA_STORE_PASS = $pass
$env:ETSAWAA_KEY_PASS = $pass
$env:ETSAWAA_KEY_ALIAS = $cred.alias
$env:NODE_ENV = 'production'

# Windows keeps paths under 260 characters and the C++ builds repeat the project path twice,
# so run this from a short copy (hard links, no extra space), e.g. H:\eta\scripts\build-android.ps1.
if ($root.Length -gt 12) { Write-Warning "Long project path ($root): native C++ builds may fail." }
Push-Location "$root\android"
try {
  & .\gradlew.bat assembleRelease --no-daemon --max-workers=2 -x lint
  if ($LASTEXITCODE -ne 0) { throw "gradle failed ($LASTEXITCODE)" }
} finally {
  Pop-Location
  Remove-Item Env:ETSAWAA_STORE_PASS, Env:ETSAWAA_KEY_PASS -ErrorAction SilentlyContinue
}
$apk = Get-ChildItem "$root\android\app\build\outputs\apk\release\*.apk" | Select-Object -First 1
New-Item -ItemType Directory -Force "$root\dist-apk" | Out-Null
$out = "$root\dist-apk\etsawaa-team.apk"
Copy-Item $apk.FullName $out -Force
Write-Output "APK: $out ($([math]::Round((Get-Item $out).Length/1MB,1)) MB)"
