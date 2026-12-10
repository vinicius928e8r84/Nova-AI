'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { ROTAS, SEGURAR_EM_MS, ambienteDoIphoneSh, percorrer } = require('../roteiros/489/toques');

const CASA = path.join('<usuário>', 'casa');
const APLICATIVOS = ['com.burbn.instagram', 'net.whatsapp.WhatsApp'];

test('cada app tem rota que abre a câmera e termina segurando o disparador para gravar', () => {
  for (const id of APLICATIVOS) {
    const rota = ROTAS[id];
    assert.ok(rota && rota.processo, id);
    assert.ok(rota.passos.length >= 2, `${id}: precisa abrir a câmera antes de gravar`);
    const [modo, x1, y1, x2, y2, ms] = rota.passos[rota.passos.length - 1].gesto;
    assert.strictEqual(modo, 'swipe', id);
    assert.deepStrictEqual([x1, y1], [x2, y2], `${id}: gravar é segurar parado no disparador`);
    assert.strictEqual(Number(ms), SEGURAR_EM_MS, id);
  }
});

const LARGURA_DA_CAPTURA = 1242;
const ALTURA_DA_CAPTURA = 2208;
const dentroDe = (valor, limite) => valor >= 0 && valor < limite;
const entre = (valor, minimo, maximo) => valor >= minimo && valor <= maximo;
const pontoNaCaptura = ([x, y]) => dentroDe(x, LARGURA_DA_CAPTURA) && dentroDe(y, ALTURA_DA_CAPTURA);

function pontosDoGesto([modo, ...valores]) {
  const numeros = (modo === 'tap' ? valores : valores.slice(0, 4)).map(Number);
  return numeros.filter((_, i) => i % 2 === 0).map((x, i) => [x, numeros[2 * i + 1]]);
}

const duracaoAceitaPeloToque = ([modo, ...valores]) => modo !== 'swipe' || entre(Number(valores[4]), 100, 5000);
const gestosDasRotas = () => APLICATIVOS.flatMap(id => ROTAS[id].passos.map(({ gesto }) => ({ id, gesto })));

test('os gestos ficam dentro da captura de 1242×2208 e no tempo que o toque.py aceita', () => {
  for (const { id, gesto } of gestosDasRotas()) {
    assert.ok(pontosDoGesto(gesto).every(pontoNaCaptura), `${id}: ${gesto.join(' ')}`);
    assert.ok(duracaoAceitaPeloToque(gesto), `${id}: ${gesto.join(' ')}`);
  }
});

test('percorrer espera cada toque terminar antes do próximo, sem travar o processo', async () => {
  const feitos = [];
  const tocar = async gesto => { await new Promise(resolve => setImmediate(resolve)); feitos.push(['toque', gesto[0]]); };
  const esperar = async ms => { feitos.push(['espera', ms]); };
  await percorrer({ passos: [{ gesto: ['tap', '1', '2'], esperar: 10 }, { gesto: ['swipe', '1', '2', '1', '2', '500'], esperar: 20 }] }, tocar, esperar);
  assert.deepStrictEqual(feitos, [['toque', 'tap'], ['espera', 10], ['toque', 'swipe'], ['espera', 20]]);
});

test('o iphone.sh usa o venv, a chave e o known_hosts do Mac, no 127.0.0.1 que está no known_hosts', () => {
  const env = ambienteDoIphoneSh(CASA, { PATH: '/bin' });
  assert.strictEqual(env.PATH, '/bin');
  assert.strictEqual(env.IPHONE_SSH_HOST, '127.0.0.1');
  assert.strictEqual(env.IPHONE_AUTO_VENV, path.join(CASA, '.local', 'share', 'iphone-auto', 'venv'));
  assert.strictEqual(env.IPHONE_SSH_IDENTITY, path.join(CASA, '.ssh', 'id_ed25519'));
  assert.strictEqual(env.IPHONE_SSH_KNOWN_HOSTS, path.join(CASA, '.ssh', 'known_hosts_iphone'));
});
