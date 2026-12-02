'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const CASA_DE_VERDADE = os.userInfo().homedir;

function automacaoDeMentira(pasta) {
  const registro = path.join(pasta, 'chamada.txt');
  fs.copyFileSync(path.join(RAIZ, 'iphone', 'automacao-de-prova', 'iphone.sh'), path.join(pasta, 'iphone.sh'));
  fs.mkdirSync(path.join(pasta, 'venv', 'bin'), { recursive: true });
  const python = path.join(pasta, 'venv', 'bin', 'python');
  fs.writeFileSync(python, `#!/bin/bash\nprintf '%s\\n' "HOME=$HOME" "$@" > '${registro}'\n`);
  fs.chmodSync(python, 0o755);
  return registro;
}

test('o toque do roteiro 446 usa a chave, o pino e o host 127.0.0.1 da casa de verdade, mesmo com o HOME do lote', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-gesto-446-'));
  const ambienteAntes = { ...process.env };
  try {
    const registro = automacaoDeMentira(pasta);
    Object.assign(process.env, {
      HOME: path.join(pasta, 'lote', 'casa'),
      IPHONE_AUTO_DIR: pasta,
      NOVA_LOTE_RAIZ: RAIZ
    });
    delete process.env.IPHONE_SSH_HOST;
    const { gesto } = require('../roteiros/446-aparelho.js');
    gesto('tap', 621, 1950);
    const chamada = fs.readFileSync(registro, 'utf8').trim().split('\n');
    assert.strictEqual(chamada[0], `HOME=${CASA_DE_VERDADE}`);
    assert.strictEqual(chamada[chamada.indexOf('-i') + 1], path.join(CASA_DE_VERDADE, '.ssh', 'id_ed25519'));
    assert.ok(chamada.includes(`UserKnownHostsFile=${path.join(CASA_DE_VERDADE, '.ssh', 'known_hosts_iphone')}`));
    assert.strictEqual(chamada[chamada.indexOf('--') + 1], '127.0.0.1');
  } finally {
    for (const nome of Object.keys(process.env)) if (!(nome in ambienteAntes)) delete process.env[nome];
    Object.assign(process.env, ambienteAntes);
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test('o arraste do roteiro 446 vai da esquerda para a direita, da FOTO para o VÍDEO, na mesma altura', () => {
  const { ARRASTE_DA_FOTO_PARA_O_VIDEO: [xInicial, yInicial, xFinal, yFinal] } = require('../roteiros/446-aparelho.js');
  assert.ok(xInicial < xFinal, `o dedo sai em x=${xInicial} e chega em x=${xFinal}`);
  assert.strictEqual(yInicial, yFinal);
});
