import os
import random
import socket
import struct
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import humanizacao
import toque

QUADRO = (1242, 2208)


class Registro:
    def __init__(self):
        self.linhas = []

    def sendall(self, dados):
        _, botao, x, y = struct.unpack('!BBHH', dados)
        self.linhas.append(('ponteiro', botao, x, y))

    def dormir(self, segundos):
        self.linhas.append(('dormir', segundos))

    def abrir(self, alvo):
        self.linhas.append(('abrir', alvo))


def operador_de(registro, semente=1):
    return toque.Operador(humanizacao.Mao(random.Random(semente)), registro.abrir)


def tocar_uma_vez(ponto, operador, quadro=QUADRO):
    registro = Registro()
    with mock.patch.object(toque.time, 'sleep', registro.dormir):
        toque.executar(registro, quadro, ['tap', *map(str, ponto)], operador)
    return registro.linhas


class Toque(unittest.TestCase):
    def test_o_toque_desce_no_ponto_desliza_um_pouco_e_sobe_onde_parou(self):
        linhas = tocar_uma_vez((600, 1000), operador_de(Registro()))
        descer, primeira, deslizar, segunda, subir = linhas
        self.assertEqual(descer, ('ponteiro', 1, 600, 1000))
        self.assertEqual(deslizar[:2], ('ponteiro', 1))
        self.assertEqual(subir, ('ponteiro', 0, deslizar[2], deslizar[3]))
        self.assertEqual(primeira[0], 'dormir')
        self.assertEqual(segunda[0], 'dormir')

    def test_a_duracao_soma_entre_60_e_140_ms_e_o_deslocamento_fica_entre_6_e_25_pixels(self):
        for semente in range(200):
            _, (_, primeira), deslizar, (_, segunda), _ = tocar_uma_vez((600, 1000), operador_de(Registro(), semente))
            self.assertTrue(0.060 <= primeira + segunda <= 0.140, primeira + segunda)
            passo = max(abs(deslizar[2] - 600), abs(deslizar[3] - 1000))
            self.assertTrue(6 <= passo <= 25, passo)

    def test_toques_seguidos_da_mesma_mao_nao_repetem_duracao_nem_deslocamento(self):
        operador = operador_de(Registro())
        toques = [tocar_uma_vez((600, 1000), operador) for _ in range(200)]
        duracoes = [linhas[1][1] + linhas[3][1] for linhas in toques]
        deslocamentos = [(linhas[2][2], linhas[2][3]) for linhas in toques]
        self.assertTrue(all(a != b for a, b in zip(duracoes, duracoes[1:])))
        self.assertTrue(all(a != b for a, b in zip(deslocamentos, deslocamentos[1:])))

    def test_toque_na_quina_nunca_sai_do_quadro(self):
        for ponto in ((0, 0), (1241, 2207)):
            for semente in range(100):
                linhas = tocar_uma_vez(ponto, operador_de(Registro(), semente))
                for _, _, x, y in (linha for linha in linhas if linha[0] == 'ponteiro'):
                    self.assertTrue(0 <= x < 1242 and 0 <= y < 2208, (x, y))

    def test_o_toque_segue_a_escala_do_quadro_do_vnc(self):
        linhas = tocar_uma_vez((621, 1104), operador_de(Registro()), quadro=(414, 736))
        self.assertEqual(linhas[0], ('ponteiro', 1, 207, 368))
        passo = max(abs(linhas[2][2] - 207), abs(linhas[2][3] - 368))
        self.assertTrue(2 <= passo <= 8, passo)

    def test_ponto_fora_da_captura_continua_recusado_sem_enviar_nada(self):
        registro = Registro()
        with mock.patch.object(toque.time, 'sleep', registro.dormir):
            with self.assertRaisesRegex(ValueError, 'fora da captura'):
                toque.executar(registro, QUADRO, ['tap', '1242', '10'], operador_de(registro))
        self.assertEqual(registro.linhas, [])


def fotografar(operador, valores=('621', '900', '621', '1950')):
    registro = Registro()
    operador = toque.Operador(operador.mao, registro.abrir)
    with mock.patch.object(toque.time, 'sleep', registro.dormir):
        toque.executar(registro, QUADRO, ['camera', *valores], operador)
    return registro.linhas


def pausas_longas(linhas):
    return [linha[1] for linha in linhas if linha[0] == 'dormir' and linha[1] > 0.5]


