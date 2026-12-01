'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { portasDaProva, registrar } = require('./ambiente');

const NOMES_SECRETOS = /KEY|TOKEN|SECRET|PASS|AUTH|COOKIE|CREDENTIAL|SESSION|PRIVATE/i;
const VALORES_MOSTRADOS = new Set(['HOME', 'TMPDIR', 'XPC_SERVICE_NAME', 'LAUNCH_INSTANCEID', '__CF_USER_TEXT_ENCODING', 'ELECTRON_RUN_AS_NODE', 'ELECTRON_ENABLE_LOGGING', 'ELECTRON_NO_ATTACH_CONSOLE']);
const PASTAS_DE_BANCO = /Storage|leveldb|Cache|IndexedDB/;
const LINHAS_POR_ARQUIVO_DE_LOG = 25;
const LINHAS_DO_SAMPLE = 45;

const JANELAS_DO_PROCESSO = `ObjC.import('CoreGraphics');
const lista = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionAll, $.kCGNullWindowID)));
const pid = Number($.NSProcessInfo.processInfo.environment.objectForKey('PID_DO_APP').js);
JSON.stringify(lista.filter((janela) => janela.kCGWindowOwnerPID === pid).map((janela) => ({ camada: janela.kCGWindowLayer, tela: janela.kCGWindowIsOnscreen === 1, tamanho: janela.kCGWindowBounds })));`;

function nomesEValoresDoAmbiente(saidaDoPs) {
  const partes = saidaDoPs.split(/\s(?=[A-Za-z_][A-Za-z0-9_]*=)/).slice(1);
  return partes.map((parte) => {
    const igual = parte.indexOf('=');
    return [parte.slice(0, igual), parte.slice(igual + 1)];
  });
}

function resumirAmbiente(saidaDoPs) {
  const variaveis = nomesEValoresDoAmbiente(saidaDoPs);
  const mostradas = variaveis.filter(([nome]) => VALORES_MOSTRADOS.has(nome) && !NOMES_SECRETOS.test(nome)).map(([nome, valor]) => `${nome}=${valor}`);
  const nomes = variaveis.map(([nome]) => nome).sort();
  return `${variaveis.length} variáveis: ${nomes.join(' ')}\nvalores conhecidos: ${mostradas.join(' ') || 'nenhum'}`;
}

function rodar(programa, args, opcoes = {}) {
  const resposta = spawnSync(programa, args, { encoding: 'utf8', timeout: 30000, maxBuffer: 1 << 24, ...opcoes });
  return `${resposta.stdout || ''}${resposta.stderr || ''}`.trim() || `(sem saída, status ${resposta.status})`;
}

function ultimasLinhas(texto, quantas) {
  return texto.split('\n').slice(-quantas).join('\n');
}

function primeirasLinhas(texto, quantas) {
  return texto.split('\n').slice(0, quantas).join('\n');
}

const ehLogForaDosBancos = (caminho) => caminho.endsWith('.log') && !PASTAS_DE_BANCO.test(caminho);

function logsDoApp(dadosDoApp) {
  if (!fs.existsSync(dadosDoApp)) return 'pasta de dados do app não existe';
  const arquivos = [];
  const visitar = (pasta, fundo) => {
    for (const item of fs.readdirSync(pasta, { withFileTypes: true })) {
      const completo = path.join(pasta, item.name);
      if (item.isDirectory() && fundo < 2) visitar(completo, fundo + 1);
      else if (item.isFile() && ehLogForaDosBancos(completo)) arquivos.push(completo);
    }
  };
  visitar(dadosDoApp, 0);
  if (!arquivos.length) return `nenhum .log em ${dadosDoApp}`;
  return arquivos.map((arquivo) => `--- ${path.relative(dadosDoApp, arquivo)} (${fs.statSync(arquivo).size} bytes)\n${ultimasLinhas(fs.readFileSync(arquivo, 'utf8'), LINHAS_POR_ARQUIVO_DE_LOG)}`).join('\n');
}

async function estadoDaPortaDeDepuracao(porta) {
  try {
    const resposta = await fetch(`http://127.0.0.1:${porta}/json/list`, { signal: AbortSignal.timeout(3000) });
    const alvos = (await resposta.json()).map((alvo) => `${alvo.type} url=${alvo.url} título=${JSON.stringify(alvo.title)}`);
    return `responde (${resposta.status}); alvos: ${alvos.join(' | ') || 'nenhum'}`;
  } catch (erro) {
    return `não responde (${erro.cause?.code || erro.message})`;
  }
}

function secoesDoProcesso(pid, porta) {
  return [
    ['linha de comando e tempo de vida', rodar('/bin/ps', ['-o', 'pid=,ppid=,etime=,stat=,command=', '-p', String(pid)])],
    ['ambiente', resumirAmbiente(rodar('/bin/ps', ['eww', '-o', 'command=', '-p', String(pid)]))],
    [`portas em escuta do processo (a de depuração é ${porta})`, rodar('/usr/sbin/lsof', ['-nP', '-a', '-p', String(pid), '-iTCP', '-sTCP:LISTEN'])],
    ['janelas do processo (fora da tela ou com tamanho vazio contam como sem janela)', rodar('/usr/bin/osascript', ['-l', 'JavaScript', '-e', JANELAS_DO_PROCESSO], { env: { ...process.env, PID_DO_APP: String(pid) } })],
    ['pilha da thread principal (sample de 2 s)', primeirasLinhas(rodar('/usr/bin/sample', [String(pid), '2'], { timeout: 40000 }), LINHAS_DO_SAMPLE)],
  ];
}

async function diagnosticarOApp({ caminhos, pids, motivo }) {
  const porta = portasDaProva(caminhos.trabalho).cdp;
  registrar(`##### diagnóstico do app (${motivo}): pids ${pids.join(', ') || 'nenhum'}`);
  registrar(`porta de depuração ${porta}: ${await estadoDaPortaDeDepuracao(porta)}`);
  for (const pid of pids) {
    for (const [titulo, texto] of secoesDoProcesso(pid, porta)) registrar(`--- pid ${pid}: ${titulo}\n${texto}`);
  }
  registrar(`--- log do app\n${logsDoApp(caminhos.dadosDoApp)}`);
  registrar('##### fim do diagnóstico');
}

module.exports = { diagnosticarOApp, resumirAmbiente };
