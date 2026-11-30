'use strict';

const GUARDAR = [
  'set -e',
  'pkg=$1; dest=$2; cfg=$3; stage=$dest/stage-$pkg',
  'if dpkg-query -s "$pkg" | grep -q "^Conffiles:"; then echo "o pacote tem conffiles" >&2; exit 3; fi',
  'rm -rf "$stage"; mkdir -p "$stage/DEBIAN"',
  'dpkg -L "$pkg" | while IFS= read -r f; do',
  '  if [ -d "$f" ]; then continue; fi',
  '  mkdir -p "$stage$(dirname "$f")"; cp -pP "$f" "$stage$f"',
  'done',
  'dpkg-query -s "$pkg" | grep -v -E "^(Status|Installed-Size):" > "$stage/DEBIAN/control"',
  'for s in preinst postinst prerm postrm; do',
  '  if [ -f "/var/jb/var/lib/dpkg/info/$pkg.$s" ]; then cp -p "/var/jb/var/lib/dpkg/info/$pkg.$s" "$stage/DEBIAN/$s"; fi',
  'done',
  'dpkg-deb --root-owner-group -b "$stage" "$dest/$pkg-anterior.deb" >/dev/null',
  'rm -rf "$stage"',
  'if [ -z "$cfg" ]; then exit 0; fi',
  'if [ -f "$cfg" ]; then cp -p "$cfg" "$dest/$pkg.config"; else : > "$dest/$pkg.config.ausente"; fi',
].join('\n');

const DEVOLVER_A_CONFIGURACAO = [
  'set -e',
  'pkg=$1; dest=$2; cfg=$3',
  'if [ -z "$cfg" ]; then exit 0; fi',
  'if [ -f "$dest/$pkg.config" ]; then cp -p "$dest/$pkg.config" "$cfg"; fi',
  'if [ -f "$dest/$pkg.config.ausente" ]; then rm -f "$cfg"; fi',
].join('\n');

const IMPRESSAO = [
  'set -e',
  'pkg=$1; cfg=$2',
  'dpkg-query -W -f "\\${Version}\\n" "$pkg"',
  'dpkg -L "$pkg" | while IFS= read -r f; do',
  '  if [ -f "$f" ] && [ ! -L "$f" ]; then sha256sum "$f"; fi',
  'done',
  'if [ -n "$cfg" ] && [ -f "$cfg" ]; then sha256sum "$cfg"; fi',
  'for f in /var/jb/var/mobile/.ssh/authorized_keys /var/mobile/.ssh/authorized_keys /var/jb/var/root/.ssh/authorized_keys /var/root/.ssh/authorized_keys /var/jb/usr/libexec/nova-locale.sh; do',
  '  if [ -f "$f" ]; then sha256sum "$f"; else printf "ausente %s\\n" "$f"; fi',
  'done',
].join('\n');

const PID_DO_SPRINGBOARD = "ps -ax -o pid=,comm= | grep '/SpringBoard$' | head -1";

module.exports = { DEVOLVER_A_CONFIGURACAO, GUARDAR, IMPRESSAO, PID_DO_SPRINGBOARD };
