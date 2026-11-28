import os
import shlex
import socket
import struct
import subprocess
import sys
import time


LOOPBACK = 'localhost'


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


def converter(ponto, quadro):
    base = (medida('IPHONE_SHOT_LARGURA', 1242), medida('IPHONE_SHOT_ALTURA', 2208))
    if quadro[0] > quadro[1]:
        base = base[::-1]
    if any(not 0 <= eixo < limite for eixo, limite in zip(ponto, base)):
        raise ValueError(f'Coordenada fora da captura de {base[0]}×{base[1]}.')
    return tuple(eixo * pixels // limite for eixo, pixels, limite in zip(ponto, quadro, base))


def ponteiro(conexao, botao, ponto):
    conexao.sendall(struct.pack('!BBHH', 5, botao, *ponto))


def executar(conexao, quadro, argumentos):
    modo, *valores = argumentos
    if modo == 'inicio':
        ponteiro(conexao, 4, (0, 0))
        time.sleep(0.12)
        ponteiro(conexao, 0, (0, 0))
        return
    if modo == 'tap':
        ponto = converter(tuple(map(int, valores)), quadro)
        ponteiro(conexao, 1, ponto)
        time.sleep(0.12)
        ponteiro(conexao, 0, ponto)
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


def tocar(ssh, argumentos):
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
                executar(canal, iniciar_rfb(canal), argumentos)
                time.sleep(0.2)
        except (OSError, ValueError) as falha:
            erro = falha
        finally:
            tunel.terminate()
            _, diagnostico = tunel.communicate()
        if erro is not None:
            raise ValueError(f'{erro}\n{diagnostico.strip()}') from erro


if __name__ == '__main__':
    separador = sys.argv.index('--gesto')
    try:
        tocar(sys.argv[1:separador], sys.argv[separador + 1:])
    except ValueError as erro:
        sys.exit(str(erro))
