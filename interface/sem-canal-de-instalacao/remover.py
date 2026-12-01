#!/usr/bin/env python3
import pathlib
import sys

REMOCOES = (
    (
        'HG=F.useRef(0),iG=F.useRef(null),$G=F.useRef(null)',
        'HG=F.useRef(0),$G=F.useRef(null)',
    ),
    (
        ',F.useCallback(()=>{iG.current&&iG.current();const K=e.virtualCam.onInstallProgress(iI=>{kl(iI),iI.phase==="complete"?(rG(!1),setTimeout(()=>fe(),1500)):iI.phase==="error"&&(rG(!1),Gl(iI.message))});iG.current=K},[]);const zZ=',
        ';const zZ=',
    ),
    (
        ',F.useEffect(()=>()=>{iG.current&&iG.current()},[]);const fe=',
        ';const fe=',
    ),
    (
        'onInstallProgress:e=>G("virtual-cam:install-progress",e),',
        '',
    ),
)


def remover(texto):
    for antes, depois in REMOCOES:
        achados = texto.count(antes)
        if achados != 1:
            raise ValueError(f'esperava 1 trecho e achei {achados}: {antes[:70]}')
        texto = texto.replace(antes, depois)
    return texto


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: remover.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = remover(bundle.read_bytes().decode('utf-8'))
    except ValueError as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
