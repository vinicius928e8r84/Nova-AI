'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { TAMANHOS, ACOES, conferir } = require('../roteiros/561/conferir');

const aberto = (tamanho, mudanca = {}) => ({
  aberto: true,
  janela: { largura: tamanho.largura, altura: tamanho.altura },
  nucleo: ['Núcleo Pro ativo'],
  caixa: tamanho.caixa,
  botoes: ['← Painel', 'Minimizar', 'Maximizar', 'Fechar'],
  titulo: ['Encenario Studio'],
  gerador: { src: 'https://gemini.google.com', particao: 'persist:nova_global_brain' },
  corDoPalco: '#ff6a3d',
  bordaDoVisor: 'rgb(255, 106, 61)',
  ...mudanca,
});

const fechado = (tamanho) => ({ aberto: false, janela: { largura: tamanho.largura, altura: tamanho.altura }, nucleo: [] });

function passosDe(acao, tamanho) {
  if (acao.nome !== 'maximizar') return [{ passo: acao.passos[0], feito: acao.passos[0], estado: fechado(tamanho) }];
  const inteira = { x: 0, y: 0, largura: tamanho.largura, altura: tamanho.altura };
  return [
    { passo: 'Maximizar', feito: 'Maximizar', estado: aberto(tamanho, { caixa: inteira }) },
    { passo: 'Restaurar', feito: 'Restaurar', estado: aberto(tamanho) },
  ];
}

const medido = (tamanho) => ({
  largura: tamanho.largura,
  altura: tamanho.altura,
  painel: fechado(tamanho),
  abertura: { botao: 'NOVA STUDIO', estado: aberto(tamanho) },
  foto: `studio-aberto-${tamanho.largura}x${tamanho.altura}.png`,
  acoes: ACOES.map((acao) => ({ nome: acao.nome, abriu: true, passos: passosDe(acao, tamanho) })),
});

function diario(mudar = () => {}) {
  const lido = { plataforma: 'linux', eletron: '34.5.8', tamanhos: TAMANHOS.map(medido) };
  mudar(lido);
  return lido;
}

const pequeno = (lido) => lido.tamanhos[1];

test('o diário do Studio certo passa nos dois tamanhos', () => {
  assert.deepStrictEqual(conferir(diario()), []);
});

const CASOS = {
  'o tamanho que não abriu': [(lido) => { lido.tamanhos.pop(); }, '1280×800: o roteiro não abriu esse tamanho'],
  'a página que abriu em outro tamanho': [(lido) => { pequeno(lido).painel.janela = { largura: 1200, altura: 800 }; }, '1280×800: a página abriu em {"largura":1200,"altura":800}'],
  'o Studio aberto antes do clique': [(lido) => { pequeno(lido).painel.aberto = true; }, '1280×800: o Studio já estava aberto antes do clique'],
  'o botão do painel que sumiu': [(lido) => { pequeno(lido).abertura.botao = null; }, '1280×800: não achei no painel o botão Encenario Studio nem Nova Studio'],
  'o Studio que não abre': [(lido) => { pequeno(lido).abertura.estado = fechado(TAMANHOS[1]); }, '1280×800: o Studio não abriu pelo botão do painel'],
  'a janela no tamanho de antes': [(lido) => { pequeno(lido).abertura.estado.caixa = { x: 50, y: 50, largura: 1200, altura: 800 }; }, '1280×800: a janela ficou em {"x":50,"y":50,"largura":1200,"altura":800} e não em {"x":77,"y":40,"largura":1126,"altura":720}'],
  'o botão de antes que sumiu': [(lido) => { pequeno(lido).abertura.estado.botoes = ['← Painel', 'Fechar']; }, '1280×800: faltam os botões Minimizar, Maximizar'],
  'o Núcleo Pro ativo repetido': [(lido) => { pequeno(lido).abertura.estado.nucleo = ['Núcleo Pro ativo', 'Núcleo Pro Ativo']; }, '1280×800: "Núcleo Pro ativo" deveria aparecer uma vez só e apareceu ["Núcleo Pro ativo","Núcleo Pro Ativo"]'],
  'o título de outro nome': [(lido) => { pequeno(lido).abertura.estado.titulo = ['Nova Studio']; }, '1280×800: o título é ["Nova Studio"]'],
  'o gerador trocado': [(lido) => { pequeno(lido).abertura.estado.gerador = null; }, '1280×800: o gerador mudou: null'],
  'o palco de outra cor': [(lido) => { pequeno(lido).abertura.estado.corDoPalco = '#7aa2ff'; }, '1280×800: o palco não é o de vídeo (brasa): #7aa2ff, rgb(255, 106, 61)'],
  'a ação que não foi feita': [(lido) => { pequeno(lido).acoes.splice(1, 1); }, '1280×800: as ações feitas foram painel, minimizar, fechar, maximizar'],
  'o Studio que não abre de novo': [(lido) => { pequeno(lido).acoes[0].abriu = false; }, '1280×800 painel: o Studio não abriu de novo pelo painel'],
  'o botão de voltar que não achou': [(lido) => { pequeno(lido).acoes[0].passos[0].feito = null; }, '1280×800 painel: não achei ← Painel para clicar'],
  'o Esc que não volta ao painel': [(lido) => { pequeno(lido).acoes[1].passos[0].estado = aberto(TAMANHOS[1]); }, '1280×800 esc: depois de Esc o Studio ficou aberto'],
  'o Maximizar que não ocupa a janela': [(lido) => { pequeno(lido).acoes[4].passos[0].estado = aberto(TAMANHOS[1]); }, '1280×800 maximizar: depois de Maximizar a janela ficou em {"x":77,"y":40,"largura":1126,"altura":720} e não em {"x":0,"y":0,"largura":1280,"altura":800}'],
  'o Restaurar que fecha': [(lido) => { pequeno(lido).acoes[4].passos[1].estado = fechado(TAMANHOS[1]); }, '1280×800 maximizar: depois de Restaurar o Studio ficou fechado'],
  'o passo que faltou': [(lido) => { pequeno(lido).acoes[4].passos.pop(); }, '1280×800 maximizar: esperava 2 passos e vieram 1'],
};

for (const [caso, [mudar, problema]] of Object.entries(CASOS)) {
  test(`reprova ${caso} e diz o motivo`, () => {
    assert.deepStrictEqual(conferir(diario(mudar)), [problema]);
  });
}
