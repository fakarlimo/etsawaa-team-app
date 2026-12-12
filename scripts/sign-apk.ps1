# Signs an APK built on GitHub (unsigned or debug-signed) with the company release key.
# The password is unlocked from Windows DPAPI and never printed.
# Usage: powershell -File scripts/sign-apk.ps1 -In <apk> [-Out dist-apk/etsawaa-team.apk]
param([Parameter(Mandatory)][string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Out) { $Out = "$root\dist-apk\etsawaa-team.apk" }
$sign = 'H:\Android\signing\etsawaa-mail-firebase'
$cred = Get-Content "$sign\credentials.json" -Raw | ConvertFrom-Json
$pass = [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $cred.passwordDpapi)).Password
$tools = 'H:\Android\sdk\build-tools\37.0.0'
$env:JAVA_HOME = 'H:\Android\jdk-21'
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
New-Item -ItemType Directory -Force (Split-Path -Parent $Out) | Out-Null
$aligned = "$Out.aligned"
& "$tools\zipalign.exe" -f -p 4 $In $aligned
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }
$env:ETSAWAA_SIGN_PASS = $pass
try {
  & "$tools\apksigner.bat" sign --ks "$sign\etsawaa-mail-firebase.jks" --ks-key-alias $cred.alias `
    --ks-pass env:ETSAWAA_SIGN_PASS --key-pass env:ETSAWAA_SIGN_PASS --out $Out $aligned
  if ($LASTEXITCODE -ne 0) { throw 'apksigner failed' }
} finally { Remove-Item Env:ETSAWAA_SIGN_PASS -ErrorAction SilentlyContinue; Remove-Item $aligned -ErrorAction SilentlyContinue }
& "$tools\apksigner.bat" verify --print-certs $Out | Select-String 'SHA-256'
Write-Output "APK: $Out ($([math]::Round((Get-Item $Out).Length/1MB,1)) MB)"
