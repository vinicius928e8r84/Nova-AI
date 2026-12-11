import os
import re
import shlex
import socket
import struct
import subprocess
import sys
import time
from collections import namedtuple

import humanizacao

LOOPBACK = 'localhost'
APP_DA_CAMERA = 'com.apple.camera'
BUNDLE = re.compile(r'[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9.-]+')
ENDERECO_WEB = re.compile(r'https?://\S+')


def medida(variavel, padrao):
    valor = int(os.environ.get(variavel) or padrao)
    if not 1 <= valor <= 65535:
        raise ValueError(f'{variavel} deve estar entre 1 e 65535.')
    return valor


def ler(conexao, tamanho):
    dados = bytearray()
    while len(dados) < tamanho:
        trecho = conexao.recv(tamanho - len(dados))
        if not trecho:
            raise ValueError('O TrollVNC encerrou a conexão antes de responder.')
        dados.extend(trecho)
    return dados


def iniciar_rfb(conexao):
    if ler(conexao, 12) != b'RFB 003.008\n':
        raise ValueError('Versão de VNC inesperada.')
    conexao.sendall(b'RFB 003.008\n')
    total = ler(conexao, 1)[0]
    if 1 not in ler(conexao, total):
        raise ValueError('O TrollVNC não aceitou a conexão reversa sem senha.')
    conexao.sendall(b'\x01')
    if ler(conexao, 4) != b'\x00' * 4:
        raise ValueError('O TrollVNC recusou a conexão reversa.')
    conexao.sendall(b'\x01')
    largura, altura, nome = struct.unpack('!HH16xI', ler(conexao, 24))
    ler(conexao, nome)
    return largura, altura


Operador = namedtuple('Operador', 'mao abrir')
SequenciaDaCamera = namedtuple('SequenciaDaCamera', 'alvo caminho foco disparo')


def base_da_captura(quadro):
    base = (medida('IPHONE_SHOT_LARGURA', 1242), medida('IPHONE_SHOT_ALTURA', 2208))
    return base[::-1] if quadro[0] > quadro[1] else base


