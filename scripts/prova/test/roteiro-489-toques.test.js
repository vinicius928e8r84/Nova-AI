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

test('os gestos ficam dentro da captura de 1242×2208 e no tempo que o toque.py aceita', () => {
  for (const id of APLICATIVOS) {
    for (const { gesto } of ROTAS[id].passos) {
      const [modo, ...valores] = gesto;
      const pontos = (modo === 'tap' ? valores : valores.slice(0, 4)).map(Number);
      for (let i = 0; i < pontos.length; i += 2) {
        assert.ok(pontos[i] >= 0 && pontos[i] < 1242 && pontos[i + 1] >= 0 && pontos[i + 1] < 2208, `${id}: ${gesto.join(' ')}`);
      }
      if (modo === 'swipe') assert.ok(Number(valores[4]) >= 100 && Number(valores[4]) <= 5000, `${id}: ${gesto.join(' ')}`);
    }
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
