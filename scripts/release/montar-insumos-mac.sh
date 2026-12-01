#!/usr/bin/env bash
set -euo pipefail
export PATH=/opt/homebrew/bin:$PATH
aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
destino="${1:-$HOME/nova-release/insumos/mac}"
trabalho="$(mktemp -d)"
trap 'rm -rf "$trabalho"' EXIT
rm -rf "$destino/ios-tools" "$destino/bin"
mkdir -p "$destino/bin"
python3 "$aqui/empacotar-binarios-mac.py" "$destino/ios-tools" iproxy idevice_id ideviceinfo ideviceinstaller idevicesetlocation
python3 "$aqui/empacotar-binarios-mac.py" "$trabalho/ffmpeg" ffmpeg
cp -R "$trabalho/ffmpeg/bin/." "$destino/bin/"
rm -rf "$destino/lib"
cp -R "$trabalho/ffmpeg/lib" "$destino/lib"
curl -fsSL -o "$destino/bin/yt-dlp" https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos
chmod 755 "$destino/bin/yt-dlp"
curl -fsSL -o "$trabalho/cloudflared.tgz" https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz
tar -xzf "$trabalho/cloudflared.tgz" -C "$destino/bin" cloudflared
chmod 755 "$destino/bin/cloudflared"
ls -R "$destino" | head -80
