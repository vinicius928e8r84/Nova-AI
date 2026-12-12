import json
import os
import random
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import humanizacao

QUADRO_DO_8_PLUS = (1242, 2208)
QUADRO_EM_PONTOS = (414, 736)


class Repetidor(random.Random):
    def __init__(self, valores):
        super().__init__(0)
        self.valores = list(valores)
        self.chamadas = 0

    def uniform(self, a, b):
        self.chamadas += 1
        return self.valores.pop(0)


def sessoes(quantidade):
    return [humanizacao.Mao(random.Random(semente)) for semente in range(quantidade)]


class FaixasDaMao(unittest.TestCase):
    def test_duracao_do_toque_fica_entre_60_e_140_ms_e_nunca_repete_em_seguida(self):
        for mao in sessoes(200):
            duracoes = [mao.duracao_do_toque() for _ in range(30)]
            self.assertTrue(all(60 <= valor <= 140 for valor in duracoes), duracoes)
            self.assertTrue(all(a != b for a, b in zip(duracoes, duracoes[1:])), duracoes)

    def test_intervalos_ficam_nas_faixas_e_nunca_repetem_em_seguida(self):
        faixas = {'abrir_ate_o_foco': (2000, 4500), 'espera_do_foco': (600, 1900)}
        for mao in sessoes(200):
            for nome, (menor, maior) in faixas.items():
                valores = [mao.intervalo(nome) for _ in range(30)]
                self.assertTrue(all(menor <= valor <= maior for valor in valores), (nome, valores))
                self.assertTrue(all(a != b for a, b in zip(valores, valores[1:])), (nome, valores))

    def test_espera_ate_cada_botao_do_caminho_fica_entre_4600_e_7000_ms_e_nunca_repete_a_do_botao_anterior(self):
        for mao in sessoes(200):
            valores = [mao.intervalo_do_caminho(posicao) for posicao in range(1, 4)]
            self.assertTrue(all(4600 <= valor <= 7000 for valor in valores), valores)
            self.assertTrue(all(a != b for a, b in zip(valores, valores[1:])), valores)

    def test_deslocamento_no_8_plus_nunca_e_nulo_e_fica_entre_6_e_25_pixels(self):
        for mao in sessoes(200):
            for _ in range(30):
                passo = mao.deslocamento(min(QUADRO_DO_8_PLUS))
                self.assertTrue(6 <= max(abs(eixo) for eixo in passo) <= 25, passo)

    def test_deslocamento_em_pontos_fica_entre_2_e_8(self):
        for mao in sessoes(200):
            for _ in range(30):
                passo = mao.deslocamento(min(QUADRO_EM_PONTOS))
                self.assertTrue(2 <= max(abs(eixo) for eixo in passo) <= 8, passo)

    def test_deslocar_na_quina_do_quadro_continua_dentro_dele_e_sai_do_lugar(self):
        for mao in sessoes(200):
            for ponto in ((0, 0), (1241, 2207), (0, 2207)):
                destino = mao.deslocar(ponto, QUADRO_DO_8_PLUS)
                self.assertTrue(0 <= destino[0] < 1242 and 0 <= destino[1] < 2208, destino)
                self.assertNotEqual(destino, ponto)

    def test_cada_sessao_tem_o_seu_jeito_dentro_da_faixa(self):
        centros = {mao.centro for mao in sessoes(50)}
        self.assertGreater(len(centros), 40)
        self.assertTrue(all(0.3 <= centro <= 0.7 for centro in centros))


class ValorIgualAoAnterior(unittest.TestCase):
    def test_sorteia_de_novo_enquanto_o_valor_for_igual_ao_anterior(self):
        sorteador = Repetidor([0.5, 100.0, 100.0, 100.0, 120.0])
        mao = humanizacao.Mao(sorteador)
        self.assertEqual(mao.duracao_do_toque(), 100)
        self.assertEqual(mao.duracao_do_toque(), 120)
        self.assertEqual(sorteador.chamadas, 5)

    def test_o_anterior_vindo_do_arquivo_tambem_conta(self):
        sorteador = Repetidor([0.5, 100.0, 130.0])
        mao = humanizacao.Mao(sorteador, anterior={'duracao': 100})
        self.assertEqual(mao.duracao_do_toque(), 130)

    def test_o_botao_seguinte_do_caminho_sorteia_de_novo_se_repetir_a_espera_do_botao_anterior(self):
        sorteador = Repetidor([0.5, 5000.0, 5000.0, 5100.0])
        mao = humanizacao.Mao(sorteador)
        self.assertEqual(mao.intervalo_do_caminho(1), 5000)
        self.assertEqual(mao.intervalo_do_caminho(2), 5100)


