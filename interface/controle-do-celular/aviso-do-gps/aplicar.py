#!/usr/bin/env python3
import pathlib
import sys

PARAR_COM_AVISO = (
    'pPararComAviso=async()=>{if(!(!W||!SI))try{'
    'const pR=await SI.invoke("spoofer:stop-gps",{deviceId:W}).catch(()=>({}));'
    'const pAv=pR&&pR.avisoFuso;'
    'M("idle"),kI("GPS e fuso restaurados."+(pAv?` ⚠ ${pAv}`:"")),VI(pAv?"error":"idle")'
    '}catch(eI){kI(`Error: ${eI.message}`)}},'
)
INICIO_DO_PARAR = 'Ul=async()=>{if(!(!W||!SI))try{await SI.invoke("spoofer:stop-gps"'

SUBSTITUICOES = (
    (
        'SI.invoke("spoofer:set-location",{deviceId:W,latitude:pG.lat,longitude:pG.lon})',
        'SI.invoke("spoofer:set-location",{deviceId:W,latitude:pG.lat,longitude:pG.lon,countryCode:pG.countryCode})',
    ),
    (
        '`✓ GPS em ${pG.city} / ${pG.country} (IP ${pG.ip})`+pLT),VI("success"))',
        '`✓ GPS em ${pG.city} / ${pG.country} (IP ${pG.ip})`+pLT+(pA.aviso?` · ⚠ ${pA.aviso}`:"")),VI("success"))',
    ),
    (INICIO_DO_PARAR, PARAR_COM_AVISO + INICIO_DO_PARAR),
    (
        'yl==="set"&&b.jsxs("button",{onClick:Ul,className:"py-1.5',
        'yl==="set"&&b.jsxs("button",{onClick:pPararComAviso,className:"py-1.5',
    ),
)


def aplicar_uma(texto, velho, novo):
    if novo in texto:
        return texto
    ocorrencias = texto.count(velho)
    if ocorrencias != 1:
        raise SystemExit(f'esperava 1 ocorrência, achei {ocorrencias}: {velho[:90]!r}')
    return texto.replace(velho, novo)


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: aplicar.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    texto = bundle.read_text(encoding='utf-8')
    for velho, novo in SUBSTITUICOES:
        texto = aplicar_uma(texto, velho, novo)
    bundle.write_text(texto, encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
