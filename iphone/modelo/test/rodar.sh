#!/bin/bash
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"
bash "$AQUI/caracterizacao.sh" || exit 1
exec bash "$AQUI/termico.sh"
