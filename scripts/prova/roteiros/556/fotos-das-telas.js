'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { TAMANHOS, TELAS, NOME_ANTIGO } = require('./telas');

const NUMERO = 556;
const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const TEMPO_DO_ELETRON_EM_MS = 360000;
const mostra = (texto, trecho) => texto.toLocaleUpperCase('pt-BR').includes(trecho.toLocaleUpperCase('pt-BR'));

function pastaDaProva() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-telas`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raiz, 'app', 'node_modules', 'electron'));

const SEM_CAIXA_DE_AREIA = process.platform === 'linux' ? ['--no-sandbox'] : [];
const semTela = () => process.platform === 'linux' && !process.env.DISPLAY;

function comandoDoEletron(args) {
  const completos = [...args, '--use-mock-keychain', ...SEM_CAIXA_DE_AREIA];
  return semTela() ? ['xvfb-run', ['-a', eletron(), ...completos]] : [eletron(), completos];
}

function fotografarAsTelas(pasta) {
  const saida = path.join(pasta, 'fotos');
  const args = [path.join(__dirname, 'condutor.js'), '--dist', path.join(raiz, 'app', 'dist'), '--dados', path.join(pasta, 'dados'), '--saida', saida];
  const ambiente = { ...process.env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  const [programa, argumentos] = comandoDoEletron(args);
  const feito = spawnSync(programa, argumentos, { encoding: 'utf8', env: ambiente, timeout: TEMPO_DO_ELETRON_EM_MS, windowsHide: true });
  if (feito.status !== 0) throw new Error(`o Electron saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-2500)}`);
  return JSON.parse(fs.readFileSync(path.join(saida, 'diario.json'), 'utf8'));
}

function conferirTela(tamanho, tela, esperada) {
  const rotulo = `${tamanho.largura}×${tamanho.altura} ${tela.nome}`;
  assert.deepStrictEqual([tela.largura, tela.altura], [tamanho.largura, tamanho.altura], `${rotulo}: a página abriu em ${tela.largura}×${tela.altura}`);
  const esperados = esperada.passos.map((passo) => (passo.mesmoEscondido ? ['visível', 'escondido'] : ['visível']));
  assert.ok(tela.cliques.every((clique, indice) => esperados[indice].includes(clique)), `${rotulo}: não achei o botão de algum passo (${JSON.stringify(tela.cliques)})`);
  const faltam = esperada.mostra.filter((trecho) => !mostra(tela.texto, trecho));
  assert.deepStrictEqual(faltam, [], `${rotulo}: a tela não mostrou ${faltam.join(', ')}`);
  const antigas = tela.texto.split('\n').filter((linha) => NOME_ANTIGO.test(linha));
  assert.deepStrictEqual(antigas, [], `${rotulo}: a tela ainda mostra o nome antigo`);
  const escondidos = tela.cliques.includes('escondido') ? ' (o botão de Ajustes está escondido nesta largura e foi clicado pelo código)' : '';
  console.log(`${rotulo}: mostra ${esperada.mostra.map((trecho) => `"${trecho}"`).join(', ')} e nenhum Nova AI nem Nova Studio${escondidos}; foto ${tela.foto.arquivo}`);
}

function principal() {
  const pasta = pastaDaProva();
  const diario = fotografarAsTelas(pasta);
  assert.deepStrictEqual(diario.tamanhos.map(({ largura, altura }) => [largura, altura]), TAMANHOS.map(({ largura, altura }) => [largura, altura]));
  for (const tamanho of diario.tamanhos) {
    for (const esperada of TELAS) conferirTela(tamanho, tamanho.telas.find((tela) => tela.nome === esperada.nome), esperada);
  }
  console.log(`PASSOU: ${TELAS.length} telas tocadas (Ajustes, Núcleo Pro, YouTube, Sobre, Criar vídeo com IA, Foto ➔ Vídeo, Encenario Studio e Fazenda de Navegadores) em ${TAMANHOS.map(({ largura, altura }) => `${largura}×${altura}`).join(' e ')} dizem Encenario e não mostram Nova AI nem Nova Studio; fotos em ${path.join(pasta, 'fotos')}`);
}

try {
  principal();
} catch (erro) {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exit(1);
}
