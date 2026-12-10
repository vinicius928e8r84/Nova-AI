#!/usr/bin/env python3
import pathlib
import sys

TROCAS = (
    ('children:"Configuração do Nova"', 'children:"Configuração do Encenario"'),
    ('children:"Nova AI — macOS local"', 'children:"Encenario — macOS local"'),
    (
        '" to get your free key. (Yeh key Nova ko video ka title aur description likhne mein madad karti hai)."',
        '" to get your free key. (Yeh key Encenario ko video ka title aur description likhne mein madad karti hai)."',
    ),
    (
        '"Se definido, o Nova fará upload deste vídeo específico na próxima vez."',
        '"Se definido, o Encenario fará upload deste vídeo específico na próxima vez."',
    ),
    ('uppercase",children:"Nova AI"}', 'uppercase",children:"Encenario"}'),
    ('children:"Nova Automation"', 'children:"Criar vídeo com IA"'),
    ('"Nova Motion Engine (Grátis e Instantâneo)"', '"Encenario Motion Engine (Grátis e Instantâneo)"'),
    (
        '"Digite a Chave de API Kling AI ou deixe vazio para usar o Nova Motion Engine"',
        '"Digite a Chave de API Kling AI ou deixe vazio para usar o Encenario Motion Engine"',
    ),
    ('"Uma nova versão do Nova AI está disponível."', '"Uma nova versão do Encenario está disponível."'),
    ('children:["Nova Pro Core",', 'children:["Núcleo Pro",'),
    ('"Nova Studio & Gemini AI"', '"Encenario Studio & Gemini AI"'),
    (
        '"O Motor Neural do Nova AI Studio está ativo. Toque abaixo para abrir o Gemini Pro no seu navegador, ou converse diretamente na tela principal do Nova AI!"',
        '"O Motor Neural do Encenario Studio está ativo. Toque abaixo para abrir o Gemini Pro no seu navegador, ou converse diretamente na tela principal do Encenario!"',
    ),
    (
        '"Fazenda de Navegadores Nova"}),b.jsx("span",{className:"hidden sm:inline',
        '"Fazenda de Navegadores"}),b.jsx("span",{className:"hidden sm:inline',
    ),
    ('"Perfil do iPhone removido do Nova."', '"Perfil do iPhone removido do Encenario."'),
    ('"Identidade do iPhone salva no Nova. Modelo: "', '"Identidade do iPhone salva no Encenario. Modelo: "'),
    (
        '"o app não respondeu ao pedido de idioma — feche e reabra o Nova"',
        '"o app não respondeu ao pedido de idioma — feche e reabra o Encenario"',
    ),
    ('"Nova (salvo no app)"', '"Encenario (salvo no app)"'),
)


class Falha(Exception):
    pass


def trocar(texto, velho, novo):
    antigos, novos = texto.count(velho), texto.count(novo)
    if antigos == 0 and novos == 1:
        return texto
    if antigos != 1 or novos != 0:
        raise Falha(f'esperava 1 ocorrência de {velho[:90]!r} e nenhuma de {novo[:90]!r}, achei {antigos} e {novos}')
    return texto.replace(velho, novo)


def trocar_todas(texto):
    for velho, novo in TROCAS:
        texto = trocar(texto, velho, novo)
    return texto


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: textos.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = trocar_todas(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
