# Builds everything and assembles the ready-to-use folder + zip:
#   package\VODKA-MP\        (node, app, mod, launchers)
#   package\VODKA-MP-<ver>.zip
#
#   powershell -ExecutionPolicy Bypass -File scripts\package.ps1 [-NodeDir D:\dev\node]
param(
  [string]$NodeDir = $(Split-Path (Get-Command node -ErrorAction SilentlyContinue).Source -ErrorAction SilentlyContinue)
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
if (-not $NodeDir -or -not (Test-Path (Join-Path $NodeDir 'node.exe'))) { throw 'node.exe not found: pass -NodeDir' }
$env:Path = "$NodeDir;$env:Path"

Write-Host '== mod (Rust)'
Push-Location (Join-Path $root 'client')
cargo build --release
if ($LASTEXITCODE) { throw 'cargo build failed' }
Pop-Location

Write-Host '== launcher, server, master (TypeScript)'
Push-Location (Join-Path $root 'ts')
npm install --no-audit --no-fund
if ($LASTEXITCODE) { throw 'npm install failed' }
npm run build
if ($LASTEXITCODE) { throw 'npm run build failed' }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
Pop-Location

$out = Join-Path $root 'package\VODKA-MP'
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force "$out\node", "$out\app", "$out\mod" | Out-Null

Copy-Item (Join-Path $NodeDir 'node.exe') "$out\node\node.exe"
Copy-Item -Recurse (Join-Path $root 'ts\dist\src') "$out\app\src"
Set-Content "$out\app\package.json" '{ "type": "module" }' -Encoding ascii
Copy-Item (Join-Path $root 'client\target\release\vodka_mp.dll') "$out\mod\VodkaMP.asi"
Copy-Item (Join-Path $root 'dist-files\*') $out -Recurse

$zip = Join-Path $root "package\VODKA-MP-$version.zip"
if (Test-Path $zip) { Remove-Item -Force $zip }
Compress-Archive -Path $out -DestinationPath $zip
Write-Host "== listo: $out"
Write-Host "== zip:   $zip"
