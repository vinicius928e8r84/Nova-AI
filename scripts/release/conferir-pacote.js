'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { listarArquivos, ehExcluido, LISTA, RAIZ_DO_APP } = require('./montar-pacote');
const { MARCA_DOS_CANAIS } = require('./arrancar-pacote');
const { lerAsTelasDoPacote } = require('./navegador-do-pacote');

const NOME_PROIBIDO = new RegExp(LISTA.nomesQueNaoPodemEntrar, 'i');
const CANAL_PROIBIDO = new RegExp(LISTA.canaisQueNaoPodemSerRegistrados, 'i');
const CANAIS_QUE_PROVAM_O_ARRANQUE = ['handle check-for-update', 'handle get-app-version', 'handle farm:run'];
const TEMPO_DO_ARRANQUE_EM_MS = 120000;
const PASTAS_QUE_NAO_SAO_DO_APP = new Set(['app', 'browsers', 'python', 'python-runtime-portable']);
const FERRAMENTA_DO_CELULAR = /\.apk$|idevicesetlocation|iproxy|ios-tools|platform-tools|scrcpy|(^|\/)adb(\.exe)?$/i;
const EXTENSOES_DE_TEXTO = new Set(['.js', '.cjs', '.mjs', '.json', '.html', '.css', '.md', '.txt', '.yml', '.yaml', '.py', '.sh', '.plist', '.svg']);
const ERRO_QUE_JA_EXISTIA = /Minified React error #185/;
const ARQUIVO_DO_ASAR = /\.asar$/;

const ehDeDependencia = (relativo) => relativo.startsWith('node_modules/');
const ehTexto = (relativo) => EXTENSOES_DE_TEXTO.has(path.extname(relativo).toLowerCase());
const abrirTexto = (arquivo) => fs.readFileSync(arquivo, 'utf8');

function violacoesDeNomes(nomes, origem) {
  return nomes.filter((relativo) => ehExcluido(relativo) || NOME_PROIBIDO.test(relativo)).map((relativo) => `entrou ${origem} uma ferramenta de câmera/GPS: ${relativo}`);
}

function violacoesDosTextos(arquivos, origem) {
  return arquivos.flatMap(({ relativo, texto }) => LISTA.textosQueNaoPodemEstarNoPacote
    .filter((proibido) => texto.includes(proibido))
    .map((proibido) => `o arquivo ${relativo} ${origem} traz "${proibido}"`));
}

function violacoesDasDependencias(pacote) {
  const declaradas = Object.keys(JSON.parse(abrirTexto(path.join(pacote, 'package.json'))).dependencies || {});
  const instaladas = fs.existsSync(path.join(pacote, 'node_modules')) ? fs.readdirSync(path.join(pacote, 'node_modules')) : [];
  return LISTA.dependenciasQueNaoPodemEntrar
    .filter((nome) => declaradas.includes(nome) || instaladas.includes(nome) || fs.existsSync(path.join(pacote, 'node_modules', nome)))
    .map((nome) => `a dependência ${nome} está no pacote`);
}

function lerOAsar(arquivo) {
  const asar = require(path.join(RAIZ_DO_APP, 'node_modules', '@electron', 'asar'));
  const nomes = asar.listPackage(arquivo).map((nome) => normalizarDoAsar(nome));
  const textos = nomes.filter((nome) => ehTexto(nome) && !ehDeDependencia(nome)).map((nome) => ({ relativo: `${path.basename(arquivo)}:${nome}`, texto: asar.extractFile(arquivo, nome).toString('utf8') }));
  return { nomes, textos };
}

const normalizarDoAsar = (nome) => nome.split(path.sep).join('/').replace(/^\/+/, '');

function violacoesDosAsares(pacote, arquivos) {
  return arquivos.filter((relativo) => ARQUIVO_DO_ASAR.test(relativo)).flatMap((relativo) => {
    const { nomes, textos } = lerOAsar(path.join(pacote, relativo));
    return [...violacoesDeNomes(nomes.filter((nome) => !ehDeDependencia(nome)), `dentro de ${relativo}`), ...violacoesDosTextos(textos, `dentro de ${relativo}`)];
  });
}

function violacoesDosArquivos(pacote) {
  const arquivos = listarArquivos(pacote);
  const doApp = arquivos.filter((relativo) => !ehDeDependencia(relativo));
  const textos = doApp.filter(ehTexto).map((relativo) => ({ relativo, texto: abrirTexto(path.join(pacote, relativo)) }));
  const principal = JSON.parse(abrirTexto(path.join(pacote, 'package.json'))).main;
  return [
    ...violacoesDeNomes(doApp, 'no pacote'),
    ...violacoesDosTextos(textos, 'do pacote'),
    ...violacoesDasDependencias(pacote),
    ...violacoesDosAsares(pacote, arquivos),
    ...(principal === 'electron/main.js' ? [] : [`o pacote abre por ${principal} e não pelo electron/main.js`]),
  ];
}