def converter(ponto, quadro):
    base = base_da_captura(quadro)
    if any(not 0 <= eixo < limite for eixo, limite in zip(ponto, base)):
        raise ValueError(f'Coordenada fora da captura de {base[0]}×{base[1]}.')
    return tuple(eixo * pixels // limite for eixo, pixels, limite in zip(ponto, quadro, base))


def ponteiro(conexao, botao, ponto):
    conexao.sendall(struct.pack('!BBHH', 5, botao, *ponto))


def toque_de_mao(conexao, quadro, ponto, mao):
    inicio = converter(ponto, quadro)
    fim = mao.deslocar(inicio, quadro)
    metade = mao.duracao_do_toque() / 2000
    ponteiro(conexao, 1, inicio)
    time.sleep(metade)
    ponteiro(conexao, 1, fim)
    time.sleep(metade)
    ponteiro(conexao, 0, fim)


def pares(numeros):
    return [tuple(numeros[i:i + 2]) for i in range(0, len(numeros), 2)]


def alvo_aceito(alvo):
    return bool(BUNDLE.fullmatch(alvo) or ENDERECO_WEB.fullmatch(alvo))


def sequencia_pedida(valores, quadro):
    pontos, alvo, caminho = valores[:4], (valores[4:5] or [APP_DA_CAMERA])[0], valores[5:]
    if len(pontos) != 4:
        raise ValueError('O gesto camera pede x e y do foco e x e y do disparo.')
    if not alvo_aceito(alvo):
        raise ValueError(f'O app {alvo!r} não é bundle nem endereço web.')
    if len(caminho) % 2:
        raise ValueError('Cada botão do caminho até a câmera pede o par x e y.')
    foco, disparo, *botoes = pares(list(map(int, pontos + caminho)))
    for ponto in (foco, disparo, *botoes):
        converter(ponto, quadro)
    return SequenciaDaCamera(alvo, botoes, foco, disparo)


def fotografar(conexao, quadro, valores, operador):
    pedido = sequencia_pedida(valores, quadro)
    mao = operador.mao
    operador.abrir(pedido.alvo)
    for posicao, botao in enumerate(pedido.caminho, 1):
        time.sleep(mao.intervalo_do_caminho(posicao) / 1000)
        toque_de_mao(conexao, quadro, botao, mao)
    time.sleep(mao.intervalo('abrir_ate_o_foco') / 1000)
    toque_de_mao(conexao, quadro, pedido.foco, mao)
    time.sleep(mao.intervalo('espera_do_foco') / 1000)
    toque_de_mao(conexao, quadro, pedido.disparo, mao)


def executar(conexao, quadro, argumentos, operador):
    modo, *valores = argumentos
    if modo == 'inicio':
        ponteiro(conexao, 4, (0, 0))
        time.sleep(0.12)
        ponteiro(conexao, 0, (0, 0))
        return
    if modo == 'tap':
        toque_de_mao(conexao, quadro, tuple(map(int, valores)), operador.mao)
        return
    if modo == 'camera':
        fotografar(conexao, quadro, valores, operador)
        return
    arrastar(conexao, quadro, valores)


def arrastar(conexao, quadro, valores):
    x1, y1, x2, y2, milissegundos = map(int, valores)
    if not 100 <= milissegundos <= 5000:
        raise ValueError('A duração do gesto deve estar entre 100 e 5000 ms.')
    inicio = converter((x1, y1), quadro)
    fim = converter((x2, y2), quadro)
    etapas = max(1, milissegundos // 20)
    ponteiro(conexao, 1, inicio)
    for etapa in range(1, etapas + 1):
        time.sleep(milissegundos / etapas / 1000)
        ponto = tuple(a + (b - a) * etapa // etapas for a, b in zip(inicio, fim))
        ponteiro(conexao, 1, ponto)
    ponteiro(conexao, 0, fim)


def encaminhar(porta_mac, ssh):
    porta_iphone = medida('IPHONE_VNC_PORT', 41247)
    binario = os.environ.get('IPHONE_TROLLVNC_BIN') or '/var/mobile/.iphone-auto/trollvncserver'
    reverso = f'{LOOPBACK}:{porta_iphone}'
    comando = (
        'DISABLE_TWEAKS=1 /var/jb/usr/bin/timeout -k 2 20 '
        f'{shlex.quote(binario)} -reverse {reverso} -B off -C off -i off -I off'
    )
    destino = f'{reverso}:{LOOPBACK}:{porta_mac}'
    opcoes = ['-o', 'ExitOnForwardFailure=yes', '-R', destino]
    return subprocess.Popen([ssh[0], *opcoes, *ssh[1:], comando], stdin=subprocess.DEVNULL,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)


def abrir_o_app(ssh, alvo):
    pedido = f'--bundleid {alvo}' if BUNDLE.fullmatch(alvo) else shlex.quote(alvo)
    resposta = subprocess.run([ssh[0], '-n', *ssh[1:], f'/var/jb/usr/bin/uiopen {pedido}'], stdin=subprocess.DEVNULL,
                              capture_output=True, text=True)
    if resposta.returncode != 0:
        raise ValueError(f'O iPhone não abriu {alvo}.\n{resposta.stderr.strip()}')


def tocar(ssh, argumentos):
    arquivo = humanizacao.arquivo_do_ritmo()
    operador = Operador(humanizacao.carregar(arquivo), lambda alvo: abrir_o_app(ssh, alvo))
    with socket.socket() as ouvinte:
        ouvinte.bind((LOOPBACK, 0))
        ouvinte.listen(1)
        ouvinte.settimeout(8)
        tunel = encaminhar(ouvinte.getsockname()[1], ssh)
        erro = None
        try:
            canal, _ = ouvinte.accept()
            with canal:
                canal.settimeout(3)
                executar(canal, iniciar_rfb(canal), argumentos, operador)
                time.sleep(0.2)
        except (OSError, ValueError) as falha:
            erro = falha
        finally:
            tunel.terminate()
            _, diagnostico = tunel.communicate()
        if erro is not None:
            raise ValueError(f'{erro}\n{diagnostico.strip()}') from erro
    humanizacao.guardar(arquivo, operador.mao)


if __name__ == '__main__':
    separador = sys.argv.index('--gesto')
    try:
        tocar(sys.argv[1:separador], sys.argv[separador + 1:])
    except ValueError as erro:
        sys.exit(str(erro))
