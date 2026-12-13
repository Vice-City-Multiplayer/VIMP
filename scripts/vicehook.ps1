param(
    [Parameter(Mandatory = $true)][string]$Destination
)
$ErrorActionPreference = 'Stop'

$release = 'https://github.com/ACDevkit/Kerosene/releases/download/v0.11.0-alpha/Kerosene-0.11.0-alpha-larp.zip'
$sha256 = '62445e2197a55662655d963144290cd380a122e01d7e3689a072107523ceb257'
$entries = [ordered]@{
    'bin/xinput1_4.dll' = 'xinput1_4.dll'
    'mods/ViceHook.dll' = 'ViceHook.dll'
    'licenses/ViceHook-LICENSE.txt' = 'ViceHook-LICENSE.txt'
    'licenses/ViceHook-NOTICE.md' = 'ViceHook-NOTICE.md'
}

Add-Type -AssemblyName System.IO.Compression.FileSystem

$download = Join-Path ([IO.Path]::GetTempPath()) "sixm-vicehook-$PID.zip"
try{
    Write-Host "== vicehook: $release"
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -UseBasicParsing -Uri $release -OutFile $download
    $actual = (Get-FileHash -Algorithm SHA256 $download).Hash.ToLowerInvariant()
    if($actual -ne $sha256){ throw "vicehook: sha256 $actual does not match $sha256" }

    New-Item -ItemType Directory -Force $Destination | Out-Null
    $zip = [IO.Compression.ZipFile]::OpenRead($download)
    try{
        foreach($entry in $entries.GetEnumerator()){
            $file = $zip.GetEntry($entry.Key)
            if($null -eq $file){ throw "vicehook: $($entry.Key) is missing from the release" }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($file, (Join-Path $Destination $entry.Value), $true)
        }
    }finally{
        $zip.Dispose()
    }
}finally{
    Remove-Item -Force -ErrorAction SilentlyContinue $download
}
