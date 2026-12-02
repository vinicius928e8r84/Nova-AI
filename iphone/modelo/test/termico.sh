#!/bin/bash
set -u
AQUI="$(cd "$(dirname "$0")" && pwd)"
MODELO="${NOVAMODEL_FONTES:-$AQUI/..}"
T="$(mktemp -d "${TMPDIR:-/tmp}/novathermal-caracterizacao.XXXXXX")"
trap 'rm -rf "$T"' EXIT

arquivos_do_alvo() {
    sed -n "s/^$1_FILES *= *//p" "$MODELO/Makefile"
}

mkdir -p "$T/fontes/termico"
cp "$MODELO"/termico/*.h "$T/fontes/termico/"
for arquivo in $(arquivos_do_alvo NovaThermal); do
    sed -e "s#/var/tmp/nova-thermal-control.json#$T/controle.json#g" \
        "$MODELO/$arquivo" > "$T/fontes/$arquivo"
done

if ! clang -fobjc-arc -Wall -Wno-unused-function -framework Foundation -I "$AQUI" \
    "$AQUI/termico_roteiro.m" "$AQUI/substrate_termico_falso.m" "$T"/fontes/termico/*.m \
    -o "$T/gancho" 2> "$T/compilacao.txt"; then
    cat "$T/compilacao.txt"
    echo "FALHA: o tweak térmico não compilou"
    exit 1
fi
if [ -s "$T/compilacao.txt" ]; then
    cat "$T/compilacao.txt"
    echo "FALHA: o tweak térmico compilou com aviso"
    exit 1
fi

if NOVATHERMAL_CONTROLE="$T/controle.json" "$T/gancho" > "$T/relatorio.txt" 2>&1; then
    cat "$T/relatorio.txt"
    echo "NOVATHERMAL: O ESTADO TÉRMICO RESPONDE COMO O ESPERADO ($(grep -c '^ok: ' "$T/relatorio.txt") cenas)"
else
    cat "$T/relatorio.txt"
    echo "NOVATHERMAL: O ESTADO TÉRMICO DIVERGE DO ESPERADO"
    exit 1
fi
