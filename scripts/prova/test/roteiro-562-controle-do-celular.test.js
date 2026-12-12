'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TAMANHOS, PLATAFORMAS, ABAS, ABAS_QUE_RESPONDEM, naoClicar, problemasDaComparacao, problemasDoAparelho, resumoDaComparacao } = require('../roteiros/562/conferir');

const controle = (chave, extra = {}) => ({ chave, ligado: true, clicavel: true, ...extra });
const CONTROLES_DE_HOJE = [controle('VOLTAR'), controle('REPARAR ADB'), controle('CONECTAR'), controle('CAMPO EX.: 192.0.2.15')];
const CONTROLES_NOVOS = [controle('← PAINEL'), controle('REPARAR ADB'), controle('CONECTAR'), controle('CAMPO EX.: 192.0.2.15')];

function lado({ novo }) {
  const controles = novo ? CONTROLES_NOVOS : CONTROLES_DE_HOJE;
  const abas = Object.fromEntries(ABAS.map((aba) => [aba, { achou: true, controles: controles.map((item) => ({ ...item })) }]));
  const respostas = Object.fromEntries(PLATAFORMAS.flatMap((plataforma) => ABAS_QUE_RESPONDEM.map((aba) => [`${plataforma} · ${aba}`, [
    { nome: 'REPARAR ADB', mudou: false, canais: ['physical-mobile:restart-adb', 'get-realtime-system-metrics'] },
    { nome: 'CONECTAR', mudou: true, canais: [] },
  ]])));
  return {
    tamanhos: TAMANHOS.map((tamanho, indice) => ({
      ...tamanho,
      abriu: true,
      estilo: novo ? { fundo: 'rgb(11, 11, 13)', cor: '#8ea2ff' } : { fundo: 'rgba(6, 12, 19, 0.99)', cor: '' },
      plataformas: Object.fromEntries(PLATAFORMAS.map((plataforma) => [plataforma, structuredClone(abas)])),
      respostas: indice === 0 ? structuredClone(respostas) : {},
      voltaPeloBotao: novo ? { Voltar: false, '← Painel': true } : { Voltar: true, '← Painel': false },
      voltaPeloEsc: novo,
    })),
  };
}

test('a main de hoje e a tela nova com os mesmos controles e respostas passam, e o Voltar que virou ← Painel conta como o mesmo botão', () => {
  assert.deepEqual(problemasDaComparacao(lado({ novo: false }), lado({ novo: true })), []);
  assert.deepEqual(resumoDaComparacao(lado({ novo: false }), lado({ novo: true })), [
    '1280×800: 48 controles vistos em 12 abas; 20 botões que respondiam antes conferidos; ← Painel volta; Esc volta',
    '1920×1080: 48 controles vistos em 12 abas; os cliques ficam no primeiro tamanho; ← Painel volta; Esc volta',
  ]);
});

const DESVIOS = {
  'um campo que sumiu': [(depois) => { depois.tamanhos[0].plataformas.iPhone.Dispositivos.controles.pop(); }, '1280×800 iPhone · Dispositivos: falta "CAMPO EX.: 192.0.2.15" (antes 1, depois 0)'],
  'um botão coberto por outro': [(depois) => { depois.tamanhos[1].plataformas.Android.Navegador.controles[2].clicavel = false; }, '1920×1080 Android · Navegador: "CONECTAR" estava ligado e à mão antes e agora está coberto'],
  'um botão desligado': [(depois) => { depois.tamanhos[0].plataformas.iPhone.Controles.controles[1].ligado = false; }, '1280×800 iPhone · Controles: "REPARAR ADB" estava ligado e à mão antes e agora está desligado'],
  'uma aba que não aparece': [(depois) => { depois.tamanhos[0].plataformas.Android['Identidade simulada'].achou = false; }, '1280×800 Android · Identidade simulada: a aba não foi achada'],
  'um botão que não chama mais o canal': [(depois) => { depois.tamanhos[0].respostas['iPhone · Aplicativos'][0].canais = []; }, 'iPhone · Aplicativos: antes "REPARAR ADB → physical-mobile:restart-adb" e depois não'],
  'um botão que não muda mais a tela': [(depois) => { depois.tamanhos[0].respostas['Android · Controles'][1].mudou = false; }, 'Android · Controles: antes "CONECTAR → muda a tela" e depois não'],
  'o ← Painel que não volta': [(depois) => { depois.tamanhos[0].voltaPeloBotao['← Painel'] = false; }, '1280×800: "← Painel" não voltou ao painel'],
  'o Esc que não volta': [(depois) => { depois.tamanhos[1].voltaPeloEsc = false; }, '1920×1080: Esc não voltou ao painel'],
  'a moldura fora do palco anil': [(depois) => { depois.tamanhos[0].estilo.cor = '#ff6a3d'; }, '1280×800: a moldura não está no palco anil'],
  'a moldura sem o fundo do Encenario': [(depois) => { depois.tamanhos[0].estilo.fundo = 'rgba(0, 0, 0, 0)'; }, '1280×800: o fundo da moldura é rgba(0, 0, 0, 0), não rgb(11, 11, 13)'],
  'o botão do painel que não abre': [(depois) => { depois.tamanhos[1].abriu = false; }, '1920×1080: o botão do painel não abriu o Controle do Celular'],
};

