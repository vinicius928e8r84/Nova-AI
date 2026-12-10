import pathlib
import sys


class Falha(ValueError):
    pass


def tamanhos_aceitos(tamanho):
    return tamanho if isinstance(tamanho, tuple) else (tamanho,)


def cortar(texto, corte):
    ate, desde, tamanho, no_lugar = corte
    achados = texto.count(ate)
    if achados != 1:
        raise Falha(f'esperava 1 trecho antes do corte e achei {achados}: {ate[-70:]}')
    inicio = texto.index(ate) + len(ate)
    fim = texto.find(desde, inicio)
    if fim < 0 or fim - inicio not in tamanhos_aceitos(tamanho):
        raise Falha(f'o corte depois de "{ate[-40:]}" não tem {tamanho} caracteres até "{desde[:40]}"')
    return texto[:inicio] + no_lugar + texto[fim:]


def aplicar(texto, cortes):
    for corte in cortes:
        texto = cortar(texto, corte)
    return texto


def principal(argumentos, cortes):
    if len(argumentos) != 1:
        print('uso: <tabela>.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = aplicar(bundle.read_bytes().decode('utf-8'), cortes)
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0
