'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { listarArquivos, ehExcluido, LISTA, RAIZ_DO_APP } = require('./montar-pacote');
const { MARCA_DOS_CANAIS } = require('./arrancar-pacote');
const { lerAsTelasDoPacote } = require('./navegador-do-pacote');

const NOME_PROIBIDO = new RegExp(LISTA.nomesQueNaoPodemEntrar, 'i');
const CANAL_PROIBIDO = new RegExp(LISTA.canaisQueNaoPodemSerRegistrados, 'i');
const MODULO_INERTE = fs.readFileSync(path.join(__dirname, 'modulo-inerte.js'));
const JSON_INERTE = '{}\n';
const CANAIS_QUE_PROVAM_O_ARRANQUE = ['handle check-for-update', 'handle get-app-version', 'handle farm:run'];
const TEMPO_DO_ARRANQUE_EM_MS = 120000;
const PASTAS_QUE_NAO_SAO_DO_APP = new Set(['app', 'browsers', 'python', 'python-runtime-portable']);
const FERRAMENTA_DO_CELULAR = /\.apk$|idevicesetlocation|iproxy|ios-tools|platform-tools|scrcpy|(^|\/)adb(\.exe)?$/i;

const semRetornoDeCarro = (texto) => texto.replace(/\r\n/g, '\n');

function ehInerte(pacote, relativo) {
  const conteudo = fs.readFileSync(path.join(pacote, relativo));
  const texto = semRetornoDeCarro(conteudo.toString('utf8'));
  return texto === semRetornoDeCarro(MODULO_INERTE.toString('utf8')) || texto === JSON_INERTE;
}

function violacoesDosArquivos(pacote) {
  const arquivos = listarArquivos(pacote).filter((relativo) => !relativo.startsWith('node_modules/'));
  const proibidos = arquivos.filter((relativo) => ehExcluido(relativo) || NOME_PROIBIDO.test(relativo));
  const reais = proibidos.filter((relativo) => !ehInerte(pacote, relativo));
  const mensagens = reais.map((relativo) => `entrou no pacote uma ferramenta de câmera/GPS: ${relativo}`);
  const html = fs.readFileSync(path.join(pacote, 'dist', 'index.html'), 'utf8');
  if (/cam-live/i.test(html)) mensagens.push('dist/index.html ainda carrega o CAM LIVE');
  if (!html.includes('guarda-de-release.js')) mensagens.push('dist/index.html está sem a guarda da release');
  const principal = JSON.parse(fs.readFileSync(path.join(pacote, 'package.json'), 'utf8')).main;
  if (principal !== 'electron/main-de-release.js') mensagens.push(`o pacote abre por ${principal} e não pelo main-de-release.js`);
  return mensagens;
}

function violacoesDoInstalado(recursos) {
  const raiz = path.resolve(recursos);
  const soltos = listarArquivos(raiz).filter((relativo) => !PASTAS_QUE_NAO_SAO_DO_APP.has(relativo.split('/')[0]) && FERRAMENTA_DO_CELULAR.test(relativo));
  const doApp = violacoesDosArquivos(path.join(raiz, 'app'));
  return [...soltos.map((relativo) => `foi parar nos recursos do instalador uma ferramenta do celular: ${relativo}`), ...doApp];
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
