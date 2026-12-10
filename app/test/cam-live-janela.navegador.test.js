'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { abrirNavegador } = require('./cam-live-janela.palco');

const PREFIXO_DO_PERFIL = '--user-data-dir=';
const navegadorQueNaoAbre = (pasta) => {
  const script = path.join(pasta, 'chrome-falso.sh');
  fs.writeFileSync(script, `#!/bin/sh\necho "$$" > "${pasta}/pid"\necho "$@" > "${pasta}/argumentos"\necho "o navegador falso nunca abre a porta" >&2\nexec sleep 60\n`, { mode: 0o755 });
  return script;
};

const processoVive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test('o navegador que não abre uma página em tempo é derrubado, o perfil some e o erro traz o que ele escreveu', { skip: process.platform === 'win32' && 'o navegador falso é um script sh' }, async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'camlive-navegador-falso-'));
  try {
    const inicio = Date.now();
    await assert.rejects(
      () => abrirNavegador(navegadorQueNaoAbre(pasta), 700),
      (erro) => /a espera acabou: o navegador não abriu uma página/.test(erro.message) && erro.message.includes('o navegador falso nunca abre a porta'),
    );
    assert.ok(Date.now() - inicio < 10000, 'a falha tem de chegar logo depois do limite, e não só quando o job é cortado');
    const pid = Number(fs.readFileSync(path.join(pasta, 'pid'), 'utf8'));
    assert.strictEqual(processoVive(pid), false, 'o navegador que falhou não pode ficar vivo, senão o teste nunca termina');
    const perfil = fs.readFileSync(path.join(pasta, 'argumentos'), 'utf8').split(/\s+/).find((argumento) => argumento.startsWith(PREFIXO_DO_PERFIL)).slice(PREFIXO_DO_PERFIL.length);
    assert.strictEqual(fs.existsSync(perfil), false, 'o perfil temporário do navegador que falhou tem de ser apagado');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
