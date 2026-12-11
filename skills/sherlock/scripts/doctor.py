"""Pre-flight check for the sherlock skill.

Answers three questions before a scan:
  1. Can this machine reach the sites sherlock probes? (requests/OpenSSL stack)
  2. Is sherlock's online site list reachable, i.e. does default (non --local)
     mode work, and can the false-positive exclusion list be downloaded?
  3. Is a proxy configured (env var, Windows 系统代理, common local ports)?

Exit code 0 = general egress works, 1 = it does not.
"""

import os
import socket
import sys
import time

import requests

SITE_HOSTS = [
    ("GitHub", "https://github.com/blue"),
    ("Reddit", "https://www.reddit.com/user/blue"),
    ("X / Twitter", "https://x.com/blue"),
    ("Instagram", "https://www.instagram.com/blue/"),
    ("Telegram", "https://t.me/blue"),
    ("Pinterest", "https://www.pinterest.com/blue/"),
    ("Docker Hub", "https://hub.docker.com/u/blue"),
    ("PyPI (control)", "https://pypi.org/simple/"),
]

DATA_HOSTS = [
    ("data.sherlockproject.xyz", "https://data.sherlockproject.xyz"),
    (
        "exclusions (raw.github)",
        "https://raw.githubusercontent.com/sherlock-project/sherlock/refs/heads/exclusions/false_positive_exclusions.txt",
    ),
]

PROXY_PORTS = [1088, 7890, 7891, 7897, 1080, 1081, 10806, 10808, 10809, 8080, 8888, 8889, 20171, 2080]


def probe(url: str, timeout: int = 10):
    started = time.time()
    try:
        response = requests.get(
            url,
            timeout=timeout,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) sherlock-doctor"},
            allow_redirects=True,
        )
        return f"HTTP {response.status_code}", time.time() - started
    except requests.exceptions.ConnectTimeout:
        return "CONNECT TIMEOUT", time.time() - started
    except requests.exceptions.ReadTimeout:
        return "READ TIMEOUT", time.time() - started
    except requests.exceptions.SSLError:
        return "TLS ERROR", time.time() - started
    except requests.exceptions.ProxyError:
        return "PROXY ERROR", time.time() - started
    except Exception as exc:  # noqa: BLE001 - diagnostic surface
        return type(exc).__name__, time.time() - started


def system_proxy():
    if sys.platform != "win32":
        return None
    try:
        import winreg

        key = winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Internet Settings",
        )
        enabled, _ = winreg.QueryValueEx(key, "ProxyEnable")
        server, _ = winreg.QueryValueEx(key, "ProxyServer")
        if enabled and server:
            return server
    except OSError:
        pass
    return None


def env_proxy():
    for name in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"):
        value = os.environ.get(name)
        if value:
            return f"{name}={value}"
    return None


def listening_ports():
    found = []
    for port in PROXY_PORTS:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.3)
            if sock.connect_ex(("127.0.0.1", port)) == 0:
                found.append(port)
    return found


def main() -> int:
    ok = 0
    print("== site egress ==")
    for name, url in SITE_HOSTS:
        status, elapsed = probe(url)
        if status.startswith("HTTP"):
            ok += 1
        print(f"  {name:<16} {status:<18} {elapsed:5.1f}s  {url}")

    print("\n== sherlock online data ==")
    data_ok = True
    for name, url in DATA_HOSTS:
        status, elapsed = probe(url)
        if not status.startswith("HTTP"):
            data_ok = False
        print(f"  {name:<24} {status:<18} {elapsed:5.1f}s")

    print("\n== proxy configuration ==")
    sp, ep = system_proxy(), env_proxy()
    print(f"  env var    : {ep or 'none'}")
    # requests does NOT read the Windows 系统代理 unless it is also in env,
    # so a registry value only matters if the VPN runs in TUN mode.
    print(f"  wininet reg: {sp or 'none'}")
    ports = listening_ports()
    print(f"  local ports: {', '.join(str(p) for p in ports) if ports else 'none listening'}")

    print("\n== verdict ==")
    if ok == 0:
        print("  NO EGRESS. A scan would only produce timeout/connect errors;")
        print("  do not report those as 'not registered'.")
        return 1

    print(f"  {ok}/{len(SITE_HOSTS)} probe sites answered.")
    if data_ok:
        print("  Online mode available (run.ps1 default): latest site list plus the")
        print("  44-site false-positive exclusion filter.")
    else:
        print("  Online site list unreachable: use run.ps1 -Local.")
        print("  Note -Local also disables the false-positive exclusions.")
    if ok < len(SITE_HOSTS):
        print("  Some sites blocked: those will show as Unknown/WAF, not as 'not registered'.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
