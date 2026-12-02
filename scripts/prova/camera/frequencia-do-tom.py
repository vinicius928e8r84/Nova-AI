import array
import math
import sys

PRIMEIRA = 200
ULTIMA = 4000
PASSO = 10


def potencia_na_frequencia(amostras, taxa, frequencia):
    coeficiente = 2 * math.cos(2 * math.pi * frequencia / taxa)
    anterior = anteprimeiro = 0.0
    for amostra in amostras:
        anterior, anteprimeiro = amostra + coeficiente * anterior - anteprimeiro, anterior
    return anterior * anterior + anteprimeiro * anteprimeiro - coeficiente * anterior * anteprimeiro


def main():
    taxa = int(sys.argv[1])
    amostras = array.array("h")
    amostras.frombytes(sys.stdin.buffer.read())
    frequencias = range(PRIMEIRA, ULTIMA + 1, PASSO)
    print(max(frequencias, key=lambda frequencia: potencia_na_frequencia(amostras, taxa, frequencia)))


main()
