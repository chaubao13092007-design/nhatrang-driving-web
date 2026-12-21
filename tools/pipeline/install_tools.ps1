<#
.SYNOPSIS
  Bootstrap official Win64 CLI tools for Phase 0 Asset Pipeline into tools/bin/:
    - gltfpack.exe (zeux/meshoptimizer)
    - ktx.exe & toktx.exe (KhronosGroup/KTX-Software)

.DESCRIPTION
  Downloads official Win64 releases from GitHub into tools/bin/ (gitignored).
  Fails loudly if tools cannot be installed or verified (no silent WebP fallback).
#>
[CmdletBinding()]
param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot  = Split-Path -Parent (Split-Path -Parent $ScriptDir)
$BinDir    = Join-Path $RepoRoot 'tools\bin'
$TmpDir    = Join-Path $BinDir '_tmp'

New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

$GltfpackExe = Join-Path $BinDir 'gltfpack.exe'
$KtxDir      = Join-Path $BinDir 'ktx'
$KtxExe      = Join-Path $KtxDir 'bin\ktx.exe'
$ToktxExe    = Join-Path $KtxDir 'bin\toktx.exe'

function Find-SevenZip {
    $cmd = Get-Command 7z -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($p in @(
        'C:\Program Files\7-Zip\7z.exe',
        'C:\Program Files (x86)\7-Zip\7z.exe'
    )) {
        if (Test-Path $p) { return $p }
    }
    return $null
}

# 1. Install gltfpack.exe (zeux/meshoptimizer v1.3)
if ($Force -or -not (Test-Path $GltfpackExe)) {
    Write-Host '[1/2] Downloading gltfpack (zeux/meshoptimizer v1.3 Win64)...' -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null
    $zipPath = Join-Path $TmpDir 'gltfpack-windows.zip'
    $url = 'https://github.com/zeux/meshoptimizer/releases/download/v1.3/gltfpack-windows.zip'
    Invoke-WebRequest -Uri $url -OutFile $zipPath -UseBasicParsing
    $extractDir = Join-Path $TmpDir 'gltfpack'
    if (Test-Path $extractDir) { Remove-Item -Recurse -Force $extractDir }
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
    $found = Get-ChildItem -Path $extractDir -Recurse -Filter 'gltfpack.exe' | Select-Object -First 1
    if (-not $found) { throw 'gltfpack.exe not found inside gltfpack-windows.zip' }
    Copy-Item -Path $found.FullName -Destination $GltfpackExe -Force
    Write-Host "    Installed: $GltfpackExe" -ForegroundColor Green
} else {
    Write-Host "[1/2] gltfpack.exe already present: $GltfpackExe" -ForegroundColor Green
}

# 2. Install KTX-Software (KhronosGroup/KTX-Software v4.4.2 Win64)
if ($Force -or -not ((Test-Path $KtxExe) -or (Test-Path $ToktxExe))) {
    Write-Host '[2/2] Downloading KTX-Software (KhronosGroup/KTX-Software v4.4.2 Win64)...' -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null
    $exePath = Join-Path $TmpDir 'KTX-Software-4.4.2-Windows-x64.exe'
    $url = 'https://github.com/KhronosGroup/KTX-Software/releases/download/v4.4.2/KTX-Software-4.4.2-Windows-x64.exe'
    if ($Force -or -not (Test-Path $exePath)) {
        Invoke-WebRequest -Uri $url -OutFile $exePath -UseBasicParsing
    }
    if (Test-Path $KtxDir) { Remove-Item -Recurse -Force $KtxDir }
    New-Item -ItemType Directory -Force -Path $KtxDir | Out-Null

    $sevenZip = Find-SevenZip
    if ($sevenZip) {
        Write-Host "    Extracting NSIS package portably via 7-Zip ($sevenZip)..."
        & $sevenZip x -y "-o$KtxDir" $exePath | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "7-Zip extraction failed with exit code $LASTEXITCODE" }
    } else {
        Write-Host '    7-Zip not found; running silent NSIS installer to tools/bin/ktx...'
        $proc = Start-Process -FilePath $exePath -ArgumentList "/S", "/D=$KtxDir" -Wait -PassThru
        if ($proc.ExitCode -ne 0) {
            throw "KTX-Software installer failed with exit code $($proc.ExitCode). Install 7-Zip or KTX-Software manually."
        }
    }

    # Normalize layout in case files extracted to root or bin/
    if (-not (Test-Path $KtxExe)) {
        $f = Get-ChildItem -Path $KtxDir -Recurse -Filter 'ktx.exe' | Select-Object -First 1
        if ($f) { $KtxExe = $f.FullName }
    }
    if (-not (Test-Path $ToktxExe)) {
        $f = Get-ChildItem -Path $KtxDir -Recurse -Filter 'toktx.exe' | Select-Object -First 1
        if ($f) { $ToktxExe = $f.FullName }
    }
    if (-not (Test-Path $KtxExe) -and -not (Test-Path $ToktxExe)) {
        throw "Neither ktx.exe nor toktx.exe found after extracting KTX-Software into $KtxDir"
    }
    Write-Host "    Installed KTX-Software into: $KtxDir" -ForegroundColor Green
} else {
    Write-Host "[2/2] KTX-Software already present: $KtxDir" -ForegroundColor Green
}

# Cleanup temporary downloads
if (Test-Path $TmpDir) {
    Remove-Item -Recurse -Force $TmpDir
}

# 3. Verify binaries actually run
Write-Host "`nVerifying installed CLI tools..." -ForegroundColor Cyan
$prevEAP = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$gpOut = & $GltfpackExe -h 2>&1 | ForEach-Object { "$_" } | Select-Object -First 2
$gpJoined = ($gpOut -join ' ').Trim()
if (-not ($gpJoined -match 'gltfpack')) {
    $ErrorActionPreference = $prevEAP
    throw "gltfpack.exe verification failed: $gpJoined"
}
Write-Host "  gltfpack: $gpJoined" -ForegroundColor Green

if (Test-Path $KtxExe) {
    $ktxVer = & $KtxExe --version 2>&1 | ForEach-Object { "$_" }
    $ktxCode = $LASTEXITCODE
    if ($ktxCode -ne 0) {
        $ErrorActionPreference = $prevEAP
        throw "ktx.exe failed to run (exit $ktxCode): $($ktxVer -join ' ')"
    }
    Write-Host ("  ktx:      " + ($ktxVer -join ' ').Trim()) -ForegroundColor Green
}
if (Test-Path $ToktxExe) {
    $toktxVer = & $ToktxExe --version 2>&1 | ForEach-Object { "$_" }
    $toktxCode = $LASTEXITCODE
    if ($toktxCode -ne 0) {
        $ErrorActionPreference = $prevEAP
        throw "toktx.exe failed to run (exit $toktxCode): $($toktxVer -join ' ')"
    }
    Write-Host ("  toktx:    " + ($toktxVer -join ' ').Trim()) -ForegroundColor Green
}
$ErrorActionPreference = $prevEAP
Write-Host 'All Phase 0 CLI tools ready!' -ForegroundColor Green
