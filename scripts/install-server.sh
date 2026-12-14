#!/usr/bin/env bash
# Installs or updates a VIMP dedicated server on Linux.
#   curl -fsSL https://sixm.rodyherrera.com/install.sh | bash
#   curl -fsSL https://sixm.rodyherrera.com/install.sh | VIMP_NAME="My server" VIMP_HOST=play.example.com bash
# Settings (all optional): VIMP_NAME, VIMP_HOST (public domain or IP), VIMP_PORT (7788), VIMP_MAX (64), VIMP_PASSWORD,
# VIMP_DIR (install folder), VIMP_VERSION (a tag like v0.8.1, default latest), VIMP_START (service|foreground|no).
set -euo pipefail

REPO="Vice-City-Multiplayer/VIMP"
PORT="${VIMP_PORT:-7788}"
MAX="${VIMP_MAX:-64}"
NAME="${VIMP_NAME:-My VIMP server}"
VERSION="${VIMP_VERSION:-latest}"
MIN_NODE=22

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }
json() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }

[ "$(uname -s)" = "Linux" ] || fail "this installer is for Linux; on Windows use VIMP-Setup.exe or the zip"
has curl || fail "curl is needed"
case "$PORT" in ''|*[!0-9]*) fail "VIMP_PORT must be a number" ;; esac
case "$MAX" in ''|*[!0-9]*) fail "VIMP_MAX must be a number" ;; esac
[ "$MAX" -ge 1 ] && [ "$MAX" -le 2000 ] || fail "VIMP_MAX must be 1 to 2000"

if [ "$(id -u)" -eq 0 ]; then ROOT=1; DIR="${VIMP_DIR:-/opt/vimp-server}"; else ROOT=0; DIR="${VIMP_DIR:-$HOME/vimp-server}"; fi
if [ "$VERSION" = "latest" ]; then BASE="https://github.com/$REPO/releases/latest/download"; else BASE="https://github.com/$REPO/releases/download/$VERSION"; fi

mkdir -p "$DIR/resources"
cd "$DIR"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

say "Downloading the VIMP server ($VERSION)"
if curl -fsSL "$BASE/vimp-server.js" -o "$TMP/server.js" 2>/dev/null; then
    :
else
    curl -fL --progress-bar "$BASE/VIMP.zip" -o "$TMP/VIMP.zip" || fail "could not download $BASE/VIMP.zip"
    if has unzip; then
        unzip -q -o "$TMP/VIMP.zip" 'VIMP/server/server.js' -d "$TMP"
        unzip -q -o "$TMP/VIMP.zip" 'VIMP/LICENSE' 'VIMP/NOTICE' -d "$TMP" 2>/dev/null || true
    elif has python3; then
        python3 -c 'import sys,zipfile
z=zipfile.ZipFile(sys.argv[1])
for n in ("VIMP/server/server.js","VIMP/LICENSE","VIMP/NOTICE"):
    if n in z.namelist(): z.extract(n,sys.argv[2])' "$TMP/VIMP.zip" "$TMP"
    else
        fail "unzip or python3 is needed to open the release zip"
    fi
    mv "$TMP/VIMP/server/server.js" "$TMP/server.js"
    for f in LICENSE NOTICE; do
        if [ -f "$TMP/VIMP/$f" ]; then cp "$TMP/VIMP/$f" "$DIR/$f"; fi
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
        printf '  "password": "%s",\n' "$(json "${VIMP_PASSWORD:-}")"
        if [ -n "${VIMP_HOST:-}" ]; then printf '  "publicHost": "%s",\n' "$(json "$VIMP_HOST")"; fi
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

START="${VIMP_START:-}"
if [ -z "$START" ]; then
    if [ -z "$NODE" ] || { [ "$ROOT" -eq 1 ] && has systemctl && [ -d /run/systemd/system ]; }; then START=service; else START=foreground; fi
fi

case "$START" in
    no)
        say "Installed in $DIR. Start it with: cd $DIR && node server.js"
        ;;
    foreground)
        [ -n "$NODE" ] || fail "VIMP_START=foreground needs Node.js $MIN_NODE or newer"
        say "Starting in the foreground (Ctrl+C stops it)"
        exec "$NODE" server.js
        ;;
    service)
        if [ -n "$NODE" ] && [ "$ROOT" -eq 1 ] && has systemctl; then
            cat > /etc/systemd/system/vimp-server.service <<EOF
[Unit]
Description=VIMP dedicated server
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
            systemctl enable --now vimp-server >/dev/null 2>&1
            systemctl restart vimp-server
            say "Running as the vimp-server service. Logs: journalctl -u vimp-server -f"
        elif has docker; then
            docker rm -f vimp-server >/dev/null 2>&1 || true
            docker run -d --name vimp-server --restart unless-stopped --network host -v "$DIR:/srv" -w /srv node:24-slim node server.js >/dev/null
            say "Running in the Docker container vimp-server. Logs: docker logs -f vimp-server"
        else
            fail "VIMP_START=service needs root with systemd, or Docker"
        fi
        ;;
    *)
        fail "VIMP_START must be service, foreground or no"
        ;;
esac

say "Config: $DIR/server.json  Mods: $DIR/resources/  Players connect to port $PORT"
