param(
    [ValidateSet('amd64', 'arm64')]
    [string] $Architecture = 'amd64',
    [string] $Wails = 'wails'
)

$ErrorActionPreference = 'Stop'
Get-Command makensis -ErrorAction Stop | Out-Null
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root 'cmd/matterleast'
$build = Join-Path $root 'build/wails'
$installerFiles = Join-Path $build 'windows/installer'
New-Item -ItemType Directory -Force $installerFiles | Out-Null
Copy-Item -LiteralPath (Join-Path $project 'installer/project.nsi') -Destination $installerFiles
Copy-Item -LiteralPath (Join-Path $project 'installer/info.json') -Destination (Join-Path $build 'windows/info.json')
Copy-Item -LiteralPath (Join-Path $root 'resources/matterleast.ico') -Destination (Join-Path $build 'windows/icon.ico')

$binary = if ($Architecture -eq 'arm64') { 'MatterLeast-arm64.exe' } else { 'MatterLeast.exe' }
$installer = Join-Path $build "bin/MatterLeast-$Architecture-installer.exe"
Push-Location $project
try {
    & $Wails build -s -skipbindings -platform "windows/$Architecture" -o $binary -nsis -installscope user
    if ($LASTEXITCODE -ne 0) { throw "Wails build failed ($LASTEXITCODE)" }
    if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) { throw "Installer was not generated at $installer" }
    $version = (Get-Content -LiteralPath 'wails.json' -Raw | ConvertFrom-Json).info.productVersion
    foreach ($path in @($installer, (Join-Path $build "bin/$binary"))) {
        $info = (Get-Item -LiteralPath $path).VersionInfo
        if ($info.ProductVersionRaw.ToString(3) -ne $version) { throw "Incorrect product version in $path" }
    }
} finally {
    Pop-Location
}
