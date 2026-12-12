param(
  [string]$DshWinUrl = $env:DSH_WIN_URL,
  [string]$DshWinVersion = $env:DSH_WIN_VERSION,
  [string]$DshWinSha512 = $env:DSH_WIN_SHA512,
  [string]$LawVersion = $env:LAW_VERSION,
  [string]$LawCommitSha = $env:LAW_COMMIT_SHA,
  [string]$SuiteRepo = $(if ($env:SUITE_REPO) { $env:SUITE_REPO } else { "realTaki/dsh-for-law" }),
  [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"

if (-not $DshWinUrl) { throw "DSH_WIN_URL is required" }
if (-not $DshWinVersion) { throw "DSH_WIN_VERSION is required" }
if (-not $LawVersion) { throw "LAW_VERSION is required" }
if (-not $LawCommitSha) { throw "LAW_COMMIT_SHA is required" }

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
if (-not $OutDir) { $OutDir = Join-Path $RepoRoot "dist-installer" }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$WorkDir = Join-Path $env:TEMP ("dsh-law-win-build-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null

try {
  $PackDir = Join-Path $WorkDir "pack"
  New-Item -ItemType Directory -Force -Path $PackDir | Out-Null
  Write-Host "[build-windows] Packing @dsh-for-law/legal-suite tarball..."
  Push-Location $RepoRoot
  try {
    $packOutput = & npm pack --pack-destination $PackDir
    if ($LASTEXITCODE -ne 0) { throw "npm pack failed with exit code $LASTEXITCODE" }
    $TgzName = ($packOutput | Select-Object -Last 1).Trim()
  } finally {
    Pop-Location
  }
  $TgzPath = Join-Path $PackDir $TgzName
  if (-not (Test-Path -LiteralPath $TgzPath -PathType Leaf)) { throw "Expected tarball not found at $TgzPath" }
  & node (Join-Path $RepoRoot "scripts\sync-rm2trash.mjs") --verify-archive $TgzPath
  if ($LASTEXITCODE -ne 0) { throw "rm2trash tarball verification failed with exit code $LASTEXITCODE" }

  $UpstreamExe = Join-Path $WorkDir "deepseek-harness-upstream.exe"
  Write-Host "[build-windows] Downloading official DeepSeek Harness Windows installer..."
  Invoke-WebRequest -Uri $DshWinUrl -OutFile $UpstreamExe -UseBasicParsing

  if ($DshWinSha512) {
    Write-Host "[build-windows] Verifying upstream SHA-512..."
    $sha512 = [System.Security.Cryptography.SHA512]::Create()
    try {
      $stream = [System.IO.File]::OpenRead($UpstreamExe)
      try {
        $actual = [Convert]::ToBase64String($sha512.ComputeHash($stream))
      } finally {
        $stream.Dispose()
      }
    } finally {
      $sha512.Dispose()
    }
    if ($actual -ne $DshWinSha512) {
      throw "SHA-512 mismatch! Expected: $DshWinSha512, Actual: $actual"
    }
    Write-Host "[build-windows] SHA-512 verified."
  }

  # Locate Inno Setup compiler (pre-installed on GitHub Actions windows-latest).
  $Iscc = @(
    (Get-Command ISCC.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source),
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    "C:\Program Files\Inno Setup 6\ISCC.exe"
  ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

  if (-not $Iscc) {
    throw "Inno Setup (ISCC.exe) not found. Install Inno Setup 6 first."
  }

  $BaseName = "DSH-Legal-Suite-$LawVersion-dsh-$DshWinVersion-win-x64"
  $IssFile = Join-Path $ScriptDir "windows\installer.iss"
  Write-Host "[build-windows] Compiling Inno Setup installer: $BaseName.exe"

  & $Iscc `
    "/DLawVersion=$LawVersion" `
    "/DDshVersion=$DshWinVersion" `
    "/DSuiteRepo=$SuiteRepo" `
    "/DSuiteCommitSha=$LawCommitSha" `
    "/DUpstreamExePath=$UpstreamExe" `
    "/DSuiteTgzPath=$TgzPath" `
    "/DSuiteTgzName=$TgzName" `
    "/DOutputDir=$OutDir" `
    "/DOutputBaseName=$BaseName" `
    $IssFile

  if ($LASTEXITCODE -ne 0) { throw "ISCC.exe failed with exit code $LASTEXITCODE" }

  $FinalExe = Join-Path $OutDir "$BaseName.exe"

  # Optional Windows Authenticode signing.
  if ($env:WINDOWS_CERT_BASE64) {
    Write-Host "[build-windows] Signing $FinalExe..."
    $PfxPath = Join-Path $WorkDir "codesign.pfx"
    [System.IO.File]::WriteAllBytes($PfxPath, [Convert]::FromBase64String($env:WINDOWS_CERT_BASE64))
    $SignTool = Get-ChildItem -Path "C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe" -ErrorAction SilentlyContinue |
      Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
    if (-not $SignTool) { throw "signtool.exe not found" }
    $TimestampUrl = if ($env:WINDOWS_TIMESTAMP_URL) { $env:WINDOWS_TIMESTAMP_URL } else { "http://timestamp.digicert.com" }
    & $SignTool sign /f $PfxPath /p $env:WINDOWS_CERT_PASSWORD /fd SHA256 /tr $TimestampUrl /td SHA256 $FinalExe
    if ($LASTEXITCODE -ne 0) { throw "signtool failed with exit code $LASTEXITCODE" }
  } else {
    Write-Host "[build-windows] Skipping code signing (WINDOWS_CERT_BASE64 not set)."
  }

  $Hash = (Get-FileHash -Path $FinalExe -Algorithm SHA256).Hash.ToLowerInvariant()
  "$Hash  $BaseName.exe" | Set-Content -Path "$FinalExe.sha256" -Encoding ASCII
  Write-Host "[build-windows] Built: $FinalExe"
  Write-Host "$Hash  $BaseName.exe"
} finally {
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $WorkDir
}