class SequenciaDaCamera(unittest.TestCase):
    def test_abre_espera_toca_o_foco_espera_e_dispara_nessa_ordem(self):
        linhas = fotografar(operador_de(Registro()))
        tipos = [linha[0] if linha[0] != 'ponteiro' else 'p%d' % linha[1] for linha in linhas]
        self.assertEqual(tipos, ['abrir', 'dormir', 'p1', 'dormir', 'p1', 'dormir', 'p0', 'dormir', 'p1', 'dormir', 'p1', 'dormir', 'p0'])
        self.assertEqual(linhas[0], ('abrir', 'com.apple.camera'))
        self.assertEqual(linhas[2][2:], (621, 900))
        self.assertEqual(linhas[8][2:], (621, 1950))

    def test_os_intervalos_ficam_nas_faixas_de_mao_real_e_nunca_sao_zero(self):
        operador = operador_de(Registro(), 3)
        for _ in range(200):
            ate_o_foco, espera = pausas_longas(fotografar(operador))
            self.assertTrue(2.0 <= ate_o_foco <= 4.5, ate_o_foco)
            self.assertTrue(0.6 <= espera <= 1.9, espera)

    def test_duas_sequencias_seguidas_nao_tem_os_mesmos_intervalos(self):
        operador = operador_de(Registro(), 5)
        anterior = pausas_longas(fotografar(operador))
        for _ in range(200):
            atual = pausas_longas(fotografar(operador))
            self.assertTrue(all(a != b for a, b in zip(anterior, atual)), (anterior, atual))
            anterior = atual

    def test_o_foco_e_o_disparo_tem_duracoes_diferentes(self):
        linhas = fotografar(operador_de(Registro()))
        foco = linhas[3][1] + linhas[5][1]
        disparo = linhas[9][1] + linhas[11][1]
        self.assertNotEqual(foco, disparo)

    def test_sem_os_quatro_valores_nada_e_aberto_nem_tocado(self):
        self.assertEqual(recusado(['1', '2', '3'], 'foco'), [])

    def test_app_que_nao_e_bundle_nem_endereco_web_e_recusado_antes_de_abrir(self):
        for alvo in ('com.apple.camera; reboot', 'file:///etc/passwd', 'camera', '-x.y'):
            self.assertEqual(recusado(['1', '2', '3', '4', alvo], 'app'), [], alvo)

    def test_caminho_com_coordenada_sem_par_e_recusado_antes_de_abrir(self):
        self.assertEqual(recusado(['1', '2', '3', '4', 'com.burbn.instagram', '10'], 'par'), [])

    def test_botao_do_caminho_fora_da_captura_e_recusado_antes_de_abrir(self):
        self.assertEqual(recusado(['1', '2', '3', '4', 'com.burbn.instagram', '10', '2208'], 'fora da captura'), [])

    def test_foco_fora_da_captura_e_recusado_antes_de_abrir(self):
        self.assertEqual(recusado(['1242', '2', '3', '4'], 'fora da captura'), [])

    def test_se_a_camera_nao_abre_ninguem_toca_na_tela(self):
        registro = Registro()

        def falhar(_alvo):
            raise ValueError('O iPhone não abriu a Câmera.')

        with mock.patch.object(toque.time, 'sleep', registro.dormir):
            with self.assertRaisesRegex(ValueError, 'não abriu'):
                toque.executar(registro, QUADRO, ['camera', '1', '2', '3', '4'], toque.Operador(humanizacao.Mao(), falhar))
        self.assertEqual(registro.linhas, [])


def recusado(valores, motivo):
    registro = Registro()
    with mock.patch.object(toque.time, 'sleep', registro.dormir):
        with unittest.TestCase().assertRaisesRegex(ValueError, motivo):
            toque.executar(registro, QUADRO, ['camera', *valores], operador_de(registro))
    return registro.linhas


DO_TIKTOK = ('621', '900', '621', '1880', 'com.zhiliaoapp.musically', '621', '2130')
DO_WHATSAPP = ('621', '900', '621', '1980', 'net.whatsapp.WhatsApp', '1090', '130', '300', '600')


class CameraDeOutroApp(unittest.TestCase):
    def test_abre_o_app_espera_toca_o_botao_da_camera_e_segue_com_foco_e_disparo(self):
        linhas = fotografar(operador_de(Registro()), DO_TIKTOK)
        tipos = [linha[0] if linha[0] != 'ponteiro' else 'p%d' % linha[1] for linha in linhas]
        self.assertEqual(tipos, ['abrir'] + ['dormir', 'p1', 'dormir', 'p1', 'dormir', 'p0'] * 3)
        self.assertEqual(linhas[0], ('abrir', 'com.zhiliaoapp.musically'))
        self.assertEqual([linha[2:] for linha in linhas if linha[:2] == ('ponteiro', 1)][::2], [(621, 2130), (621, 900), (621, 1880)])

    def test_cada_botao_do_caminho_espera_de_4_6_a_7_s_e_o_resto_segue_as_faixas_da_camera(self):
        operador = operador_de(Registro(), 7)
        for _ in range(200):
            primeiro, segundo, ate_o_foco, espera = pausas_longas(fotografar(operador, DO_WHATSAPP))
            self.assertTrue(4.6 <= primeiro <= 7.0 and 4.6 <= segundo <= 7.0, (primeiro, segundo))
            self.assertNotEqual(primeiro, segundo)
            self.assertTrue(2.0 <= ate_o_foco <= 4.5, ate_o_foco)
            self.assertTrue(0.6 <= espera <= 1.9, espera)

    def test_duas_sequencias_seguidas_no_mesmo_app_nao_tem_os_mesmos_intervalos(self):
        operador = operador_de(Registro(), 11)
        anterior = pausas_longas(fotografar(operador, DO_WHATSAPP))
        for _ in range(200):
            atual = pausas_longas(fotografar(operador, DO_WHATSAPP))
            self.assertTrue(all(a != b for a, b in zip(anterior, atual)), (anterior, atual))
            anterior = atual

    def test_o_safari_abre_o_endereco_e_vai_direto_ao_foco(self):
        endereco = 'http://localhost:8765/pagina-de-prova.html?modo=toques'
        linhas = fotografar(operador_de(Registro()), ('621', '900', '621', '1950', endereco))
        self.assertEqual(linhas[0], ('abrir', endereco))
        self.assertEqual(len(pausas_longas(linhas)), 2)


