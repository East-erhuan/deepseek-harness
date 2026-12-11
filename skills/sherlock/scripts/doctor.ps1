param()

# Wrapper so the egress check runs inside the sherlock venv (same requests/OpenSSL
# stack the CLI uses). Pass -Proxy only to verify a proxy, which is done by setting
# HTTP(S)_PROXY for the duration of the check.

$py = 'E:\Deepseek Harness Doc\_工具\sherlock\venv\Scripts\python.exe'
$script = Join-Path $PSScriptRoot 'doctor.py'

if (-not (Test-Path $py)) { throw "venv python not found: $py" }
if (-not (Test-Path $script)) { throw "doctor.py not found: $script" }

& $py $script
exit $LASTEXITCODE
