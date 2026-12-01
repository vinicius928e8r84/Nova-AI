'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { acharPendentes } = require('../pendentes');
const { MARCA_DO_LOTE } = require('../nota-da-prova');
const { lerRoteiro, plataformasJaProvadas, separarPalavras } = require('../roteiro-da-pr');
const { corpoComProva, corpoComRoteiro, corpoSemRoteiro, criarGhFalso, prAberta, sha } = require('./auxiliar');

test('lerRoteiro: lê plataformas e itens da seção, e recusa programa fora da lista', () => {
  const corpo = corpoComRoteiro([['Câmera abre', 'node --test app/test/a.test.js --nome "dois nomes"'], ['Baixa', 'curl http://exemplo.invalido']], 'mac, windows');
  const roteiro = lerRoteiro(corpo);
  assert.deepEqual(roteiro.plataformas, ['mac', 'windows']);
  assert.deepEqual(roteiro.itens[0], { nome: 'Câmera abre', soMac: false, argv: ['node', '--test', 'app/test/a.test.js', '--nome', 'dois nomes'], recusa: null });
  assert.match(roteiro.itens[1].recusa, /"curl" não está entre/);
});

test('lerRoteiro: [só Mac] no começo do nome marca o item, sai do nome e tira o roteiro do só Windows', () => {
  const corpo = corpoComRoteiro([['[só Mac] EXIF do 8 Plus', 'node --version'], ['[SO MAC] Outro', 'node --version'], ['Genérico', 'node --version']], 'windows');
  const roteiro = lerRoteiro(corpo);
  assert.deepEqual(roteiro.itens.map(item => [item.nome, item.soMac]), [['EXIF do 8 Plus', true], ['Outro', true], ['Genérico', false]]);
  assert.equal(roteiro.soWindows, false);
});

test('lerRoteiro: sem a seção devolve null, e sem a linha Plataformas o padrão é só o mac', () => {
  assert.equal(lerRoteiro(corpoSemRoteiro), null);
  const semLinha = `${corpoSemRoteiro}\n## Roteiro de prova\n\n- Um: \`node --version\`\n`;
  assert.deepEqual(lerRoteiro(semLinha).plataformas, ['mac']);
});

test('lerRoteiro: só Windows vale quando a linha Plataformas é única e só diz windows', () => {
  const lido = plataformas => lerRoteiro(corpoComRoteiro([['Um', 'node --version']], plataformas));
  assert.equal(lido('windows').soWindows, true);
  assert.equal(lido('Windows, windows').soWindows, true);
  for (const outra of ['mac', 'mac, windows', 'windows, mac', 'windows linux', 'windows pc', 'linux', '']) assert.equal(lido(outra).soWindows, false, outra);
  assert.equal(lerRoteiro(`${corpoSemRoteiro}
## Roteiro de prova

- Um: \`node --version\`
`).soWindows, false);
  const duas = `${corpoSemRoteiro}
## Roteiro de prova

Plataformas: windows
Plataformas: mac

- Um: \`node --version\`
`;
  assert.equal(lerRoteiro(duas).soWindows, false);
  const comentada = `${corpoSemRoteiro}
## Roteiro de prova

<!-- Plataformas: windows -->

- Um: \`node --version\`
`;
  assert.equal(lerRoteiro(comentada).soWindows, false);
});

test('lerRoteiro: comando dentro de bloco de código ou de comentário não conta', () => {
  const corpo = `${corpoSemRoteiro}\n## Roteiro de prova\n\n\`\`\`\n- Escondido: \`node --version\`\n\`\`\`\n<!-- - Comentado: \`node --version\` -->\n`;
  assert.deepEqual(lerRoteiro(corpo).itens, []);
});

test('separarPalavras respeita aspas simples e duplas', () => {
  assert.deepEqual(separarPalavras(`node -e "a b" 'c d' e`), ['node', '-e', 'a b', 'c d', 'e']);
});

