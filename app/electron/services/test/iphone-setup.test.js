'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { encenar } = require('./iphone-setup.palco');
const { CENAS } = require('./iphone-setup.cenas');

const ARQUIVO_ESPERADO = path.join(__dirname, 'iphone-setup.esperado.json');

async function gravarEsperado() {
  const diario = {};
  for (const cena of CENAS) diario[cena.nome] = await encenar(cena);
  fs.writeFileSync(ARQUIVO_ESPERADO, `${JSON.stringify(diario, null, 2)}\n`);
}

if (process.env.ATUALIZAR_DIARIO_DO_SETUP === '1') {
  test('grava o diário das cenas de preparação do iPhone', gravarEsperado);
} else {
  const ESPERADO = JSON.parse(fs.readFileSync(ARQUIVO_ESPERADO, 'utf8'));

  test('cada cena gravada tem a sua cena e vice-versa', () => {
    assert.deepStrictEqual(CENAS.map((cena) => cena.nome), Object.keys(ESPERADO));
  });

  test('a instalação consulta a versão declarada no pacote da câmera', async () => {
    const pacote = path.resolve(__dirname, '../../../../iphone/camera/control');
    const [, versao] = fs.readFileSync(pacote, 'utf8').match(/^Version: (\S+)$/m);
    const cena = CENAS.find(({ nome }) => nome === 'com tudo já instalado só reenvia o helper de fuso e conta o que já estava');
    const { comandos } = await encenar(cena);
    const comparar = `/var/jb/usr/bin/dpkg --compare-versions '${versao}' ge '${versao}' && echo yes || echo no`;
    assert.ok(comandos.some(({ comando }) => comando === comparar));
  });

  for (const cena of CENAS) {
    test(`setup do iPhone: ${cena.nome}`, async () => {
      const registro = await encenar(cena);
      assert.deepStrictEqual(registro, ESPERADO[cena.nome]);
      assert.strictEqual(JSON.stringify(registro), JSON.stringify(ESPERADO[cena.nome]), 'a ordem das chaves mudou');
    });
  }
}
