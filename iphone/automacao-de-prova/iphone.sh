#!/bin/bash
set -euo pipefail
umask 077

base=$(cd "$(dirname "$0")" && pwd)
venv=${IPHONE_AUTO_VENV:-$base/venv}
python="$venv/bin/python"
pmd="$venv/bin/pymobiledevice3"
ssh_iphone=(ssh -p "${IPHONE_SSH_PORT:-2222}" -l "${IPHONE_SSH_USER:-mobile}"
  -o BatchMode=yes -o ConnectTimeout=5 -o StrictHostKeyChecking=yes)
if [[ -n ${IPHONE_SSH_IDENTITY:-} ]]; then
  ssh_iphone+=(-i "$IPHONE_SSH_IDENTITY" -o IdentitiesOnly=yes)
fi
if [[ -n ${IPHONE_SSH_KNOWN_HOSTS:-} ]]; then
  ssh_iphone+=(-o "UserKnownHostsFile=$IPHONE_SSH_KNOWN_HOSTS")
fi
ssh_iphone+=(-- "${IPHONE_SSH_HOST:-localhost}")

ir_ao_inicio() {
  for _ in 1 2; do
    "$python" "$base/toque.py" "${ssh_iphone[@]}" --gesto inicio
    sleep 1
  done
}

uso() {
  printf '%s\n' 'Uso: iphone.sh shot <arquivo.png> | tap <x> <y> | swipe <x1> <y1> <x2> <y2> [ms] | abrir <bundle> | camera <x_foco> <y_foco> <x_disparo> <y_disparo> [<bundle|url> [<x> <y>]...] | log <segundos>' >&2
  exit 2
}

case "${1:-}" in
  shot)
    [[ $# == 2 && $2 == *.png ]] || uso
    "$pmd" developer dvt screenshot -- "$2"
    ;;
  tap)
    [[ $# == 3 ]] || uso
    "$python" "$base/toque.py" "${ssh_iphone[@]}" --gesto tap "$2" "$3"
    ;;
  swipe)
    [[ $# == 5 || $# == 6 ]] || uso
    "$python" "$base/toque.py" "${ssh_iphone[@]}" --gesto swipe "$2" "$3" "$4" "$5" "${6:-350}"
    ;;
  abrir)
    [[ $# == 2 && $2 =~ ^[[:alnum:]][[:alnum:].-]*\.[[:alnum:].-]+$ ]] || uso
    if [[ $2 == com.apple.springboard ]]; then
      "$python" "$base/toque.py" "${ssh_iphone[@]}" --gesto inicio
    else
      ir_ao_inicio
      "${ssh_iphone[0]}" -n "${ssh_iphone[@]:1}" "/var/jb/usr/bin/uiopen --bundleid $2"
    fi
    ;;
  camera)
    [[ $# -ge 5 ]] || uso
    ir_ao_inicio
    "$python" "$base/toque.py" "${ssh_iphone[@]}" --gesto camera "${@:2}"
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
