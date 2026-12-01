'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ErroDeDialogo, acharDialogo, linhaDoDialogo } = require('../dialogo');
const { criarVigia } = require('../vigia');
const { listarJanelas } = require('../janelas');
const { executarOLote } = require('../lote');
const { gravarRelatoDoDialogo } = require('../relato-do-dialogo');
const { corpoComRoteiro, criarGhFalso, criarMaquinaFalsa, pastaTemporaria, prAberta, sha } = require('./auxiliar');

const janelaDoMac = ({ app, titulo = '', camada = 0, largura = 1200, altura = 800 }) => ({ app, titulo, camada, largura, altura, pid: 10 });
const janelaDoWindows = (app, titulo = '', classe = 'Chrome_WidgetWin_1') => ({ app, titulo, classe, pid: 10 });
const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

test('no Mac, só a janela de diálogo do sistema conta, e a do Electron em camada de alerta', () => {
  const paz = [janelaDoMac({ app: 'Finder' }), janelaDoMac({ app: 'Dock', camada: 20 }), janelaDoMac({ app: 'Electron', titulo: 'Nova AI' }), janelaDoMac({ app: 'Window Server', camada: 25 })];
  assert.equal(acharDialogo('mac', paz), null);
  const firewall = janelaDoMac({ app: 'UserNotificationCenter', titulo: 'Deseja permitir que o aplicativo "Electron" aceite conexões de rede de entrada?' });
  assert.deepEqual(acharDialogo('mac', [...paz, firewall]), { titulo: firewall.titulo, app: 'UserNotificationCenter' });
  assert.equal(acharDialogo('mac', [janelaDoMac({ app: 'SecurityAgent' })]).app, 'SecurityAgent');
  assert.equal(acharDialogo('mac', [janelaDoMac({ app: 'CoreServicesUIAgent', titulo: 'Nova AI' })]).app, 'CoreServicesUIAgent');
  assert.deepEqual(acharDialogo('mac', [janelaDoMac({ app: 'Electron', camada: 8 })]), { titulo: '', app: 'Electron' });
  assert.deepEqual(acharDialogo('mac', [janelaDoMac({ app: 'Electron', largura: 420, altura: 190 })]), { titulo: '', app: 'Electron' });
  assert.equal(acharDialogo('mac', [janelaDoMac({ app: 'Electron' })]), null);
  assert.equal(acharDialogo('mac', [janelaDoMac({ app: 'Electron', titulo: 'Nova AI', largura: 420, altura: 190 })]), null);
  assert.equal(acharDialogo('mac', [janelaDoMac({ app: 'Ghostty', largura: 420, altura: 190 })]), null);
});

test('no Windows, conta o aviso do firewall, o UAC, o SmartScreen e a caixa de erro do Electron', () => {
  const paz = [janelaDoWindows('explorer', '', 'Shell_TrayWnd'), janelaDoWindows('opera', 'Pull requests'), janelaDoWindows('electron', 'Nova AI')];
  assert.equal(acharDialogo('windows', paz), null);
  const firewall = janelaDoWindows('wf', 'Alerta de Segurança do Windows', '#32770');
  assert.deepEqual(acharDialogo('windows', [...paz, firewall]), { titulo: 'Alerta de Segurança do Windows', app: 'wf' });
  assert.equal(acharDialogo('windows', [janelaDoWindows('consent', 'Controle de Conta de Usuário')]).app, 'consent');
  assert.equal(acharDialogo('windows', [janelaDoWindows('smartscreen', '')]).app, 'smartscreen');
  assert.equal(acharDialogo('windows', [janelaDoWindows('electron', 'A JavaScript error occurred in the main process', '#32770')]).app, 'electron');
  assert.equal(acharDialogo('windows', [janelaDoWindows('opera', 'Salvar como', '#32770')]), null);
});