for (const [caso, [estragar, esperado]] of Object.entries(DESVIOS)) {
  test(`a conferência reprova ${caso}`, () => {
    const depois = lado({ novo: true });
    estragar(depois);
    const problemas = problemasDaComparacao(lado({ novo: false }), depois);
    assert.equal(problemas.length, 1, problemas.join('\n'));
    assert.ok(problemas[0].startsWith(esperado), problemas[0]);
  });
}

test('a main em que o Voltar não fecha não serve de prova', () => {
  const antes = lado({ novo: false });
  antes.tamanhos[0].voltaPeloBotao.Voltar = false;
  assert.deepEqual(problemasDaComparacao(antes, lado({ novo: true })), ['1280×800: na main o Voltar não fechou, a prova não serve']);
});

test('o roteiro não clica nas abas, no Voltar, no ← Painel nem nos ícones da janela, e clica no resto', () => {
  for (const chave of ['VOLTAR', '← PAINEL', 'DISPOSITIVOS (2)', 'SEQUESTRO DE CÂMERA', 'ÍCONE lucide lucide-x', 'ÍCONE lucide lucide-minimize2 lucide-minimize-2', 'ÍCONE lucide lucide-maximize2 lucide-maximize-2']) {
    assert.ok(naoClicar(chave), chave);
  }
  for (const chave of ['REPARAR ADB', 'CONECTAR', 'ÍCONE lucide lucide-refresh-cw', 'ABRIR CONTROLE']) assert.ok(!naoClicar(chave), chave);
});

function comOIphone({ novo }) {
  const controles = (novo ? CONTROLES_NOVOS : CONTROLES_DE_HOJE).concat(controle('ABRIR CONTROLE'));
  return {
    aparelhos: [{ id: 'ios-00008000', ios: true }],
    abriu: true,
    abrirControle: true,
    cartaoDoIphone: ['ABRIR CONTROLE'],
    abas: Object.fromEntries(ABAS_QUE_RESPONDEM.map((aba) => [aba, { achou: true, controles: controles.map((item) => ({ ...item })) }])),
  };
}

test('com o iPhone conectado, as mesmas abas e o Abrir controle no cartão passam', () => {
  assert.deepEqual(problemasDoAparelho(comOIphone({ novo: false }), comOIphone({ novo: true })), []);
});

const DESVIOS_COM_O_IPHONE = {
  'sem iPhone conectado': [(depois) => { depois.aparelhos = [{ id: 'emulator-5554', ios: false }]; }, 'nenhum iPhone conectado: a prova com o aparelho não serve'],
  'o cartão que mostra Conectar no lugar de Abrir controle': [(depois) => { depois.abrirControle = false; depois.cartaoDoIphone = ['CONECTAR']; }, 'com o iPhone: o cartão não mostra "Abrir controle" (mostrou "CONECTAR")'],
  'a aba Dispositivos sem o cartão do iPhone': [(depois) => { depois.abrirControle = false; depois.cartaoDoIphone = []; }, 'com o iPhone: o cartão não mostra "Abrir controle" (mostrou nenhum cartão do iPhone na aba Dispositivos)'],
  'um botão que sumiu da Identidade simulada': [(depois) => { depois.abas['Identidade simulada'].controles.splice(1, 1); }, 'com o iPhone · Identidade simulada: falta "REPARAR ADB" (antes 1, depois 0)'],
  'a aba Navegador que não aparece': [(depois) => { depois.abas.Navegador.achou = false; }, 'com o iPhone · Navegador: a aba não foi achada'],
};

for (const [caso, [estragar, esperado]] of Object.entries(DESVIOS_COM_O_IPHONE)) {
  test(`a conferência com o aparelho reprova ${caso}`, () => {
    const depois = comOIphone({ novo: true });
    estragar(depois);
    assert.deepEqual(problemasDoAparelho(comOIphone({ novo: false }), depois), [esperado]);
  });
}

test('a Sequestro de câmera fica fora da prova com o aparelho', () => {
  assert.ok(!ABAS_QUE_RESPONDEM.includes('Sequestro de Câmera'));
});
