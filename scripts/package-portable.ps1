# Windows（thx）で exe を作り、配布 zip を release\ に置く。例: powershell -File scripts\package-portable.ps1
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
$ver = node -p "require('./package.json').version"
if (-not (Test-Path node_modules)) { npm ci }
node scripts/build-web.mjs
Push-Location portable
cargo build --release
$td = (cargo metadata --format-version 1 --no-deps | ConvertFrom-Json).target_directory
Pop-Location
$out = "release\nandoku-$ver-windows-x64-portable"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory $out | Out-Null
Copy-Item (Join-Path $td "release\nandoku.exe"), LICENSE, THIRD_PARTY_NOTICES.md $out
Copy-Item portable\dist-files\* $out
$zip = "$out.zip"; if (Test-Path $zip) { Remove-Item $zip }
# Compress-Archive（PowerShell 5.1）は区切りが \ になるので、Windows 標準の tar で zip にする
Push-Location release; tar.exe -a -c -f (Split-Path $zip -Leaf) (Split-Path $out -Leaf); Pop-Location
git archive --format=zip --prefix="nandoku-$ver/" -o "release\nandoku-$ver-src.zip" HEAD
Get-FileHash release\*.zip -Algorithm SHA256 | ForEach-Object { "$($_.Hash.ToLower())  $(Split-Path $_.Path -Leaf)" } | Set-Content release\SHA256SUMS.txt
Get-ChildItem release
