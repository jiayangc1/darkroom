#!/bin/sh
# Sets up the maker on a Debian/Ubuntu container. Run as root from a checkout of this repo; safe to re-run.
#   First run: writes maker/.env to fill in. Second run: starts the service.
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd)
CACHE=/var/lib/darkroom-maker/tools
DATA=/var/lib/darkroom-maker/data

apt-get update -qq
apt-get install -y -qq curl ca-certificates ffmpeg tar xz-utils python3-venv >/dev/null
# What headless Chrome needs to draw a thumbnail.
apt-get install -y -qq libnss3 libdbus-1-3 libatk1.0-0 libasound2t64 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 \
  libgbm1 libcups2 libcairo2 libpango-1.0-0 libatk-bridge2.0-0 >/dev/null
if ! node -e 'process.exit(process.versions.node.split(".")[0] >= 22 ? 0 : 1)' 2>/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi

npm install -g --silent --no-audit --no-fund @anthropic-ai/claude-code@latest

id maker >/dev/null 2>&1 || useradd --system --home /var/lib/darkroom-maker --shell /usr/sbin/nologin maker
mkdir -p "$CACHE" "$DATA/sfx"

[ -x "$CACHE/venv/bin/python" ] || python3 -m venv "$CACHE/venv"
"$CACHE/venv/bin/pip" install -q numpy chess soundfile

if ! ls "$CACHE"/stockfish/stockfish-* >/dev/null 2>&1; then
  grep -q avx2 /proc/cpuinfo && WANT='ubuntu-x86-64-avx2\|linux.*x86-64-universal' || WANT='ubuntu-x86-64-sse41-popcnt\|linux.*x86-64-universal'
  URL=$(curl -fsS https://api.github.com/repos/official-stockfish/Stockfish/releases/latest | grep -o 'https://[^"]*' | grep "$WANT" | head -1)
  curl -fsSL "$URL" -o /tmp/stockfish.tar
  tar -xf /tmp/stockfish.tar -C "$CACHE" && rm /tmp/stockfish.tar
fi

cd "$REPO"
npm ci -w maker --include-workspace-root=false --no-audit --no-fund --silent
npm run build:bundle -w maker
(cd maker && node -e "import('@remotion/renderer').then((r) => r.ensureBrowser())") # downloads headless Chrome once

if [ ! -f maker/.env ]; then
  cp maker/.env.example maker/.env
  printf 'DATA_DIR=%s\nCHESS_CACHE=%s\n' "$DATA" "$CACHE" >> maker/.env
  chmod 600 maker/.env
  echo "Fill in SERVER_URL, MAKER_TOKEN, GMS_MUSIC_KEY, ELEVENLABS_API_KEY and CLAUDE_CODE_OAUTH_TOKEN in $REPO/maker/.env, copy the sound effects to $DATA/sfx, then run this again."
  exit 0
fi
ls "$DATA"/sfx/*.mp3 >/dev/null 2>&1 || { echo "No sound effects in $DATA/sfx. Copy them from the chess-edit skill's engine/sfx folder first."; exit 1; }
chown -R maker:maker /var/lib/darkroom-maker
chown maker:maker maker/.env

cat > /etc/systemd/system/darkroom-maker.service <<UNIT
[Unit]
Description=Darkroom maker
After=network-online.target
Wants=network-online.target

[Service]
User=maker
WorkingDirectory=$REPO/maker
ExecStart=$(command -v node) --env-file=.env bin/darkroom-maker.js
Restart=always
RestartSec=10
Nice=5
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=yes
ReadWritePaths=/var/lib/darkroom-maker

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable darkroom-maker >/dev/null 2>&1
systemctl restart darkroom-maker
echo "Running. Logs: journalctl -u darkroom-maker -f"
