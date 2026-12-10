'use strict';

const test = require('node:test');
const assert = require('node:assert');
const ANTES = require('../roteiros/560/antes.json');
const { problemasDoDiario, resumoDoDiario } = require('../roteiros/560/conferir');

const aba = (nome) => ({
  aba: nome,
  clicou: true,
  abaMarcada: `${nome}\n→`,
  controles: ANTES[nome].controles.map((controle) => ({ ...controle, visivel: true, coberto: '' })),
  respostas: ANTES[nome].respondem.map((nomeDoBotao) => ({ nome: nomeDoBotao, respondeu: true })),
  guardados: [{ campo: 'texto', guardou: true }],
});
const mais = () => ({ existe: true, fechadoNoInicio: true, abriuNumClique: true, fechou: true, guardou: true });
const tamanho = (largura, altura) => ({
  largura,
  altura,
  janela: [largura, altura],
  aberta: { aberta: true, painel: true, cheia: true, fundo: 'rgb(11, 11, 13)', cor: '#ff6a3d' },
  abas: Object.keys(ANTES).map(aba),
  ajusteFino: mais(),
  chaveKling: mais(),
  exportados: { visivel: true, dados: [['ARQUIVOS EXPORTADOS', '0'], ['CLIPES YT CRIADOS', '0'], ['FAIXAS DE ÁUDIO MIXADAS', '0']], noTopoDaTela: 0 },
  volta: { pelaPilula: true, depoisDaPilula: { aberta: false, painel: true }, depoisDoEsc: { aberta: false, painel: true } },
});

function diario(mudar = () => {}) {
  const lido = { lado: 'head', tamanhos: [tamanho(1920, 1080), tamanho(1280, 800)] };
  mudar(lido);
  return lido;
}

test('a tela certa passa nos dois tamanhos e o resumo diz cada aba', () => {
  assert.deepStrictEqual(problemasDoDiario(diario()), []);
  const resumo = resumoDoDiario(diario());
  assert.match(resumo[0], /^1920×1080: tela cheia na brasa; Criador de IA \(16 controles, 7 responderam ao clique\); Foto ➔ Vídeo/);
  assert.match(resumo[1], /^1280×800: .*"← Painel" e Esc voltam ao painel$/);
});

const pequena = (lido) => lido.tamanhos[1];
const CASOS = {
  'a rodada que faltou': [(lido) => { lido.tamanhos.pop(); }, 'não houve rodada em 1280x800'],
  'a tela que não abriu': [(lido) => { pequena(lido).aberta = { aberta: false, painel: true }; }, '1280×800: o Criar vídeo com IA não abriu'],
  'a tela que não é cheia': [(lido) => { pequena(lido).aberta.cheia = false; }, '1280×800: a tela não ocupa a janela inteira'],
  'a folha que não carregou': [(lido) => { pequena(lido).aberta.fundo = 'rgb(8, 11, 18)'; }, '1280×800: o fundo é rgb(8, 11, 18), não o do encenario.css (rgb(11, 11, 13))'],
  'outra cor de palco': [(lido) => { pequena(lido).aberta.cor = '#3dd6ff'; }, '1280×800: a cor do palco é "#3dd6ff", não a brasa (#ff6a3d)'],
  'a aba que o roteiro pulou': [(lido) => { pequena(lido).abas.pop(); }, '1280×800: o roteiro não passou por Mesclador de Vídeos'],
  'a aba que não marcou': [(lido) => { pequena(lido).abas[1].abaMarcada = 'Criador de IA'; }, '1280×800: depois do clique a aba marcada é "Criador de IA"'],
  'o botão que sumiu': [(lido) => { pequena(lido).abas[2].controles.pop(); }, '1280×800: sumiu ou mudou de estado o botão Baixar e Criar Clipes (desligado)'],
  'o controle novo': [(lido) => { pequena(lido).abas[3].controles.push({ nome: 'botão Novo', desligado: false, coberto: '' }); }, '1280×800: apareceu botão Novo, que não existia antes'],
  'os controles fora de ordem': [(lido) => { pequena(lido).abas[3].controles.reverse(); }, '1280×800: os controles mudaram de ordem'],
  'o controle coberto': [(lido) => { pequena(lido).abas[0].controles[2].coberto = 'label.rotulo'; }, '1280×800: o botão Shorts (9:16) está coberto por label.rotulo'],
  'o botão que não responde': [(lido) => { pequena(lido).abas[0].respostas[0].respondeu = false; }, `1280×800: o ${ANTES['Criador de IA'].respondem[0]} não respondeu ao clique`],
  'o campo que não guarda': [(lido) => { pequena(lido).abas[0].guardados[0].guardou = false; }, '1280×800: o campo texto não guardou o que foi escrito'],
  'o ajuste fino que não abre num clique': [(lido) => { pequena(lido).ajusteFino.abriuNumClique = false; }, '1280×800: o Ajuste fino da voz não abriu com um clique'],
  'a chave Kling que perde o valor': [(lido) => { pequena(lido).chaveKling.guardou = false; }, '1280×800: a chave Kling perdeu o valor ao fechar e abrir'],
  'a chave Kling que sumiu': [(lido) => { pequena(lido).chaveKling = { existe: false }; }, '1280×800: não achei a chave Kling'],
  'os contadores no topo': [(lido) => { pequena(lido).exportados.noTopoDaTela = 1; }, '1280×800: os contadores ainda estão no topo da tela'],
  'os contadores fora de Arquivos exportados': [(lido) => { pequena(lido).exportados.dados = []; }, '1280×800: os contadores em Arquivos exportados são []'],
  'a pílula que não volta': [(lido) => { pequena(lido).volta.depoisDaPilula.aberta = true; }, '1280×800: "← Painel" não voltou ao painel'],
  'o Esc que não volta': [(lido) => { pequena(lido).volta.depoisDoEsc = { aberta: true, painel: true }; }, '1280×800: Esc não voltou ao painel'],
  'o condutor que parou': [(lido) => { lido.falha = 'o Electron saiu com 1'; }, 'o condutor parou: o Electron saiu com 1'],
};

for (const [caso, [mudar, problema]] of Object.entries(CASOS)) {
  test(`reprova ${caso} e diz o motivo`, () => {
    assert.deepStrictEqual(problemasDoDiario(diario(mudar)), [problema]);
  });
}
