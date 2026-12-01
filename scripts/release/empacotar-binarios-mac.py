#!/usr/bin/env python3
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

PREFIXO_DO_HOMEBREW = '/opt/homebrew/'
PASTAS_DO_SISTEMA = ('/usr/lib/', '/System/Library/')


def dependencias(arquivo):
    linhas = subprocess.check_output(['/usr/bin/otool', '-L', str(arquivo)], text=True).splitlines()[1:]
    return [linha.strip().split(' (compatibility')[0] for linha in linhas]


def soma(arquivo):
    return hashlib.sha256(arquivo.read_bytes()).hexdigest()


class Reunidor:
    def __init__(self, raiz):
        self.raiz = raiz
        self.mapa = {}
        self.fila = []

    def quem_ja_usa(self, destino):
        return next((outra for outra, existente in self.mapa.items() if existente == destino), None)

    def registrar(self, origem, tipo):
        origem = Path(origem).resolve()
        if origem in self.mapa:
            return
        destino = self.raiz / tipo / origem.name
        igual = self.quem_ja_usa(destino)
        if igual is not None and soma(origem) != soma(igual):
            raise RuntimeError(f'Biblioteca em conflito: {origem.name}')
        self.mapa[origem] = destino
        if igual is None:
            self.fila.append((origem, destino))

    def aceitar(self, dependencia, origem):
        if dependencia.startswith(PREFIXO_DO_HOMEBREW):
            self.registrar(dependencia, 'lib')
        elif not dependencia.startswith(PASTAS_DO_SISTEMA) and dependencia != str(origem):
            raise RuntimeError(f'Dependência sem destino: {dependencia}')

    def percorrer(self):
        posicao = 0
        while posicao < len(self.fila):
            origem = self.fila[posicao][0]
            posicao += 1
            for dependencia in dependencias(origem):
                self.aceitar(dependencia, origem)


def argumentos_de_religacao(mapa, origem, destino):
    args = ['-id', '@loader_path/' + destino.name] if destino.parent.name == 'lib' else []
    prefixo = '@loader_path/../lib/' if destino.parent.name == 'bin' else '@loader_path/'
    for dependencia in dependencias(origem):
        if dependencia.startswith(PREFIXO_DO_HOMEBREW):
            args += ['-change', dependencia, prefixo + mapa[Path(dependencia).resolve()].name]
    return args


def copiar_e_religar(mapa, origem, destino):
    shutil.copy2(origem, destino)
    destino.chmod(0o755)
    args = argumentos_de_religacao(mapa, origem, destino)
    if args:
        subprocess.run(['/usr/bin/install_name_tool', *args, str(destino)], check=True, capture_output=True)
    subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(destino)], check=True, capture_output=True)
    return {'file': str(destino), 'sha256': soma(destino)}


def empacotar(raiz, nomes):
    (raiz / 'bin').mkdir(parents=True, exist_ok=True)
    (raiz / 'lib').mkdir(exist_ok=True)
    reunidor = Reunidor(raiz)
    for nome in nomes:
        reunidor.registrar(PREFIXO_DO_HOMEBREW + 'bin/' + nome, 'bin')
    reunidor.percorrer()
    manifesto = [copiar_e_religar(reunidor.mapa, origem, destino) for origem, destino in reunidor.fila]
    (raiz / 'manifest.json').write_text(json.dumps(manifesto, indent=2) + '\n')
    return len(reunidor.fila)


if __name__ == '__main__':
    destino = Path(sys.argv[1])
    total = empacotar(destino, sys.argv[2:])
    print(f'{total} executáveis e bibliotecas em {destino}')
