#!/usr/bin/env bash
set -euo pipefail
export PATH=/opt/homebrew/bin:$PATH
versao="$1"
commit="$2"
repositorio="$3"
raiz="$HOME/nova-release"
fonte="$raiz/fonte"
saida="$raiz/saida/$versao"
insumos="$raiz/insumos/mac"
mkdir -p "$raiz"
if [ ! -d "$fonte/.git" ]; then git clone "https://github.com/$repositorio.git" "$fonte"; fi
cd "$fonte"
git fetch origin "$commit" || git fetch origin
git checkout --detach "$commit"
git clean -fdq
cd app
marca="$raiz/dependencias.sha"
atual="$(shasum -a 256 package-lock.json | cut -d' ' -f1)"
if [ ! -d node_modules ] || [ "$(cat "$marca" 2>/dev/null || true)" != "$atual" ]; then
  npm ci --ignore-scripts
  node node_modules/electron/install.js
  (cd node_modules/cloudflared && node lib/cloudflared.js bin install)
  node scripts/postinstall.js
  npm --prefix electron/services/iphone-setup install
  echo "$atual" > "$marca"
fi
rm -rf resources "$saida"
mkdir -p resources
cp -R "$insumos/." resources/
node ../scripts/release/python-embutido-mac.js "$raiz/python" requirements.txt resources
node node_modules/electron-builder/cli.js --mac zip --arm64 --publish never --config.extraMetadata.version="$versao" --config.directories.output="$saida"
"$saida/mac-arm64/Nova AI.app/Contents/Resources/python-runtime-portable/run-python" -c 'import speech_recognition, sounddevice, edge_tts'
cd "$saida"
shasum -a 256 "Nova-AI-Mac-AppleSilicon-$versao.zip" latest-mac.yml | sed 's/^/SHA256 /'
