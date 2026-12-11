# task.ps1 -- Windows Task Scheduler adapter for the quant-db-refresh panel.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File task.ps1 -Action status
#   ... -Action register -TaskName Quant-DailyUpdate -Script <ps1> -Times "09:40,19:40"
#   ... -Action apply    -Times "09:40,19:40"        (register the panel's own task)
#   ... -Action enable|disable|remove -TaskName <name>
#   ... -Action list                                  (every Quant-* task, read-only)
#
# Prints one JSON object on stdout. Kept ASCII-only because .ps1 files are read
# as GBK on this machine.

[CmdletBinding()]
param(
    [ValidateSet('status', 'apply', 'register', 'enable', 'disable', 'remove', 'list')]
    [string]$Action = 'status',
    [string]$Times = '',
    [string]$TaskName = 'Quant-DailyUpdate',
    [string]$Script = '',
    [string]$ScriptArgs = '',
    [string]$Description = ''
)

$ErrorActionPreference = 'Stop'

# The JSON we print carries Chinese task descriptions; without this Node would
# decode our stdout as UTF-8 while PowerShell wrote it in the console codepage.
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

function Format-Local([datetime]$dt) {
    if (-not $dt) { return $null }
    if ($dt.Year -lt 2000) { return $null }   # 1999 placeholder = never ran
    return $dt.ToString('yyyy-MM-dd HH:mm:ss')
}

function Get-TaskReport([string]$name) {
    $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if (-not $task) {
        return [pscustomobject]@{ exists = $false; task = $name; state = 'Missing'; enabled = $false; slots = @() }
    }
    $info = Get-ScheduledTaskInfo -TaskName $name -ErrorAction SilentlyContinue
    $nextRun = $null; $lastRun = $null; $lastResult = $null
    if ($info) {
        $nextRun = Format-Local ([datetime]$info.NextRunTime)
        $lastRun = Format-Local ([datetime]$info.LastRunTime)
        if ($lastRun) { $lastResult = ('0x{0:X8}' -f ([int64]$info.LastTaskResult -band 0xFFFFFFFF)) }
    }
    $slots = @()
    foreach ($tr in @($task.Triggers)) {
        if ($tr.StartBoundary) {
            try { $slots += ([datetime]$tr.StartBoundary).ToString('HH:mm') } catch { }
        }
    }
    $argsText = @($task.Actions | ForEach-Object { [string]$_.Arguments }) -join ' '
    $scriptName = $argsText
    $m = [regex]::Match($argsText, '-File\s+"?([^"\s]+)"?')
    if ($m.Success) { $scriptName = Split-Path -Leaf $m.Groups[1].Value }
    $state = [string]$task.State
    return [pscustomobject]@{
        exists     = $true
        task       = $name
        state      = $state
        enabled    = ($state -ne 'Disabled')
        slots      = @($slots | Sort-Object)
        nextRun    = $nextRun
        lastRun    = $lastRun
        lastResult = $lastResult
        script     = $scriptName
        args       = $argsText
        description = [string]$task.Description
    }
}

function Register-QuantTask([string]$name, [string]$script, [string]$scriptArgs, [string[]]$times, [string]$desc) {
    if (-not $script) { throw 'register needs -Script' }
    if (-not (Test-Path -LiteralPath $script)) { throw "missing script: $script" }
    $arr = @($times | Where-Object { $_ })
    if ($arr.Count -lt 1) { throw 'register needs at least one -Times entry' }

    $pwshPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $argText = '-NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $script
    if ($scriptArgs) { $argText = $argText + ' ' + $scriptArgs }
    $action = New-ScheduledTaskAction -Execute $pwshPath -Argument $argText -WorkingDirectory 'E:\Quant'

    $triggers = @()
    foreach ($t in $arr) { $triggers += New-ScheduledTaskTrigger -Daily -At $t }

    # StartWhenAvailable : a run missed while the PC was off fires at next boot
    # MultipleInstances  : IgnoreNew -- a slow run must not be lapped by the next slot
    # ExecutionTimeLimit : 2 h is plenty for a swap-back run
    $settings = New-ScheduledTaskSettingsSet `
        -AllowStartIfOnBatteries:$false `
        -DontStopIfGoingOnBatteries `
        -StartWhenAvailable `
        -MultipleInstances IgnoreNew `
        -ExecutionTimeLimit (New-TimeSpan -Hours 2)
    $principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
    if (-not $desc) { $desc = "Quant DB refresh panel: $name" }

    Register-ScheduledTask -TaskName $name -Action $action -Trigger $triggers `
        -Settings $settings -Principal $principal -Description $desc -Force | Out-Null
    return ("registered {0} at {1}" -f $name, ($arr -join ','))
}

$payload = $null
try {
    $message = $Action + ' done'
    switch ($Action) {
        'status' { }
        'list' { }
        'apply' {
            # Backwards-compatible path used by the schedule tab for the panel task.
            if (-not $Script) {
                $reg = Join-Path 'E:\Quant\scripts' 'register_daily_task.ps1'
                if (-not (Test-Path -LiteralPath $reg)) { throw "missing $reg" }
                $arr = @($Times.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
                if ($arr.Count -lt 1) { throw 'apply needs -Times "HH:mm,HH:mm"' }
                & $reg -TaskName $TaskName -Times $arr | Out-Null
                $message = "re-registered $TaskName at $($arr -join ',')"
            } else {
                $arr = @($Times.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
                $message = Register-QuantTask $TaskName $Script $ScriptArgs $arr $Description
            }
        }
        'register' {
            $arr = @($Times.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
            $message = Register-QuantTask $TaskName $Script $ScriptArgs $arr $Description
        }
        'enable' {
            $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
            if (-not $t) { throw "task not found: $TaskName" }
            Enable-ScheduledTask -TaskName $TaskName | Out-Null
            $message = "enabled $TaskName"
        }
        'disable' {
            $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
            if (-not $t) { throw "task not found: $TaskName" }
            Disable-ScheduledTask -TaskName $TaskName | Out-Null
            $message = "disabled $TaskName"
        }
        'remove' {
            $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
            if ($t) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
            $message = "removed $TaskName"
        }
    }

    $siblings = @()
    foreach ($t in @(Get-ScheduledTask -TaskName 'Quant-*' -ErrorAction SilentlyContinue)) {
        if (-not $t -or $t.TaskName -eq $TaskName) { continue }
        $siblings += Get-TaskReport $t.TaskName
    }
    $payload = [pscustomobject]@{
        ok       = $true
        action   = $Action
        applied  = ($Action -in @('apply', 'register', 'enable', 'disable', 'remove'))
        message  = $message
        task     = (Get-TaskReport $TaskName)
        siblings = @($siblings | Sort-Object -Property task)
    }
} catch {
    $payload = [pscustomobject]@{
        ok      = $false
        action  = $Action
        applied = $false
        message = $_.Exception.Message
        task    = [pscustomobject]@{ exists = $false; task = $TaskName; state = 'Missing'; enabled = $false; slots = @() }
        siblings = @()
    }
}

$payload | ConvertTo-Json -Compress -Depth 6
