import struct
import sys
import zlib

DIGITOS = {
    "0": ("111", "101", "101", "101", "111"),
    "1": ("010", "110", "010", "010", "111"),
    "2": ("111", "001", "111", "100", "111"),
    "3": ("111", "001", "111", "001", "111"),
    "4": ("101", "101", "111", "001", "001"),
    "5": ("111", "100", "111", "001", "111"),
    "6": ("111", "100", "111", "101", "111"),
    "7": ("111", "001", "001", "001", "001"),
    "8": ("111", "101", "111", "101", "111"),
    "9": ("111", "101", "111", "001", "111"),
}
ESCALA = 3
LINHA_FINA = (255, 0, 0)
LINHA_GROSSA = (0, 90, 255)
FUNDO_DO_NUMERO = (0, 0, 0)
COR_DO_NUMERO = (255, 255, 0)
CANAIS = {2: 3, 6: 4}
FORMATOS_ACEITOS = {(8, 2, 0), (8, 6, 0)}


def paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b if pb <= pc else c


def ler_png(caminho):
    with open(caminho, "rb") as arquivo:
        dados = arquivo.read()
    if dados[:8] != b"\x89PNG\r\n\x1a\n":
        raise SystemExit("o arquivo não é PNG")
    posicao, comprimidos, cabecalho = 8, b"", None
    while posicao < len(dados):
        tamanho, tipo = struct.unpack(">I4s", dados[posicao:posicao + 8])
        corpo = dados[posicao + 8:posicao + 8 + tamanho]
        posicao += 12 + tamanho
        if tipo == b"IHDR":
            cabecalho = struct.unpack(">IIBBBBB", corpo)
        elif tipo == b"IDAT":
            comprimidos += corpo
    largura, altura, profundidade, tipo_de_cor, _, _, entrelacado = cabecalho
    if (profundidade, tipo_de_cor, entrelacado) not in FORMATOS_ACEITOS:
        raise SystemExit("só PNG de 8 bits, RGB ou RGBA, sem entrelaçamento")
    return largura, altura, CANAIS[tipo_de_cor], zlib.decompress(comprimidos)


def desfiltrar(largura, altura, canais, bruto):
    passo = largura * canais
    linhas, anterior = [], bytearray(passo)
    for y in range(altura):
        base = y * (passo + 1)
        filtro, atual = bruto[base], bytearray(bruto[base + 1:base + 1 + passo])
        for i in range(passo):
            esquerda = atual[i - canais] if i >= canais else 0
            cima = anterior[i]
            diagonal = anterior[i - canais] if i >= canais else 0
            soma = (0, esquerda, cima, (esquerda + cima) // 2, paeth(esquerda, cima, diagonal))[filtro]
            atual[i] = (atual[i] + soma) & 255
        linhas.append(atual)
        anterior = atual
    return [bytearray(b for i, b in enumerate(linha) if i % canais < 3) if canais == 4 else linha for linha in linhas]


def pintar(linhas, x, y, cor):
    if 0 <= y < len(linhas) and 0 <= x * 3 < len(linhas[0]):
        linhas[y][x * 3:x * 3 + 3] = bytes(cor)


def pintar_retangulo(linhas, area, cor):
    x0, y0, largura, altura = area
    for y in range(y0, y0 + altura):
        for x in range(x0, x0 + largura):
            pintar(linhas, x, y, cor)


def pontos_do_digito(digito):
    return [(coluna, linha) for linha, bits in enumerate(DIGITOS[digito]) for coluna, bit in enumerate(bits) if bit == "1"]


def escrever_numero(linhas, texto, x0, y0):
    pintar_retangulo(linhas, (x0, y0, (len(texto) * 4 + 1) * ESCALA, 7 * ESCALA), FUNDO_DO_NUMERO)
    for indice, digito in enumerate(texto):
        inicio = x0 + ESCALA + indice * 4 * ESCALA
        for coluna, linha in pontos_do_digito(digito):
            pintar_retangulo(linhas, (inicio + coluna * ESCALA, y0 + ESCALA + linha * ESCALA, ESCALA, ESCALA), COR_DO_NUMERO)


def cor_da_linha(valor, passo):
    return LINHA_GROSSA if valor % (passo * 5) == 0 else LINHA_FINA


def desenhar_grade(linhas, largura, altura, passo):
    for valor in range(0, largura, passo):
        pintar_retangulo(linhas, (valor, 0, 1, altura), cor_da_linha(valor, passo))
    for valor in range(0, altura, passo):
        pintar_retangulo(linhas, (0, valor, largura, 1), cor_da_linha(valor, passo))
    for valor in range(0, largura, passo):
        escrever_numero(linhas, str(valor), valor + 2, 2)
    for valor in range(passo, altura, passo):
        escrever_numero(linhas, str(valor), 2, valor + 2)


def bloco(tipo, corpo):
    return struct.pack(">I", len(corpo)) + tipo + corpo + struct.pack(">I", zlib.crc32(tipo + corpo))


def gravar_png(caminho, linhas, largura, altura):
    bruto = b"".join(b"\x00" + bytes(linha) for linha in linhas)
    with open(caminho, "wb") as arquivo:
        arquivo.write(b"\x89PNG\r\n\x1a\n")
        arquivo.write(bloco(b"IHDR", struct.pack(">IIBBBBB", largura, altura, 8, 2, 0, 0, 0)))
        arquivo.write(bloco(b"IDAT", zlib.compress(bruto, 6)))
        arquivo.write(bloco(b"IEND", b""))


def principal(entrada, saida, passo):
    largura, altura, canais, bruto = ler_png(entrada)
    linhas = desfiltrar(largura, altura, canais, bruto)
    desenhar_grade(linhas, largura, altura, passo)
    gravar_png(saida, linhas, largura, altura)
    print(f"{largura}x{altura} grade de {passo} px")


if __name__ == "__main__":
    principal(sys.argv[1], sys.argv[2], int(sys.argv[3]))
