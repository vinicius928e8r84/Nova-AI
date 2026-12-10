'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { abrirNavegador, acharNavegador } = require('./cam-live-janela.palco');

const PREFIXO_DO_PERFIL = '--user-data-dir=';
const navegadorQueNaoAbre = (pasta) => {
  const script = path.join(pasta, 'chrome-falso.sh');
  fs.writeFileSync(script, `#!/bin/sh\necho "$$" > "${pasta}/pid"\necho "$@" > "${pasta}/argumentos"\nnice > "${pasta}/nice"\necho "o navegador falso nunca abre a porta" >&2\nexec sleep 60\n`, { mode: 0o755 });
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

test('no Linux o navegador da prova roda com nice de pelo menos 10, para não tirar CPU de quem divide a máquina', { skip: process.platform !== 'linux' && 'o nice da prova vale só no Linux' }, async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'camlive-navegador-nice-'));
  try {
    await assert.rejects(() => abrirNavegador(navegadorQueNaoAbre(pasta), 700));
    const nice = Number(fs.readFileSync(path.join(pasta, 'nice'), 'utf8'));
    assert.ok(nice >= 10, `o navegador rodou com nice ${nice}`);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

const CHROMIUM_CHEIO = ['chromium-1243', 'chrome-linux64', 'chrome'];
const HEADLESS_SHELL = ['chromium_headless_shell-1243', 'chrome-headless-shell-linux64', 'chrome-headless-shell'];

function casaComOPlaywright(...binarios) {
  const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'camlive-navegador-'));
  for (const partes of binarios) {
    const arquivo = path.join(casa, '.cache', 'ms-playwright', ...partes);
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, '');
  }
  return casa;
}

function comACasa(casa, chromeBin, corpo) {
  const antes = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, CHROME_BIN: process.env.CHROME_BIN };
  process.env.HOME = casa;
  process.env.USERPROFILE = casa;
  if (chromeBin) process.env.CHROME_BIN = chromeBin; else delete process.env.CHROME_BIN;
  try {
    return corpo();
  } finally {
    for (const [nome, valor] of Object.entries(antes)) {
      if (valor === undefined) delete process.env[nome]; else process.env[nome] = valor;
    }
    fs.rmSync(casa, { recursive: true, force: true });
  }
}

test('com o Chromium cheio e o headless shell no cache do Playwright, a janela usa o headless shell', () => {
  const casa = casaComOPlaywright(CHROMIUM_CHEIO, HEADLESS_SHELL);
  const esperado = path.join(casa, '.cache', 'ms-playwright', ...HEADLESS_SHELL);
  assert.strictEqual(comACasa(casa, null, acharNavegador), esperado);
});

test('sem o headless shell no cache, a janela usa o Chromium cheio do Playwright', () => {
  const casa = casaComOPlaywright(CHROMIUM_CHEIO);
  const esperado = path.join(casa, '.cache', 'ms-playwright', ...CHROMIUM_CHEIO);
  assert.strictEqual(comACasa(casa, null, acharNavegador), esperado);
});

test('o CHROME_BIN vale antes do headless shell', () => {
  const casa = casaComOPlaywright(CHROMIUM_CHEIO, HEADLESS_SHELL);
  const escolhido = path.join(casa, '.cache', 'ms-playwright', ...CHROMIUM_CHEIO);
  assert.strictEqual(comACasa(casa, escolhido, acharNavegador), escolhido);
});
