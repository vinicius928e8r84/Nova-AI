'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { garantirPortas, portasDaProva } = require('../roteiros/394/ambiente');

const comPastaTemporaria = (corpo) => async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-portas-394-'));
  try {
    await corpo(pasta);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
};

const ocupar = (porta) => new Promise((resolver) => {
  const servidor = net.createServer();
  servidor.once('error', () => resolver(null));
  servidor.listen(porta, '127.0.0.1', () => resolver(servidor));
});

test('garantirPortas escolhe duas portas livres e diferentes, que não são as fixas de antes', comPastaTemporaria(async (pasta) => {
  const antigas = (await Promise.all([18382, 19382].map(ocupar))).filter(Boolean);
  try {
    const { feed, cdp } = await garantirPortas(pasta);
    assert.notStrictEqual(feed, cdp);
    assert.ok(![18382, 19382].includes(feed) && ![18382, 19382].includes(cdp));
    for (const porta of [feed, cdp]) {
      const servidor = await ocupar(porta);
      assert.ok(servidor, `a porta ${porta} não estava livre`);
      servidor.close();
    }
  } finally {
    antigas.forEach((servidor) => servidor.close());
  }
}));

test('as portas ficam guardadas na pasta da prova e os outros comandos leem as mesmas', comPastaTemporaria(async (pasta) => {
  const escolhidas = await garantirPortas(pasta);
  assert.deepStrictEqual(await garantirPortas(pasta), escolhidas);
  assert.deepStrictEqual(portasDaProva(pasta), escolhidas);
}));

test('portasDaProva avisa em português quando ninguém escolheu as portas ainda', comPastaTemporaria(async (pasta) => {
  assert.throws(() => portasDaProva(pasta), /as portas da prova ainda não foram escolhidas/);
}));
