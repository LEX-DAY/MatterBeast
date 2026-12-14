param(
    [Parameter(Mandatory)]
    [ValidateSet('major', 'minor', 'patch')]
    [string] $Part
)

$ErrorActionPreference = 'Stop'
$file = Join-Path (Split-Path -Parent $PSScriptRoot) 'cmd/matterleast/wails.json'
$config = [IO.File]::ReadAllText($file)
$current = [version]($config | ConvertFrom-Json).info.productVersion
$values = @($current.Major, $current.Minor, $current.Build)
$index = @('major', 'minor', 'patch').IndexOf($Part.ToLowerInvariant())
$values[$index]++
for ($i = $index + 1; $i -lt 3; $i++) { $values[$i] = 0 }
if ($values[$index] -gt 65535) { throw 'Version component exceeds the Windows limit' }
$next = $values -join '.'
$updated = $config -replace '("productVersion"\s*:\s*")[0-9.]+(")', ('${1}' + $next + '${2}')
if (($updated | ConvertFrom-Json).info.productVersion -ne $next) { throw 'Cannot update productVersion' }
[IO.File]::WriteAllText($file, $updated, [Text.UTF8Encoding]::new($false))
Write-Output "v$next"
