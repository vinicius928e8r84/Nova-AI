'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { itemDaTela, itensDoApp } = require('../roteiro-comum');
const { lerRoteiro } = require('../roteiro-da-pr');
const { corpoComRoteiro } = require('./auxiliar');

const abertura = entradas => ({ resultado: { text: `${entradas.join('\n')}\n12:00:00` } });
const MAIN = abertura(['NOVA', 'ASSISTENTE DE IA', 'GRAVAÇÃO DE TELA', 'CAM LIVE']);
const HEAD_SEM_ASSISTENTE = abertura(['NOVA', 'GRAVAÇÃO DE TELA', 'CAM LIVE']);

test('lerRoteiro: a linha "Menu sem" lista as entradas que a PR tira do menu, separadas por ponto e vírgula', () => {
  const corpo = corpoComRoteiro([['Um', 'node --version']]).replace('Plataformas: mac', 'Plataformas: mac\nMenu sem: ASSISTENTE DE IA; CAM LIVE');
  assert.deepEqual(lerRoteiro(corpo).menuSem, ['ASSISTENTE DE IA', 'CAM LIVE']);
  assert.deepEqual(lerRoteiro(corpoComRoteiro([['Um', 'node --version']])).menuSem, []);
});

test('itemDaTela: sem declaração, menu diferente da main falha', () => {
  const item = itemDaTela(MAIN, HEAD_SEM_ASSISTENTE);
  assert.equal(item.estado, 'falhou');
  assert.equal(item.detalhe, 'menu da main: 4 entradas; do head: 3');
});

test('itemDaTela: a entrada declarada que sai do head passa e aparece no detalhe', () => {
  const item = itemDaTela(MAIN, HEAD_SEM_ASSISTENTE, ['ASSISTENTE DE IA']);
  assert.equal(item.estado, 'passou');
  assert.equal(item.detalhe, '3 entradas de menu iguais; a PR tira de propósito: ASSISTENTE DE IA');
});

test('itemDaTela: a declaração só vale se a entrada está na main e some do head', () => {
  assert.equal(itemDaTela(MAIN, MAIN, ['ASSISTENTE DE IA']).estado, 'falhou');
  assert.equal(itemDaTela(HEAD_SEM_ASSISTENTE, HEAD_SEM_ASSISTENTE, ['ASSISTENTE DE IA']).estado, 'falhou');
});

test('itemDaTela: outra entrada que some além da declarada continua falhando', () => {
  const headSemCamLive = abertura(['NOVA', 'GRAVAÇÃO DE TELA']);
  assert.equal(itemDaTela(MAIN, headSemCamLive, ['ASSISTENTE DE IA']).estado, 'falhou');
});

test('itemDaTela: menu igual passa sem declaração', () => {
  assert.equal(itemDaTela(MAIN, MAIN).estado, 'passou');
});

const SEM = ['ASSISTENTE DE IA', 'GRAVAÇÃO DE TELA', 'CAM LIVE'];
const COM = ['Encenario', '1.1.15', 'Ajustes', '→', '→'];
const HEAD_COM_ENTRADAS_NOVAS = abertura(['NOVA', ...COM]);

test('lerRoteiro: a linha "Menu com" lista as entradas que a PR põe no menu, inclusive repetidas, separadas por ponto e vírgula', () => {
  const corpo = corpoComRoteiro([['Um', 'node --version']]).replace('Plataformas: mac', 'Plataformas: mac\nMenu com: Encenario; →; →');
  assert.deepEqual(lerRoteiro(corpo).menuCom, ['Encenario', '→', '→']);
  assert.deepEqual(lerRoteiro(corpoComRoteiro([['Um', 'node --version']])).menuCom, []);
});

test('itemDaTela: as entradas declaradas que saem e as que entram, e só elas, passam e aparecem no detalhe', () => {
  const certo = itemDaTela(abertura(['NOVA', ...SEM]), HEAD_COM_ENTRADAS_NOVAS, SEM, COM);
  assert.equal(certo.estado, 'passou');
  assert.equal(certo.detalhe, '6 entradas de menu iguais; a PR tira de propósito: ASSISTENTE DE IA, GRAVAÇÃO DE TELA, CAM LIVE; a PR põe de propósito 5 entradas');
});

test('itemDaTela: entrada nova não declarada falha, e declarada que não apareceu ou a mais também', () => {
  const main = abertura(['NOVA', ...SEM]);
  assert.equal(itemDaTela(main, HEAD_COM_ENTRADAS_NOVAS, SEM).estado, 'falhou');
  assert.equal(itemDaTela(main, HEAD_COM_ENTRADAS_NOVAS, SEM, COM.slice(0, 4)).estado, 'falhou');
  assert.equal(itemDaTela(main, HEAD_COM_ENTRADAS_NOVAS, SEM, [...COM, 'Extra']).estado, 'falhou');
});

test('itemDaTela: a entrada declarada como nova não pode já estar no menu da main', () => {
  assert.equal(itemDaTela(MAIN, MAIN, [], ['CAM LIVE']).estado, 'falhou');
});

test('itensDoApp: o "Menu com" do roteiro chega ao item da tela, e sem ele o mesmo head falha', () => {
  const aberta = abertura => ({ codigo: 0, resultado: { rootChildren: 1, api: 'object', text: abertura.resultado.text } });
  const head = aberta(abertura(['NOVA', 'ASSISTENTE DE IA', 'GRAVAÇÃO DE TELA', 'CAM LIVE', 'Painel']));
  assert.equal(itensDoApp(aberta(MAIN), head, { menuSem: [], menuCom: ['Painel'] })[1].estado, 'passou');
  assert.equal(itensDoApp(aberta(MAIN), head, { menuSem: [] })[1].estado, 'falhou');
});

const TEXTO_DA_MAIN = 'NOVA\nFAZENDA DE NAVEGADORES\nCONTROLE DO CELULAR\nPONTE DE CÂMERA MÓVEL\nENVIO COM IA\nCAM LIVE\n09:15:41\nSTATUS DO SISTEMA\nONLINE';
const TEXTO_DO_HEAD_DA_559 = 'Encenario\n1.1.15\nAjustes\n\n01 · VÍDEO POR IA\n\nCriar\nvídeo\n\nCriar vídeo com IA\nO roteiro vira vídeo narrado, pronto para publicar.\nCriador de IA · Foto → Vídeo · Recortador Seguro · Mesclador de Vídeos\n→\nEncenario Studio\nGerador de vídeo por IA numa janela própria.\nJanela do gerador (Núcleo Pro)\n→\n\n02 · CÂMERA DO IPHONE\n\nCâmera\ndo iPhone\n\nCâmera Falsa\nUm vídeo ou foto entra no lugar da câmera.\nEnviar vídeo · Controles ao vivo · Webcam do PC · Leitura por QR no celular\n→\nPonte de Câmera ao Vivo\nA c';

test('o roteiro 559 declara o menu do painel novo: a main abre com 6 entradas, o head com 23, e o item da tela passa', () => {
  const roteiro = lerRoteiro(fs.readFileSync(path.join(__dirname, '..', 'roteiros', '559.md'), 'utf8'));
  const main = { resultado: { text: TEXTO_DA_MAIN } };
  const head = { resultado: { text: TEXTO_DO_HEAD_DA_559 } };
  const item = itemDaTela(main, head, roteiro.menuSem, roteiro.menuCom);
  assert.equal(item.estado, 'passou');
  assert.equal(item.detalhe.startsWith('23 entradas de menu iguais'), true);
  assert.equal(itemDaTela(main, head).estado, 'falhou');
});
