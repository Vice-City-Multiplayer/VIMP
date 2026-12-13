#!/usr/bin/env bash
# Installs or updates a SixM dedicated server on Linux.
#   curl -fsSL https://raw.githubusercontent.com/rodyherrera/SixM/main/scripts/install-server.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/rodyherrera/SixM/main/scripts/install-server.sh | SIXM_NAME="My server" SIXM_HOST=play.example.com bash
# Settings (all optional): SIXM_NAME, SIXM_HOST (public domain or IP), SIXM_PORT (7788), SIXM_MAX (64), SIXM_PASSWORD,
# SIXM_DIR (install folder), SIXM_VERSION (a tag like v0.8.1, default latest), SIXM_START (service|foreground|no).
set -euo pipefail

REPO="rodyherrera/SixM"
PORT="${SIXM_PORT:-7788}"
MAX="${SIXM_MAX:-64}"
NAME="${SIXM_NAME:-My SixM server}"
VERSION="${SIXM_VERSION:-latest}"
MIN_NODE=22

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }
json() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }

[ "$(uname -s)" = "Linux" ] || fail "this installer is for Linux; on Windows use SixM-Setup.exe or the zip"
has curl || fail "curl is needed"
case "$PORT" in ''|*[!0-9]*) fail "SIXM_PORT must be a number" ;; esac
case "$MAX" in ''|*[!0-9]*) fail "SIXM_MAX must be a number" ;; esac
[ "$MAX" -ge 1 ] && [ "$MAX" -le 2000 ] || fail "SIXM_MAX must be 1 to 2000"

if [ "$(id -u)" -eq 0 ]; then ROOT=1; DIR="${SIXM_DIR:-/opt/sixm-server}"; else ROOT=0; DIR="${SIXM_DIR:-$HOME/sixm-server}"; fi
if [ "$VERSION" = "latest" ]; then BASE="https://github.com/$REPO/releases/latest/download"; else BASE="https://github.com/$REPO/releases/download/$VERSION"; fi

mkdir -p "$DIR/resources"
cd "$DIR"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

say "Downloading the SixM server ($VERSION)"
if curl -fsSL "$BASE/sixm-server.js" -o "$TMP/server.js" 2>/dev/null; then
    :
else
    curl -fL --progress-bar "$BASE/SixM.zip" -o "$TMP/SixM.zip" || fail "could not download $BASE/SixM.zip"
    if has unzip; then
        unzip -q -o "$TMP/SixM.zip" 'SixM/server/server.js' -d "$TMP"
        unzip -q -o "$TMP/SixM.zip" 'SixM/LICENSE' 'SixM/NOTICE' -d "$TMP" 2>/dev/null || true
    elif has python3; then
        python3 -c 'import sys,zipfile
z=zipfile.ZipFile(sys.argv[1])
for n in ("SixM/server/server.js","SixM/LICENSE","SixM/NOTICE"):
    if n in z.namelist(): z.extract(n,sys.argv[2])' "$TMP/SixM.zip" "$TMP"
    else
        fail "unzip or python3 is needed to open the release zip"
    fi
    mv "$TMP/SixM/server/server.js" "$TMP/server.js"
    for f in LICENSE NOTICE; do
        if [ -f "$TMP/SixM/$f" ]; then cp "$TMP/SixM/$f" "$DIR/$f"; fi
    done
fi
mv "$TMP/server.js" "$DIR/server.js"

if [ -f server.json ]; then
    say "Keeping your server.json"
else
    say "Writing server.json"
    {
        printf '{\n'
        printf '  "name": "%s",\n' "$(json "$NAME")"
        printf '  "desc": "",\n'
        printf '  "motd": "Welcome!",\n'
        printf '  "port": %s,\n' "$PORT"
        printf '  "max": %s,\n' "$MAX"
        printf '  "password": "%s",\n' "$(json "${SIXM_PASSWORD:-}")"
        if [ -n "${SIXM_HOST:-}" ]; then printf '  "publicHost": "%s",\n' "$(json "$SIXM_HOST")"; fi
        printf '  "masters": ["https://sixm.server.rodyherrera.com"]\n'
        printf '}\n'
    } > server.json
fi

NODE=""
if has node && [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge "$MIN_NODE" ]; then
    NODE="$(command -v node)"
elif ! has docker; then
    fail "Node.js $MIN_NODE or newer (or Docker) is needed. On Debian or Ubuntu:
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt-get install -y nodejs"
fi

if [ "$ROOT" -eq 1 ] && has ufw && ufw status 2>/dev/null | grep -q '^Status: active'; then
    say "Opening port $PORT (UDP for players, TCP for server mods) in ufw"
    ufw allow "$PORT/udp" >/dev/null
    ufw allow "$PORT/tcp" >/dev/null
fi

START="${SIXM_START:-}"
if [ -z "$START" ]; then
    if [ -z "$NODE" ] || { [ "$ROOT" -eq 1 ] && has systemctl && [ -d /run/systemd/system ]; }; then START=service; else START=foreground; fi
fi

case "$START" in
    no)
        say "Installed in $DIR. Start it with: cd $DIR && node server.js"
        ;;
    foreground)
        [ -n "$NODE" ] || fail "SIXM_START=foreground needs Node.js $MIN_NODE or newer"
        say "Starting in the foreground (Ctrl+C stops it)"
        exec "$NODE" server.js
        ;;
    service)
        if [ -n "$NODE" ] && [ "$ROOT" -eq 1 ] && has systemctl; then
            cat > /etc/systemd/system/sixm-server.service <<EOF
[Unit]
Description=SixM dedicated server
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=$DIR
ExecStart=$NODE $DIR/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
            systemctl daemon-reload
            systemctl enable --now sixm-server >/dev/null 2>&1
            systemctl restart sixm-server
            say "Running as the sixm-server service. Logs: journalctl -u sixm-server -f"
        elif has docker; then
            docker rm -f sixm-server >/dev/null 2>&1 || true
            docker run -d --name sixm-server --restart unless-stopped --network host -v "$DIR:/srv" -w /srv node:24-slim node server.js >/dev/null
            say "Running in the Docker container sixm-server. Logs: docker logs -f sixm-server"
        else
            fail "SIXM_START=service needs root with systemd, or Docker"
        fi
        ;;
    *)
        fail "SIXM_START must be service, foreground or no"
        ;;
esac

say "Config: $DIR/server.json  Mods: $DIR/resources/  Players connect to port $PORT"
