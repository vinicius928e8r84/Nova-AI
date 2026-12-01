'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const navegador = require('./browser-manager.palco');
const { listaEmOrdem } = require('./caminhos-do-palco');

const TEMPORARIA = 'C:\\Users\\usuario\\AppData\\Local\\Temp';
const APP_NO_WINDOWS = 'C:\\Nova\\app';
const comBarraInvertidaDupla = texto => JSON.stringify(texto).slice(1, -1);

test('browser-manager: diário com separador do Windows sai com a barra gravada', () => {
  const raiz = TEMPORARIA + '\\navegador-abc';
  const normalizar = navegador.normalizador([[APP_NO_WINDOWS, '<app>'], [raiz, '<raiz>']], '\\');
  const diario = normalizar([
    'Downloads em "' + raiz + '\\downloads"',
    { pasta: raiz + '\\userData\\browser-data', navegadores: APP_NO_WINDOWS + '\\browsers' },
    '{"arquivo":"' + comBarraInvertidaDupla(raiz + '\\downloads\\page-1.pdf') + '"}',
  ]);
  assert.deepStrictEqual(diario, [
    'Downloads em "<raiz>/downloads"',
    { pasta: '<raiz>/userData/browser-data', navegadores: '<app>/browsers' },
    '{"arquivo":"<raiz>/downloads/page-1.pdf"}',
  ]);
});

test('lista de arquivos com separador do Windows sai com a barra gravada', () => {
  const raiz = TEMPORARIA + '\\navegador-abc';
  const imagem = raiz + '\\documents\\Nova_Vault\\imagens\\foto.png';
  assert.strictEqual(navegador.relativoEmPosix(raiz, imagem, path.win32), 'documents/Nova_Vault/imagens/foto.png');
});

test('lista da pasta na ordem do NTFS sai na ordem gravada', () => {
  const ordemDoNtfs = ['exato.bin', 'final thumbnail.png', 'nota.final', 'Video.MP4'];
  const comoDirent = nome => ({ name: nome, isFile: () => true });
  const fsDoWindows = {
    existsSync: () => true,
    readdirSync: (_, opcoes) => (opcoes && opcoes.withFileTypes ? ordemDoNtfs.map(comoDirent) : ordemDoNtfs.slice()),
  };
  const fsDoPalco = listaEmOrdem(fsDoWindows);
  assert.deepStrictEqual(fsDoPalco.readdirSync('pasta'), ['Video.MP4', 'exato.bin', 'final thumbnail.png', 'nota.final']);
  assert.deepStrictEqual(fsDoPalco.readdirSync('pasta', { withFileTypes: true }).map(entrada => entrada.name), ['Video.MP4', 'exato.bin', 'final thumbnail.png', 'nota.final']);
  assert.strictEqual(fsDoPalco.existsSync, fsDoWindows.existsSync);
});
