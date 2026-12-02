#!/bin/sh
set -e
D="$(cd "$(dirname "$0")" && pwd)"
P="$D/.."
T="$(mktemp -d "${TMPDIR:-/tmp}/ponte-testes.XXXXXX")"
trap 'rm -rf "$T"' EXIT
QUADROS="-framework Foundation -framework CoreMedia -framework CoreVideo -framework CoreGraphics -framework CoreImage -framework ImageIO -framework QuartzCore"
if [ -f "$P/Tweak.x" ]; then
    sed 's/^%ctor {$/__attribute__((constructor)) static void iniciarPonte(void) {/' "$P/Tweak.x" > "$T/Ponte_inteira.m"
    cp "$P/Pipeline.h" "$T/Pipeline.h"
    FONTES="$T/Ponte_inteira.m"
    DEFINE=-DPONTE_INTEIRA
    OUTRAS=
else
    FONTES="$P/Runtime.m $P/Controle.m $P/Estado.m $P/Quadros.m $P/Tamanhos.m $P/Grafo.m $P/CicloDoGrafo.m $P/Foto.m $P/Audio.m $P/Saidas.m $P/Ganchos.m $P/Soquete.m"
    DEFINE=
    OUTRAS="$P/Runtime.m $P/Quadros.m $P/Tamanhos.m $P/Grafo.m $P/CicloDoGrafo.m $P/Foto.m $P/Audio.m $P/Saidas.m $P/Soquete.m"
fi

clang -g -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" $QUADROS -o "$T/ciclo_do_grafo_test" "$D/ciclo_do_grafo_test.m" $FONTES
for n in 1 2 3; do "$T/ciclo_do_grafo_test" > "$T/saida.txt" 2>&1; echo "tentativa $n codigo=$?"; done
lldb -b -o run -o "bt all" -o "register read" -o quit -- "$T/ciclo_do_grafo_test" 2>&1 | grep -v "^ok " | head -120
exit 0