class RitmoNoArquivo(unittest.TestCase):
    def setUp(self):
        self.pasta = tempfile.TemporaryDirectory()
        self.addCleanup(self.pasta.cleanup)
        self.arquivo = os.path.join(self.pasta.name, 'sub', 'ritmo.json')

    def sequencia(self):
        mao = humanizacao.carregar(self.arquivo)
        valores = {
            'intervalos': (mao.intervalo('abrir_ate_o_foco'), mao.intervalo('espera_do_foco')),
            'duracoes': (mao.duracao_do_toque(), mao.duracao_do_toque()),
            'deslocamentos': (mao.deslocamento(1242), mao.deslocamento(1242)),
        }
        humanizacao.guardar(self.arquivo, mao)
        return valores

    def test_duas_sequencias_seguidas_nao_repetem_nenhum_intervalo(self):
        anterior = self.sequencia()
        for _ in range(300):
            atual = self.sequencia()
            self.assertTrue(all(a != b for a, b in zip(anterior['intervalos'], atual['intervalos'])), (anterior, atual))
            anterior = atual

    def test_toques_seguidos_de_sequencias_seguidas_nao_repetem_duracao_nem_deslocamento(self):
        corridas = [self.sequencia() for _ in range(300)]
        for nome in ('duracoes', 'deslocamentos'):
            fluxo = [valor for corrida in corridas for valor in corrida[nome]]
            self.assertTrue(all(a != b for a, b in zip(fluxo, fluxo[1:])), nome)

    def test_o_mesmo_botao_do_caminho_em_sequencias_seguidas_nao_repete_a_espera(self):
        anterior = None
        for _ in range(300):
            mao = humanizacao.carregar(self.arquivo)
            atual = (mao.intervalo_do_caminho(1), mao.intervalo_do_caminho(2))
            humanizacao.guardar(self.arquivo, mao)
            if anterior:
                self.assertTrue(all(a != b for a, b in zip(anterior, atual)), (anterior, atual))
            anterior = atual

    def test_o_arquivo_guarda_so_o_ultimo_valor_de_cada_nome(self):
        self.sequencia()
        with open(self.arquivo, encoding='utf-8') as aberto:
            guardado = json.load(aberto)
        self.assertEqual(sorted(guardado), ['abrir_ate_o_foco', 'deslocamento', 'duracao', 'espera_do_foco'])

    def test_arquivo_estragado_ou_de_outro_formato_recomeca_sem_anterior(self):
        os.makedirs(os.path.dirname(self.arquivo))
        for conteudo in ('{nao e json', '[1, 2]', '"texto"'):
            with open(self.arquivo, 'w', encoding='utf-8') as aberto:
                aberto.write(conteudo)
            self.assertEqual(humanizacao.carregar(self.arquivo).anterior, {})

    def test_sem_arquivo_recomeca_sem_anterior(self):
        self.assertEqual(humanizacao.carregar(self.arquivo).anterior, {})

    def test_guardar_onde_nao_da_para_escrever_diz_o_arquivo(self):
        bloqueio = os.path.join(self.pasta.name, 'arquivo')
        with open(bloqueio, 'w', encoding='utf-8') as aberto:
            aberto.write('x')
        destino = os.path.join(bloqueio, 'ritmo.json')
        with self.assertRaisesRegex(ValueError, 'ritmo.json'):
            humanizacao.guardar(destino, humanizacao.Mao())

    def test_o_arquivo_do_ritmo_vem_do_ambiente(self):
        with mock.patch.dict(os.environ, {'IPHONE_AUTO_RITMO': '/tmp/ritmo-de-teste.json'}):
            self.assertEqual(humanizacao.arquivo_do_ritmo(), '/tmp/ritmo-de-teste.json')

    def test_sem_o_ambiente_o_arquivo_do_ritmo_fica_na_pasta_da_ferramenta_instalada(self):
        with mock.patch.dict(os.environ, {'IPHONE_AUTO_RITMO': ''}):
            self.assertTrue(humanizacao.arquivo_do_ritmo().endswith(os.path.join('.local', 'share', 'iphone-auto', 'ritmo.json')))


if __name__ == '__main__':
    unittest.main()
