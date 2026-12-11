param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string[]]$Username,

    [string[]]$Site,
    [int]$Timeout = 20,
    [string]$Proxy,
    [string]$OutDir = 'E:\Deepseek Harness Doc\_工具\sherlock\out',
    [switch]$Local,
    [switch]$OnlyFound,
    [switch]$Csv,
    [switch]$Xlsx,
    [switch]$Nsfw,
    [switch]$Browse
)

# Thin wrapper around the sherlock CLI. It pins the things the raw CLI makes
# easy to get wrong:
#   * default is online mode: latest site list from data.sherlockproject.xyz
#     plus the upstream false-positive exclusion list (44 sites dropped)
#   * -Local falls back to the bundled data.json when there is no egress;
#     it also loses the exclusion list, so only use it offline
#   * --txt       without it no text file is written at all
#   * --no-color  PowerShell mangles ANSI escapes
#   * --folderoutput for every run: csv lands there too, which --output does not
#   * xlsx is hard-coded to the current directory, so we push into OutDir for it

$exe = 'E:\Deepseek Harness Doc\_工具\sherlock\venv\Scripts\sherlock.exe'
if (-not (Test-Path $exe)) {
    throw "sherlock.exe not found at $exe. Reinstall sherlock-project into that venv."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$argv = @()
foreach ($u in $Username) { $argv += [string]$u }
foreach ($s in $Site) { $argv += @('--site', [string]$s) }

if ($Local) { $argv += '--local' }

$argv += @('--timeout', [string]$Timeout, '--no-color', '--txt')
if ($Proxy) { $argv += @('--proxy', $Proxy) }
if ($OnlyFound) { $argv += '--print-found' } else { $argv += '--print-all' }
if ($Csv) { $argv += '--csv' }
if ($Xlsx) { $argv += '--xlsx' }
if ($Nsfw) { $argv += '--nsfw' }
if ($Browse) { $argv += '--browse' }
$argv += @('--folderoutput', $OutDir)

Write-Host ("[run.ps1] {0} {1}" -f $exe, ($argv -join ' ')) -ForegroundColor DarkGray

if ($Xlsx) { Push-Location $OutDir }
try {
    & $exe @argv
    $code = $LASTEXITCODE
} finally {
    if ($Xlsx) { Pop-Location }
}

exit $code
