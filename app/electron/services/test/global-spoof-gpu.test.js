'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { criarPerfilTemporario, criarPerfilDeNomeLivre, carregarPerfilSalvo } = require('../global-spoof-perfil');

const DESKTOP = { id: 'desktop' };
const IPHONE = { id: 'iphone-15', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' };
const ANDROID = { id: 'pixel-8', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' };

const GPUS_DO_IPHONE = ['Apple GPU'];
const GPUS_DO_ANDROID = ['Adreno (TM) 750', 'Adreno (TM) 740', 'Mali-G715 MC10', 'Mali-G720 MC12', 'Mali-G68 MC4'];
const GPUS_DO_WINDOWS = ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce RTX 4070', 'NVIDIA GeForce RTX 3080', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) RX 6700 XT', 'NVIDIA GeForce GTX 1660 Super'];

function pastaDeDados(t) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-gpu-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  return { getPath: () => pasta, pasta };
}

function sortearSempre(t, valores) {
  let chamada = 0;
  t.mock.method(Math, 'random', () => valores[chamada++ % valores.length]);
}

const gpuDe = (perfil) => ({ vendor: perfil.webglVendor, renderer: perfil.webglRenderer, platformStr: perfil.platformStr });

test('o perfil temporário abre com a mesma GPU em duas aberturas, mesmo com o sorteio dando outro número', (t) => {
  for (const aparelho of [DESKTOP, IPHONE, ANDROID]) {
    sortearSempre(t, [0.05, 0.95, 0.5, 0.3, 0.7]);
    const primeira = gpuDe(criarPerfilTemporario({ ...aparelho }));
    sortearSempre(t, [0.9, 0.1, 0.6, 0.8, 0.2]);
    const segunda = gpuDe(criarPerfilTemporario({ ...aparelho }));
    assert.deepStrictEqual(segunda, primeira, aparelho.id);
  }
});

test('o perfil temporário tem a GPU do aparelho que imita: iPhone com a da Apple, Android com a do celular, desktop com a de computador', () => {
  assert.deepStrictEqual(gpuDe(criarPerfilTemporario({ ...IPHONE })), { vendor: 'Apple Inc.', renderer: 'Apple GPU', platformStr: 'iPhone' });
  assert.deepStrictEqual(gpuDe(criarPerfilTemporario({ ...ANDROID })), { vendor: 'Google Inc. (Qualcomm)', renderer: 'Adreno (TM) 750', platformStr: 'Linux aarch64' });
  assert.deepStrictEqual(gpuDe(criarPerfilTemporario({ ...DESKTOP })), { vendor: 'Google Inc. (NVIDIA)', renderer: 'NVIDIA GeForce RTX 3060', platformStr: 'Win32' });
});

test('o perfil novo de nome livre tem a GPU da plataforma do aparelho, e o de iPhone nunca tem RTX', (t) => {
  const casos = [[IPHONE, GPUS_DO_IPHONE, 'ios'], [ANDROID, GPUS_DO_ANDROID, 'android'], [DESKTOP, GPUS_DO_WINDOWS, 'windows']];
  for (const [aparelho, permitidas, plataforma] of casos) {
    for (const sorteio of [0, 0.4, 0.99]) {
      sortearSempre(t, [sorteio]);
      const dados = pastaDeDados(t);
      const id = criarPerfilDeNomeLivre({ app: dados, browserFarmService: null }, 'Meu perfil', aparelho, {});
      const perfil = carregarPerfilSalvo(dados, id);
      assert.strictEqual(perfil.platform, plataforma);
      assert.ok(permitidas.includes(perfil.webglRenderer), `${aparelho.id}: ${perfil.webglRenderer}`);
      if (plataforma === 'ios') assert.doesNotMatch(perfil.webglRenderer, /RTX|GTX|NVIDIA|Adreno|Mali/);
    }
  }
});

test('o perfil salvo guarda a GPU na primeira abertura e a repete nas seguintes, em vez de sortear de novo', (t) => {
  const dados = pastaDeDados(t);
  const arquivo = path.join(dados.pasta, 'farm_profiles.json');
  fs.writeFileSync(arquivo, JSON.stringify([{ id: 'profile_01', name: 'Antigo', platform: 'android' }]));
  sortearSempre(t, [0.0]);
  const primeira = gpuDe(carregarPerfilSalvo(dados, 'profile_01'));
  sortearSempre(t, [0.99]);
  const segunda = gpuDe(carregarPerfilSalvo(dados, 'profile_01'));
  assert.deepStrictEqual(segunda, primeira);
  assert.ok(GPUS_DO_ANDROID.includes(primeira.renderer));
  assert.strictEqual(JSON.parse(fs.readFileSync(arquivo, 'utf8'))[0].webglRenderer, primeira.renderer);
});

test('o perfil antigo de iPhone sem GPU gravada ganha a da Apple na próxima abertura e a mantém', (t) => {
  const dados = pastaDeDados(t);
  const arquivo = path.join(dados.pasta, 'farm_profiles.json');
  fs.writeFileSync(arquivo, JSON.stringify([{ id: 'profile_01', name: 'Antigo', platform: 'ios' }]));
  sortearSempre(t, [0.99]);
  assert.strictEqual(carregarPerfilSalvo(dados, 'profile_01').webglRenderer, 'Apple GPU');
  sortearSempre(t, [0.0]);
  assert.strictEqual(carregarPerfilSalvo(dados, 'profile_01').webglRenderer, 'Apple GPU');
});
