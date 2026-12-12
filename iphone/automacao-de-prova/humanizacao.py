import json
import os
import random

DURACAO_DO_TOQUE_MS = (60, 140)
DESLOCAMENTO_DO_TOQUE = (0.005, 0.02)
INTERVALOS_MS = {
    'abrir_ate_o_foco': (2000, 4500),
    'espera_do_foco': (600, 1900),
}
ATE_O_BOTAO_DA_CAMERA_MS = (4600, 7000)
ABERTURA_DA_JANELA = (0.3, 0.7)
LARGURA_DA_JANELA = 0.3


class Mao:
    def __init__(self, sorteador=None, anterior=None):
        self.sorteador = sorteador or random.SystemRandom()
        self.anterior = dict(anterior or {})
        self.centro = self.sorteador.uniform(*ABERTURA_DA_JANELA)

    def novo_valor(self, nome, sortear, tambem_evitar=None):
        valor = sortear()
        while valor in (self.anterior.get(nome), tambem_evitar):
            valor = sortear()
        self.anterior[nome] = valor
        return valor

    def na_janela(self, faixa):
        menor, maior = faixa
        inicio = menor + (maior - menor) * (self.centro - LARGURA_DA_JANELA)
        fim = menor + (maior - menor) * (self.centro + LARGURA_DA_JANELA)
        return lambda: round(self.sorteador.uniform(inicio, fim))

    def duracao_do_toque(self):
        return self.novo_valor('duracao', self.na_janela(DURACAO_DO_TOQUE_MS))

    def intervalo(self, nome):
        return self.novo_valor(nome, self.na_janela(INTERVALOS_MS[nome]))

    def intervalo_do_caminho(self, posicao):
        botao_anterior = self.anterior.get(f'ate_o_botao_{posicao - 1}') if posicao > 1 else None
        return self.novo_valor(f'ate_o_botao_{posicao}', self.na_janela(ATE_O_BOTAO_DA_CAMERA_MS), botao_anterior)

    def deslocamento(self, menor_lado):
        return self.novo_valor('deslocamento', lambda: self.sortear_deslocamento(menor_lado))

    def sortear_deslocamento(self, menor_lado):
        modulo = max(1, round(self.sorteador.uniform(*DESLOCAMENTO_DO_TOQUE) * menor_lado))
        lado = self.sorteador.choice((-modulo, modulo))
        livre = self.sorteador.randint(-modulo, modulo)
        return (livre, lado) if self.sorteador.random() < 0.5 else (lado, livre)

    def deslocar(self, ponto, quadro):
        passo = self.deslocamento(min(quadro))
        return tuple(self.dentro(eixo, delta, limite) for eixo, delta, limite in zip(ponto, passo, quadro))

    @staticmethod
    def dentro(eixo, delta, limite):
        return eixo + delta if 0 <= eixo + delta < limite else eixo - delta


def arquivo_do_ritmo():
    padrao = os.path.join(os.path.expanduser('~'), '.local', 'share', 'iphone-auto', 'ritmo.json')
    return os.environ.get('IPHONE_AUTO_RITMO') or padrao


def lido(arquivo):
    try:
        with open(arquivo, encoding='utf-8') as aberto:
            anterior = json.load(aberto)
    except (OSError, ValueError):
        return {}
    if not isinstance(anterior, dict):
        return {}
    return {nome: tuple(valor) if isinstance(valor, list) else valor for nome, valor in anterior.items()}


def carregar(arquivo):
    return Mao(anterior=lido(arquivo))


def guardar(arquivo, mao):
    try:
        os.makedirs(os.path.dirname(arquivo), mode=0o700, exist_ok=True)
        with open(arquivo, 'w', encoding='utf-8') as aberto:
            json.dump(mao.anterior, aberto)
    except OSError as falha:
        raise ValueError(f'Não consegui guardar o ritmo em {arquivo}: {falha}') from falha
