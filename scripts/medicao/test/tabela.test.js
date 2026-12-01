'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resumirRodadas } = require('../estatistica');
const { relatorio, tabelaDasEtapas } = require('../tabela');

const rodada = (janela, interface_) => ({
  instantes: { main_comecou: 100, janela_criada: janela, interface_utilizavel: interface_ },
  arquivos: { 'electron/services/pesado.js': { inicio: 50, inclusivo: 300, proprio: 40 } },
  pacotes: { playwright: { proprio: 120, modulos: 6 } },
});

test('a tabela das etapas mostra mediana, faixa e o passo desde a etapa anterior', () => {
  const resumo = resumirRodadas([rodada(1000, 5000), rodada(1400, 6000), rodada(1200, 7000)]);
  const linhas = tabelaDasEtapas(resumo.etapas).split('\n');
  assert.ok(linhas.includes('| Início do processo até o main.js começar | 100 | 100–100 | — |'));
  assert.ok(linhas.includes('| Janela criada | 1200 | 1000–1400 | 1100 |'));
  assert.ok(linhas.includes('| Interface utilizável | 6000 | 5000–7000 | 4800 |'));
  assert.ok(linhas.includes('| Primeira pintura | — | — | — |'));
});

test('o relatório traz o título, a descrição, os arquivos e os pacotes mais pesados', () => {
  const resumo = resumirRodadas([rodada(1000, 5000)]);
  const texto = relatorio({ titulo: 'Abertura do Nova: teste', descricao: 'descrição da medição', resumo });
  assert.match(texto, /^### Abertura do Nova: teste\n\ndescrição da medição\n/);
  assert.match(texto, /\| `electron\/services\/pesado.js` \| 300 \| 40 \| 50 \|/);
  assert.match(texto, /\| `playwright` \| 120 \| 6 \|/);
});
