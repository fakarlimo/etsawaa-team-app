param(
    [switch]$InitializeSigning,
    [string]$SigningDirectory = 'H:\Android\signing\etsawaa-mail-firebase'
)
$ErrorActionPreference = 'Stop'
# The Hug publishable key (public, ships in the website bundle) is read from the portal's local env file, never printed.
if (-not $env:ETSAWAA_STAFF_KEY) {
    $staffEnv = Join-Path $PSScriptRoot '..\..\etsawaa employ new\.env.local'
    if (Test-Path -LiteralPath $staffEnv) {
        $line = Get-Content -LiteralPath $staffEnv | Where-Object { $_ -match '^VITE_SUPABASE_PUBLISHABLE_KEY=' } | Select-Object -First 1
        if ($line) { $env:ETSAWAA_STAFF_KEY = $line.Split('=', 2)[1].Trim().Trim('"') }
    }
}
if (-not $env:ETSAWAA_STAFF_KEY) { throw 'ETSAWAA_STAFF_KEY is required (Hug sign-in)' }
if (-not $env:ETSAWAA_STAFF_URL) { $env:ETSAWAA_STAFF_URL = 'https://hug-api.etsawaa.com' }
$env:ANDROID_HOME = 'H:\Android\sdk'
$env:GRADLE_USER_HOME = Join-Path $env:USERPROFILE '.gradle'
$env:JAVA_HOME = @('C:\Program Files\Eclipse Adoptium\jdk-21.0.13.9-hotspot', 'H:\Android\jdk-21') | Where-Object { Test-Path (Join-Path $_ 'bin\java.exe') } | Select-Object -First 1
if (!$env:JAVA_HOME) { throw 'JDK 21 not found' }
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$credentialsPath = Join-Path $SigningDirectory 'credentials.json'
$keystore = Join-Path $SigningDirectory 'etsawaa-mail-firebase.jks'
if ($InitializeSigning) {
    if ((Test-Path -LiteralPath $keystore) -or (Test-Path -LiteralPath $credentialsPath)) {
        throw 'Signing material already exists; run without -InitializeSigning.'
    }
    New-Item -ItemType Directory -Path $SigningDirectory -Force | Out-Null
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls.exe $SigningDirectory /inheritance:r /grant:r "*${sid}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not protect signing directory' }
    $randomBytes = [byte[]]::new(48)
    [Security.Cryptography.RandomNumberGenerator]::Fill($randomBytes)
    $password = [Convert]::ToBase64String($randomBytes)
    $protectedPassword = ConvertFrom-SecureString (ConvertTo-SecureString $password -AsPlainText -Force)
    $env:ETSAWAA_KEYSTORE_PASSWORD = $password
    & $keytool -genkeypair -keystore $keystore -storetype PKCS12 -alias etsawaa_mail -keyalg RSA -keysize 4096 -validity 10000 -storepass:env ETSAWAA_KEYSTORE_PASSWORD -dname 'CN=Etsawaa Mail, OU=Engineering, O=Etsawaa, L=Cairo, C=EG'
    if ($LASTEXITCODE -ne 0) { throw 'Signing key generation failed' }
    @{alias='etsawaa_mail';passwordDpapi=$protectedPassword} | ConvertTo-Json | Set-Content -LiteralPath $credentialsPath -Encoding utf8
}
if (!(Test-Path -LiteralPath $credentialsPath)) { throw "Missing signing credentials: $credentialsPath" }
$credentials = Get-Content -LiteralPath $credentialsPath -Raw | ConvertFrom-Json
$securePassword = ConvertTo-SecureString $credentials.passwordDpapi
$password = [PSCredential]::new('signing', $securePassword).GetNetworkCredential().Password
$env:ETSAWAA_KEYSTORE_PATH = $keystore
$env:ETSAWAA_KEYSTORE_PASSWORD = $password
$env:ETSAWAA_KEY_ALIAS = $credentials.alias
$env:ETSAWAA_KEY_PASSWORD = $password
try {
    $certInfo = & $keytool '-J-Duser.language=en' -list -v -keystore $keystore -alias $credentials.alias -storepass:env ETSAWAA_KEYSTORE_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw 'Cannot unlock signing key' }
    $certMatch = [regex]::Match(($certInfo -join "`n"), 'SHA256:\s*([0-9A-Fa-f:]+)')
    if (!$certMatch.Success) { throw 'Cannot determine signing certificate' }
    $env:ETSAWAA_PINNED_CERT_SHA256 = $certMatch.Groups[1].Value.Replace(':','').ToLowerInvariant()
    Push-Location $PSScriptRoot
    try {
        & .\gradlew.bat :shared:testDebugUnitTest :androidApp:testDebugUnitTest :androidApp:assembleRelease --console=plain
        if ($LASTEXITCODE -ne 0) { throw 'Release build failed' }
        $gradleText = Get-Content 'gradle/libs.versions.toml' -Raw
        $version = [regex]::Match($gradleText, 'appVersionName = "([^"]+)"').Groups[1].Value
        $output = Join-Path $PSScriptRoot "dist/etsawaa-team-v$version.apk"
        Copy-Item 'androidApp/build/outputs/apk/release/androidApp-release.apk' $output -Force
        & "$env:ANDROID_HOME\build-tools\35.0.0\apksigner.bat" verify --print-certs $output
        if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed' }
        Write-Output "Signed release: $output"
        Get-FileHash -LiteralPath $output -Algorithm SHA256
    } finally { Pop-Location }
} finally {
    Remove-Item Env:ETSAWAA_KEYSTORE_PASSWORD, Env:ETSAWAA_KEY_PASSWORD -ErrorAction SilentlyContinue
    $password = $null
}
