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
    FONTES="$P/Runtime.m $P/Controle.m $P/Estado.m $P/Quadros.m $P/Grafo.m $P/CicloDoGrafo.m $P/Foto.m $P/Audio.m $P/Saidas.m $P/Ganchos.m $P/Soquete.m"
    DEFINE=
    OUTRAS="$P/Runtime.m $P/Quadros.m $P/Grafo.m $P/CicloDoGrafo.m $P/Foto.m $P/Audio.m $P/Saidas.m $P/Soquete.m"
fi

for otimizacao in -O0 -O2; do
    clang -dynamiclib -fobjc-arc -Wno-unused-function -Werror "$otimizacao" -undefined dynamic_lookup \
        -I "$D/falso" -I "$P" $QUADROS -o "$T/ponte$otimizacao.dylib" $FONTES
    echo "compilou sem aviso com $otimizacao"
done

clang -fobjc-arc -Wno-unused-function $DEFINE -I "$D/falso" -I "$P" -I "$T" $QUADROS -o "$T/ponte_test" "$D/ponte_test.m" $OUTRAS
"$T/ponte_test" "$(awk '/^Version: / { print $2 }' "$P/control")"
clang -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" $QUADROS -o "$T/ganchos_test" "$D/ganchos_test.m" "$P/Controle.m" "$P/Estado.m" $OUTRAS
"$T/ganchos_test"
clang -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" $QUADROS -o "$T/ciclo_do_grafo_test" "$D/ciclo_do_grafo_test.m" $FONTES
clang -fsanitize=address -g -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" $QUADROS -o "$T/ciclo_asan" "$D/ciclo_do_grafo_test.m" $FONTES; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do ASAN_OPTIONS=detect_leaks=0 "$T/ciclo_asan" > "$T/asan.txt" 2>&1 || { grep -v "^ok" "$T/asan.txt" | head -60; break; }; done; "$T/ciclo_do_grafo_test"
clang -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" -I "$T" $QUADROS -o "$T/foto_test" "$D/foto_test.m" $OUTRAS
"$T/foto_test"
clang -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" -I "$T" $QUADROS -o "$T/foto_saida_test" "$D/foto_saida_test.m" $OUTRAS
"$T/foto_saida_test"
clang -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" $QUADROS -o "$T/saidas_test" "$D/saidas_test.m" $FONTES
"$T/saidas_test"
clang -fobjc-arc -Wno-unused-function -I "$D/falso" -I "$P" $QUADROS -o "$T/quadros_test" "$D/quadros_test.m" $FONTES
"$T/quadros_test"