test('plataformasJaProvadas só vale para o head da seção', () => {
  const corpo = `${corpoSemRoteiro}\n## Prova real\n\nBLOQUEADA-iPhone\nHead: ${sha('b')}\n\nPlataforma mac: PASSOU\nPlataforma windows: NÃO RODOU\n`;
  assert.deepEqual(plataformasJaProvadas(corpo, sha('b')), { mac: 'PASSOU', windows: 'NÃO RODOU' });
  assert.deepEqual(plataformasJaProvadas(corpo, sha('c')), {});
});

test('acharPendentes: só as abertas, fora de rascunho, para a main, cujo head não tem prova válida', async () => {
  const prs = [
    prAberta(1, 'a', corpoComProva(sha('a'))),
    prAberta(2, 'b', corpoComProva(sha('0'))),
    prAberta(3, 'c', corpoSemRoteiro, { isDraft: true }),
    prAberta(4, 'd', corpoSemRoteiro, { baseRefName: 'outra' }),
    prAberta(5, 'e', corpoSemRoteiro, { isCrossRepository: true }),
  ];
  const { gh } = criarGhFalso(prs, { 2: ['iphone/camera/Tweak.x'] });
  const { pendentes, comProva } = await acharPendentes(gh);
  assert.deepEqual(comProva, [1]);
  assert.deepEqual(pendentes.map(pr => [pr.numero, pr.deConfianca]), [[2, true], [5, false]]);
  assert.deepEqual(pendentes[0].arquivos, ['iphone/camera/Tweak.x']);
});

test('acharPendentes: a prova parcial (BLOQUEADA) não conta como prova válida, e --pr filtra', async () => {
  const parcial = `${corpoSemRoteiro}\n## Prova real\n\nBLOQUEADA-iPhone\nHead: ${sha('b')}\n\nPlataforma mac: PASSOU\n`;
  const { gh } = criarGhFalso([prAberta(2, 'b', parcial), prAberta(3, 'c', corpoSemRoteiro)]);
  assert.deepEqual((await acharPendentes(gh)).pendentes.map(pr => pr.numero), [2, 3]);
  const soUma = await acharPendentes(gh, { so: [3] });
  assert.deepEqual(soUma.pendentes.map(pr => pr.numero), [3]);
  assert.deepEqual((await acharPendentes(gh)).pendentes[0].anteriores, { mac: 'PASSOU' });
});

const corpoComProvaDoLote = head => corpoComProva(head).replace('PROVADO 100% REAL', `PROVADO 100% REAL\n${MARCA_DO_LOTE}, plataforma mac, rodada de 20261130.`);

test('acharPendentes com --refazer: a PR pedida em --pr entra mesmo com prova válida escrita à mão', async () => {
  const { gh } = criarGhFalso([prAberta(1, 'a', corpoComProva(sha('a'))), prAberta(2, 'b', corpoComProva(sha('b')))]);
  const refeita = await acharPendentes(gh, { so: [1], refazer: true });
  assert.deepEqual(refeita.pendentes.map(pr => pr.numero), [1]);
  assert.deepEqual(refeita.comProva, []);
  const semRefazer = await acharPendentes(gh, { so: [1] });
  assert.deepEqual(semRefazer.pendentes, []);
});

test('acharPendentes com --refazer: prova que não veio do lote não vale, a do lote só entra quando a PR é pedida', async () => {
  const { gh } = criarGhFalso([prAberta(1, 'a', corpoComProva(sha('a'))), prAberta(2, 'b', corpoComProvaDoLote(sha('b'))), prAberta(3, 'c', corpoComProvaDoLote(sha('c')))]);
  const todas = await acharPendentes(gh, { refazer: true });
  assert.deepEqual(todas.pendentes.map(pr => pr.numero), [1]);
  assert.deepEqual(todas.comProva, [2, 3]);
  const pedida = await acharPendentes(gh, { so: [3], refazer: true });
  assert.deepEqual(pedida.pendentes.map(pr => pr.numero), [3]);
  assert.deepEqual((await acharPendentes(gh)).comProva, [1, 2, 3]);
});
