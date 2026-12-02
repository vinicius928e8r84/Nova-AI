'use strict';

const GUARDAR_A_CONFIGURACAO = [
  'if [ -z "$cfg" ]; then exit 0; fi',
  'if [ -f "$cfg" ]; then cp -p "$cfg" "$dest/$pkg.config"; else : > "$dest/$pkg.config.ausente"; fi',
];

const GUARDAR_SO_A_CONFIGURACAO = ['set -e', 'pkg=$1; dest=$2; cfg=$3', ...GUARDAR_A_CONFIGURACAO].join('\n');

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
  ...GUARDAR_A_CONFIGURACAO,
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
  'if dpkg-query -s "$pkg" >/dev/null 2>&1; then',
  '  dpkg-query -W -f "\\${Version}\\n" "$pkg"',
  '  dpkg -L "$pkg" | while IFS= read -r f; do',
  '    if [ -f "$f" ] && [ ! -L "$f" ]; then sha256sum "$f"; fi',
  '  done',
  'else',
  '  printf "pacote ausente %s\\n" "$pkg"',
  'fi',
  'if [ -n "$cfg" ] && [ -f "$cfg" ]; then sha256sum "$cfg"; fi',
  'for f in /var/jb/var/mobile/.ssh/authorized_keys /var/mobile/.ssh/authorized_keys /var/jb/var/root/.ssh/authorized_keys /var/root/.ssh/authorized_keys /var/jb/usr/libexec/nova-locale.sh; do',
  '  if [ -f "$f" ]; then sha256sum "$f"; else printf "ausente %s\\n" "$f"; fi',
  'done',
].join('\n');

const CONFERIR_O_PACOTE = [
  'set -e',
  'pkg=$1; deb=$2; stage=$3',
  'rm -rf "$stage" "$stage.lista"; mkdir -p "$stage"',
  'dpkg-deb -x "$deb" "$stage"',
  'dpkg -L "$pkg" | while IFS= read -r f; do',
  '  if [ ! -f "$stage$f" ] || [ -L "$stage$f" ]; then continue; fi',
  '  esperado=$(sha256sum < "$stage$f" | cut -d" " -f1)',
  '  instalado=$(sha256sum < "$f" | cut -d" " -f1)',
  '  if [ "$esperado" != "$instalado" ]; then echo "o arquivo $f instalado difere do deb" >&2; exit 4; fi',
  '  echo "$esperado $f"',
  'done > "$stage.lista"',
  'if [ ! -s "$stage.lista" ]; then echo "nenhum arquivo do deb está instalado" >&2; exit 5; fi',
  'sha256sum < "$stage.lista" | cut -d" " -f1',
  'rm -rf "$stage" "$stage.lista"',
].join('\n');

const PID_DO_SPRINGBOARD = "ps -ax -o pid=,comm= | grep '/SpringBoard$' | head -1";

const PID_DO_PROCESSO = 'ps -ax -o pid=,comm= | grep "/$1\\$" | head -1';

const PACOTE_AUSENTE = /^pacote ausente /;

module.exports = { CONFERIR_O_PACOTE, DEVOLVER_A_CONFIGURACAO, GUARDAR, GUARDAR_SO_A_CONFIGURACAO, IMPRESSAO, PACOTE_AUSENTE, PID_DO_PROCESSO, PID_DO_SPRINGBOARD };
