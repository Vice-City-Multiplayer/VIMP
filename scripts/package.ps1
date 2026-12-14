param(
    [string]$NodeDir = $(Split-Path (Get-Command node).Source)
)
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot
$version = (Get-Content "$root\packages\apps\launcher\package.json" -Raw | ConvertFrom-Json).version
$out = "$root\package\VIMP"

function Invoke-Step($name, [scriptblock]$step){
    Write-Host "== $name"
    & $step
    if($LASTEXITCODE){ throw "$name failed" }
}

Push-Location $root
Invoke-Step 'install' { pnpm install --frozen-lockfile }
Invoke-Step 'mod' { pnpm --filter @vimp/mod build }
Invoke-Step 'web' { pnpm --filter @vimp/web build }
Invoke-Step 'launcher' { pnpm --filter @vimp/launcher build }
Invoke-Step 'server' { pnpm --filter @vimp/server build }

if(Test-Path $out){ Remove-Item -Recurse -Force $out }
Invoke-Step 'launcher runtime' { pnpm --filter @vimp/launcher deploy --prod --legacy --config.node-linker=hoisted "$out\app" }
Pop-Location

New-Item -ItemType Directory -Force "$out\node", "$out\mod", "$out\server" | Out-Null
Copy-Item "$NodeDir\node.exe" "$out\node\node.exe"
Copy-Item -Recurse "$root\packages\apps\web\dist" "$out\web"
Copy-Item "$root\packages\apps\mod\target\release\vimp.dll" "$out\mod\VIMP.asi"
Copy-Item "$root\packages\apps\server\dist\server.js" "$out\server\server.js"
Copy-Item "$root\packages\apps\launcher\release\*" $out
Copy-Item "$root\LICENSE", "$root\NOTICE" $out
& "$PSScriptRoot\vicehook.ps1" -Destination "$out\vicehook"

$zip = "$root\package\VIMP-$version.zip"
if(Test-Path $zip){ Remove-Item -Force $zip }
Compress-Archive -Path $out -DestinationPath $zip
Write-Host "== done: $zip"
