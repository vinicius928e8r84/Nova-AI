#!/bin/sh
pid="$1"
atual="$2"
novo="$3"
trabalho="$4"
arquivo_de_falha="$5"
rotulo="$6"
segundos=0

trap 'launchctl remove "$rotulo" 2>/dev/null' EXIT

registrar_falha() {
  printf '%s\n' "$1" > "$arquivo_de_falha"
}

desistir() {
  registrar_falha "$1"
  rm -rf "$trabalho"
  exit 1
}

desfazer_e_reabrir() {
  registrar_falha "$1"
  if [ -d "$trabalho/anterior.app" ]; then
    rm -rf "$atual"
    mv "$trabalho/anterior.app" "$atual"
  fi
  rm -rf "$trabalho"
  open "$atual"
  exit 1
}

while kill -0 "$pid" 2>/dev/null; do
  segundos=$((segundos + 1))
  if [ "$segundos" -gt 120 ]; then
    desistir "O Encenario não fechou a tempo e a atualização não foi instalada. O app continua como estava."
  fi
  sleep 1
done

mv "$atual" "$trabalho/anterior.app" || desfazer_e_reabrir "Não consegui tirar a versão antiga do lugar. O app continua como estava."
mv "$novo" "$atual" || desfazer_e_reabrir "Não consegui colocar a versão nova no lugar. O app continua como estava."
xattr -dr com.apple.quarantine "$atual" 2>/dev/null
open "$atual" || desfazer_e_reabrir "A versão nova não abriu. Voltei para a versão anterior."
rm -rf "$trabalho"
