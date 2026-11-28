#!/bin/bash
set -euo pipefail
umask 077

base=$(cd "$(dirname "$0")" && pwd)
python="$base/venv/bin/python"
pmd="$base/venv/bin/pymobiledevice3"
ssh_iphone=(/usr/bin/ssh -p 2222 -i "$HOME/.ssh/id_ed25519" -o IdentitiesOnly=yes
  -o BatchMode=yes -o ConnectTimeout=5 -o StrictHostKeyChecking=yes
  -o UserKnownHostsFile="$HOME/.ssh/known_hosts_iphone")

uso() {
  printf '%s\n' 'Uso: iphone.sh shot <arquivo.png> | tap <x> <y> | swipe <x1> <y1> <x2> <y2> [ms] | abrir <bundle> | log <segundos>' >&2
  exit 2
}

case "${1:-}" in
  shot)
    [[ $# == 2 && $2 == *.png ]] || uso
    "$pmd" developer dvt screenshot -- "$2"
    ;;
  tap)
    [[ $# == 3 ]] || uso
    "$python" "$base/toque.py" "${ssh_iphone[@]}" -- tap "$2" "$3"
    ;;
  swipe)
    [[ $# == 5 || $# == 6 ]] || uso
    "$python" "$base/toque.py" "${ssh_iphone[@]}" -- swipe "$2" "$3" "$4" "$5" "${6:-350}"
    ;;
  abrir)
    [[ $# == 2 && $2 =~ ^[[:alnum:]][[:alnum:].-]*\.[[:alnum:].-]+$ ]] || uso
    if [[ $2 == com.apple.springboard ]]; then
      "$python" "$base/toque.py" "${ssh_iphone[@]}" -- inicio
    else
      "${ssh_iphone[@]}" -n mobile@127.0.0.1 "/var/jb/usr/bin/uiopen --bundleid $2"
    fi
    ;;
  log)
    [[ $# == 2 && $2 =~ ^[1-9][0-9]{0,2}$ ]] || uso
    "$python" - "$pmd" "$2" <<'PY'
import subprocess
import sys

try:
    subprocess.run([sys.argv[1], 'syslog', 'live'], timeout=int(sys.argv[2]), check=True)
except subprocess.TimeoutExpired:
    pass
PY
    ;;
  *) uso ;;
esac