test('a linha do diálogo tem o título e o app, e diz quando não há título', () => {
  assert.equal(linhaDoDialogo({ titulo: 'Permitir', app: 'SecurityAgent' }), 'DIÁLOGO: Permitir SecurityAgent');
  assert.equal(linhaDoDialogo({ titulo: '', app: 'Electron' }), 'DIÁLOGO: (sem título) Electron');
  assert.equal(new ErroDeDialogo({ titulo: 'X', app: 'Y' }).message, 'DIÁLOGO: X Y');
});

test('a listagem de janelas usa o osascript no Mac e o PowerShell no Windows, e entende o JSON', async () => {
  const chamadas = [];
  const maquinaDe = (nome, saida) => ({ nome, executar: async argv => { chamadas.push(argv); return { codigo: 0, saida, erro: '' }; } });
  assert.deepEqual(await listarJanelas(maquinaDe('mac', '[{"app":"Dock","titulo":"","camada":20,"largura":10,"altura":10,"pid":1}]')), [{ app: 'Dock', titulo: '', camada: 20, largura: 10, altura: 10, pid: 1 }]);
  assert.deepEqual(await listarJanelas(maquinaDe('windows', '[]')), []);
  assert.deepEqual(chamadas.map(argv => argv[0]), ['osascript', 'powershell']);
  assert.ok(chamadas[1].includes('-EncodedCommand'));
  await assert.rejects(listarJanelas({ nome: 'mac', executar: async () => ({ codigo: 1, saida: '', erro: 'sem sessão gráfica' }) }), /sem sessão gráfica/);
});

test('o vigia guarda o diálogo na primeira conferência que o vê', async () => {
  let rodadas = 0;
  const maquina = { nome: 'mac', executar: async () => ({ codigo: 0, saida: JSON.stringify(++rodadas < 3 ? [] : [janelaDoMac({ app: 'SecurityAgent', titulo: 'Acesso ao chaveiro' })]), erro: '' }) };
  const vigia = criarVigia({ maquina, intervalo: 1 });
  vigia.iniciar();
  await esperar(100);
  assert.deepEqual(vigia.dialogo(), { titulo: 'Acesso ao chaveiro', app: 'SecurityAgent' });
  assert.equal(rodadas, 3);
});

test('o vigia avisa uma vez só quando não consegue listar as janelas', async () => {
  const avisos = [];
  const maquina = { nome: 'mac', executar: async () => ({ codigo: 1, saida: '', erro: 'sem sessão gráfica' }) };
  const vigia = criarVigia({ maquina, intervalo: 1, aoFalhar: erro => avisos.push(erro.message) });
  vigia.iniciar();
  await esperar(60);
  vigia.parar();
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /sem sessão gráfica/);
  assert.equal(vigia.dialogo(), null);
});

function lotePresoNoItem({ janelaAparece }) {
  const roteiro = corpoComRoteiro([['Item que espera o clique', 'node --test app/test/prende.test.js']]);
  const { gh } = criarGhFalso([prAberta(21, 'd', '')]);
  const maquina = criarMaquinaFalsa({ commitDe: () => sha('d'), roteiroDe: () => roteiro });
  const base = maquina.executar;
  const estado = { itemComecou: false, cancelado: false, comCancelamento: [] };
  const janelas = () => (estado.itemComecou && janelaAparece ? [janelaDoMac({ app: 'UserNotificationCenter', titulo: 'Permitir conexões de entrada' })] : []);
  const itemPreso = opcoes => new Promise(resolve => {
    const tempo = setTimeout(() => resolve({ codigo: 1, saida: '', erro: 'tempo esgotado' }), 4000);
    if (opcoes.cancelar) opcoes.cancelar.then(() => { clearTimeout(tempo); estado.cancelado = true; resolve({ codigo: 125, saida: '', erro: '' }); });
  });
  maquina.executar = (argv, opcoes = {}) => {
    estado.comCancelamento.push({ argv, cancelar: Boolean(opcoes.cancelar) });
    if (argv[0] === 'osascript') return Promise.resolve({ codigo: 0, saida: JSON.stringify(janelas()), erro: '' });
    if (argv[1] !== '--test') return base(argv, opcoes);
    estado.itemComecou = true;
    return itemPreso(opcoes);
  };
  const registros = [];
  const rodarLocal = async (comando, args) => { registros.push({ comando, args }); return { codigo: 0, saida: '', erro: '' }; };
  const dependencias = { gh, maquina, rodarLocal, reservas: pastaTemporaria(), agora: () => new Date('2026-11-30T12:00:00Z'), saida: () => null };
  return { dependencias: { ...dependencias, vigia: criarVigia({ maquina, intervalo: 20 }) }, maquina, registros, estado };
}