class AberturaDaCamera(unittest.TestCase):
    def test_abre_o_app_camera_pelo_uiopen_do_ssh_do_iphone(self):
        with mock.patch.object(toque.subprocess, 'run') as rodar:
            rodar.return_value = mock.Mock(returncode=0, stderr='')
            toque.abrir_o_app(['ssh', '-p', '2222', '--', 'localhost'], 'com.apple.camera')
        self.assertEqual(rodar.call_args.args[0], ['ssh', '-n', '-p', '2222', '--', 'localhost', '/var/jb/usr/bin/uiopen --bundleid com.apple.camera'])

    def test_recusa_do_iphone_vira_erro_com_o_que_o_ssh_disse(self):
        with mock.patch.object(toque.subprocess, 'run') as rodar:
            rodar.return_value = mock.Mock(returncode=255, stderr='Connection refused\n')
            with self.assertRaisesRegex(ValueError, 'não abriu com.apple.camera.\nConnection refused'):
                toque.abrir_o_app(['ssh', '--', 'localhost'], 'com.apple.camera')

    def test_abre_outro_app_pelo_bundle(self):
        with mock.patch.object(toque.subprocess, 'run') as rodar:
            rodar.return_value = mock.Mock(returncode=0, stderr='')
            toque.abrir_o_app(['ssh', '--', 'localhost'], 'net.whatsapp.WhatsApp')
        self.assertEqual(rodar.call_args.args[0][-1], '/var/jb/usr/bin/uiopen --bundleid net.whatsapp.WhatsApp')

    def test_abre_o_endereco_no_safari_com_o_endereco_entre_aspas_para_o_shell_do_iphone(self):
        with mock.patch.object(toque.subprocess, 'run') as rodar:
            rodar.return_value = mock.Mock(returncode=0, stderr='')
            toque.abrir_o_app(['ssh', '--', 'localhost'], 'http://localhost:8765/p.html?modo=toques&vezes=2')
        self.assertEqual(rodar.call_args.args[0][-1], "/var/jb/usr/bin/uiopen 'http://localhost:8765/p.html?modo=toques&vezes=2'")


class ServidorDeMentira:
    def __init__(self, porta, tamanho):
        self.porta = porta
        self.tamanho = tamanho
        self.recebido = []
        self.fio = threading.Thread(target=self.atender)
        self.fio.start()

    def atender(self):
        with socket.create_connection(('localhost', self.porta), timeout=5) as canal:
            canal.sendall(b'RFB 003.008\n')
            canal.recv(12)
            canal.sendall(bytes([1, 1]))
            canal.recv(1)
            canal.sendall(b'\x00' * 4)
            canal.recv(1)
            canal.sendall(struct.pack('!HH16xI', *self.tamanho, 4) + b'nova')
            while True:
                dados = canal.recv(6)
                if not dados:
                    return
                self.recebido.append(struct.unpack('!BBHH', dados))

    def terminate(self):
        self.fio.join()

    def communicate(self):
        return '', ''


class ToqueDePontaAPonta(unittest.TestCase):
    def test_o_toque_passa_pelo_rfb_e_o_ritmo_fica_guardado_para_o_proximo(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        arquivo = os.path.join(pasta.name, 'ritmo.json')
        servidores = []

        def encaminhar(porta, ssh):
            servidores.append(ServidorDeMentira(porta, QUADRO))
            return servidores[-1]

        duracoes = []
        for _ in range(2):
            with mock.patch.dict(os.environ, {'IPHONE_AUTO_RITMO': arquivo}), \
                    mock.patch.object(toque, 'encaminhar', encaminhar), \
                    mock.patch.object(toque.time, 'sleep', lambda segundos: None):
                toque.tocar(['ssh', '--', 'localhost'], ['tap', '600', '1000'])
            duracoes.append(humanizacao.carregar(arquivo).anterior['duracao'])
        self.assertEqual([evento[1] for evento in servidores[0].recebido], [1, 1, 0])
        self.assertEqual(servidores[0].recebido[0][2:], (600, 1000))
        self.assertNotEqual(duracoes[0], duracoes[1])


if __name__ == '__main__':
    unittest.main()