function violacoesDoInstalado(recursos) {
  const raiz = path.resolve(recursos);
  const soltos = listarArquivos(raiz).filter((relativo) => !PASTAS_QUE_NAO_SAO_DO_APP.has(relativo.split('/')[0]) && FERRAMENTA_DO_CELULAR.test(relativo));
  const asaresSoltos = listarArquivos(raiz).filter((relativo) => ARQUIVO_DO_ASAR.test(relativo) && !relativo.includes('/'));
  const doApp = fs.existsSync(path.join(raiz, 'app')) ? violacoesDosArquivos(path.join(raiz, 'app')) : [];
  return [...soltos.map((relativo) => `foi parar nos recursos do instalador uma ferramenta do celular: ${relativo}`), ...violacoesDosAsares(raiz, asaresSoltos), ...doApp];
}

function ligarAsDependencias(pacote) {
  const alvo = path.join(pacote, 'node_modules');
  if (fs.existsSync(alvo)) return null;
  fs.symlinkSync(path.join(RAIZ_DO_APP, 'node_modules'), alvo, 'dir');
  return alvo;
}

function canaisDoArranque(pacote) {
  const emprestado = ligarAsDependencias(pacote);
  let saida;
  try {
    saida = execFileSync(process.execPath, [path.join(__dirname, 'arrancar-pacote.js'), pacote], { encoding: 'utf8', timeout: TEMPO_DO_ARRANQUE_EM_MS, maxBuffer: 16 * 1024 * 1024 });
  } finally {
    if (emprestado) fs.rmSync(emprestado, { force: true });
  }
  const linha = saida.split('\n').find((texto) => texto.startsWith(MARCA_DOS_CANAIS));
  if (!linha) throw new Error('O pacote não terminou de abrir: a lista de canais não saiu.');
  return JSON.parse(linha.slice(MARCA_DOS_CANAIS.length));
}

function violacoesDosCanais(canais) {
  const proibidos = canais.filter((canal) => CANAL_PROIBIDO.test(canal.split(' ').slice(1).join(' ')));
  const faltam = CANAIS_QUE_PROVAM_O_ARRANQUE.filter((canal) => !canais.includes(canal));
  return [
    ...proibidos.map((canal) => `o processo principal registrou um canal da câmera/GPS: ${canal}`),
    ...faltam.map((canal) => `o pacote não abriu direito: faltou o canal ${canal}`),
  ];
}

function violacoesDaTela(telas) {
  return Object.entries(telas).flatMap(([nome, tela]) => [
    ...LISTA.textosQueNaoPodemAparecerNaTela.filter((texto) => tela.texto.includes(texto)).map((texto) => `a tela (${nome}) mostra "${texto}"`),
    ...tela.entradas.filter((entrada) => LISTA.textosQueNaoPodemAparecerNaTela.some((texto) => entrada.includes(texto))).map((entrada) => `a tela (${nome}) tem a entrada "${entrada.slice(0, 40)}"`),
    ...(tela.entradas.length ? [] : [`a tela (${nome}) abriu sem nenhuma entrada: o app não carregou`]),
    ...tela.erros.filter((erro) => !ERRO_QUE_JA_EXISTIA.test(erro)).map((erro) => `a tela (${nome}) deu erro: ${erro.slice(0, 80)}`),
  ].filter(Boolean));
}

async function conferirPacote(pacote, { telas = true } = {}) {
  const pasta = path.resolve(pacote);
  const mensagens = violacoesDosArquivos(pasta);
  mensagens.push(...violacoesDosCanais(canaisDoArranque(pasta)));
  if (telas) mensagens.push(...violacoesDaTela(await lerAsTelasDoPacote(pasta)));
  return mensagens;
}

function conferirSegundoOModo([primeiro, segundo]) {
  return primeiro === '--instalado' ? Promise.resolve(violacoesDoInstalado(segundo)) : conferirPacote(primeiro);
}

if (require.main === module) {
  conferirSegundoOModo(process.argv.slice(2)).then((mensagens) => {
    mensagens.forEach((mensagem) => console.error(`BARRADO: ${mensagem}`));
    if (mensagens.length) process.exit(1);
    console.log('Conferido: nenhuma ferramenta de câmera/GPS entrou e, no pacote montado, nenhum canal nem tela dela aparece.');
  }).catch((erro) => {
    console.error(erro.message);
    process.exit(1);
  });
}

module.exports = { violacoesDoInstalado, conferirPacote, violacoesDosArquivos, violacoesDosCanais, violacoesDaTela, canaisDoArranque };