const opcoes = { plataforma: 'mac', so: [], publicar: true, semIphone: true, refazer: false };

test('o lote para na hora com a linha DIÁLOGO quando uma janela do sistema aparece, sem esperar o tempo do item e sem publicar', async () => {
  const { dependencias, maquina, registros, estado } = lotePresoNoItem({ janelaAparece: true });
  const inicio = Date.now();
  await assert.rejects(executarOLote(opcoes, dependencias), erro => erro instanceof ErroDeDialogo && erro.message === 'DIÁLOGO: Permitir conexões de entrada UserNotificationCenter');
  assert.ok(Date.now() - inicio < 3000, `demorou ${Date.now() - inicio} ms`);
  assert.equal(estado.cancelado, true);
  assert.deepEqual(registros, []);
  assert.deepEqual(maquina.travas, { travou: 1, destravou: 1 });
  const remocoes = estado.comCancelamento.filter(chamada => chamada.argv[2] && chamada.argv[2].includes('rmSync'));
  assert.ok(remocoes.length > 0);
  assert.deepEqual(remocoes.at(-1), { argv: remocoes.at(-1).argv, cancelar: false });
});

test('sem janela de diálogo o lote espera o item como antes', async () => {
  const { dependencias, maquina, estado } = lotePresoNoItem({ janelaAparece: false });
  const preso = maquina.executar;
  maquina.executar = (argv, opcoes) => (argv[1] === '--test' ? Promise.resolve({ codigo: 0, saida: 'ok', erro: '' }) : preso(argv, opcoes));
  const { linhas } = await executarOLote(opcoes, dependencias);
  assert.equal(linhas.length, 1);
  assert.equal(estado.cancelado, false);
});

test('o relato do diálogo vai para a nota da rodada', () => {
  const reservas = pastaTemporaria();
  const arquivo = gravarRelatoDoDialogo(new ErroDeDialogo({ titulo: 'Permitir', app: 'SecurityAgent' }), { reservas, agora: () => new Date('2026-11-30T12:00:00Z'), maquina: { nome: 'mac' } });
  assert.match(fs.readFileSync(arquivo, 'utf8'), /^DIÁLOGO: Permitir SecurityAgent$/m);
  assert.equal(path.basename(arquivo), 'nota.md');
});

test('no Mac o lote tira a quarentena do Electron da cópia temporária depois de instalar; no Windows não', async () => {
  const quarentenas = async nome => {
    const { dependencias, maquina } = lotePresoNoItem({ janelaAparece: false });
    maquina.nome = nome;
    const preso = maquina.executar;
    maquina.executar = (argv, opcoes) => (argv[1] === '--test' ? Promise.resolve({ codigo: 0, saida: 'ok', erro: '' }) : preso(argv, opcoes));
    await executarOLote(opcoes, { ...dependencias, vigia: undefined });
    return maquina.chamadas.filter(chamada => chamada.argv[0] === 'xattr').map(chamada => chamada.argv.slice(1));
  };
  assert.deepEqual(await quarentenas('mac'), [['-dr', 'com.apple.quarantine', '/tmp/nova-lote/main/app/node_modules/electron']]);
  assert.deepEqual(await quarentenas('windows'), []);
});
