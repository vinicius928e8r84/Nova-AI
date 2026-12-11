'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { executar, esperar, dormir, registrar } = require('../394/ambiente');
const { conectarNaJanela } = require('../394/cdp');

const NOMES_DO_ZIP = ['Encenario-AppleSilicon', 'Nova-AI-Mac-AppleSilicon'];
const ESPERA_DA_TROCA = 240000;

const lerOpcoes = (argv) => Object.fromEntries(argv.map((item) => item.replace(/^--/, '').split('=')));
const urlsDoZip = ({ repositorio, versao }) => NOMES_DO_ZIP.map((nome) => `https://github.com/${repositorio}/releases/download/v${versao}/${nome}-${versao}.zip`);
const lerDoPlist = (app, chave) => executar('/usr/bin/defaults', ['read', path.join(app, 'Contents', 'Info'), chave]);
const versaoDoPlist = (app) => lerDoPlist(app, 'CFBundleShortVersionString');
const executavelDoApp = (app) => path.join(app, 'Contents', 'MacOS', lerDoPlist(app, 'CFBundleExecutable'));
const nomesEm = (pasta) => (fs.existsSync(pasta) ? fs.readdirSync(pasta) : []);

function portaLivre() {
  return new Promise((resolver, rejeitar) => {
    const servidor = net.createServer();
    servidor.once('error', rejeitar);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

function pidsDoApp(executavel) {
  if (!fs.existsSync(executavel)) return [];
  const real = fs.realpathSync(executavel);
  const linhas = spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split(String.fromCharCode(10));
  const separados = linhas.map((linha) => linha.trim()).map((linha) => [linha.split(' ')[0], linha.slice(linha.indexOf(' ') + 1)]);
  return separados.filter(([, comando]) => comando === real || comando.startsWith(`${real} `)).map(([pid]) => Number(pid));
}

function pidsDoAppAberto(app) {
  if (!fs.existsSync(path.join(app, 'Contents', 'Info.plist'))) return [];
  return pidsDoApp(executavelDoApp(app));
}

function baixarOZip({ repositorio, versao, zip }) {
  const baixou = urlsDoZip({ repositorio, versao }).some((url) => spawnSync('/usr/bin/curl', ['-fsSL', '-o', zip, url]).status === 0);
  if (!baixou) throw new Error(`o release v${versao} não tem o zip do Mac com nenhum dos nomes: ${NOMES_DO_ZIP.join(', ')}`);
}

function instalarAVersao({ repositorio, versao, trabalho }) {
  const zip = path.join(trabalho, 'antiga.zip');
  baixarOZip({ repositorio, versao, zip });
  const pasta = path.join(trabalho, 'instalado');
  fs.mkdirSync(pasta, { recursive: true });
  executar('/usr/bin/ditto', ['-x', '-k', zip, pasta]);
  fs.rmSync(zip);
  const app = path.join(pasta, fs.readdirSync(pasta).find((nome) => nome.endsWith('.app')));
  registrar(`instalada fora de /Applications, em ${app}: versão do pacote ${versaoDoPlist(app)}`);
  return app;
}

function registrarMarcasDoSistema() {
  const biblioteca = path.join(os.homedir(), 'Library');
  return ['Application Support', 'Caches', 'Preferences', 'Saved Application State', 'Logs'].map((pasta) => [path.join(biblioteca, pasta), new Set(nomesEm(path.join(biblioteca, pasta)))]);
}

function apagarOQueAProvaCriou(marcas) {
  for (const [pasta, antes] of marcas) {
    for (const nome of nomesEm(pasta).filter((item) => !antes.has(item) && /nova/i.test(item))) {
      fs.rmSync(path.join(pasta, nome), { recursive: true, force: true });
      registrar(`apagado o que a prova criou: ${path.join(pasta, nome)}`);
    }
  }
}

async function abrirOApp({ app, trabalho, pidsSalvos }) {
  const executavel = executavelDoApp(app);
  const cdp = await portaLivre();
  executar('/usr/bin/open', ['-n', app, '--args', `--user-data-dir=${path.join(trabalho, 'dados')}`, `--remote-debugging-port=${cdp}`]);
  const pids = await esperar('o processo do app', () => (pidsDoApp(executavel).length ? pidsDoApp(executavel) : null), 60000);
  pids.forEach((pid) => pidsSalvos.add(pid));
  const janela = await conectarNaJanela(cdp);
  return { executavel, pid: pids[0], janela, versao: await janela.invocar('get-app-version') };
}

async function atualizar({ aberto, app, versaoNova, pidsSalvos }) {
  const { janela, pid, executavel } = aberto;
  const busca = await janela.invocar('check-for-update');
  registrar('check-for-update:', JSON.stringify(busca));
  registrar('download-update:', JSON.stringify(await janela.invocar('download-update')));
  await dormir(1500);
  registrar('install-update:', JSON.stringify(await janela.invocar('install-update')));
  const erros = (await janela.eventos()).filter(([canal]) => canal === 'update-error').map(([, dado]) => dado.message);
  janela.fechar();
  await dormir(8000);
  const aindaAberto = pidsDoApp(executavel).includes(pid);
  if (aindaAberto) return { trocou: false, aindaAberto, versaoDoPacote: versaoDoPlist(app), erros, busca };
  await esperar('o app novo abrir', () => pidsDoAppAberto(app).some((outro) => outro !== pid), ESPERA_DA_TROCA);
  pidsDoAppAberto(app).forEach((outro) => pidsSalvos.add(outro));
  return { trocou: versaoDoPlist(app) === versaoNova, aindaAberto, versaoDoPacote: versaoDoPlist(app), erros, busca };
}

async function pararOsPidsSalvos({ app, executavel, pidsSalvos }) {
  const meus = () => [...pidsDoApp(executavel), ...pidsDoAppAberto(app)].filter((pid) => pidsSalvos.has(pid));
  meus().forEach((pid) => process.kill(pid, 'SIGTERM'));
  await esperar('o app fechar', () => meus().length === 0, 30000).catch(() => meus().forEach((pid) => process.kill(pid, 'SIGKILL')));
}

function nomeDaPastaDeDados(app) {
  const yml = fs.readFileSync(path.join(app, 'Contents', 'Resources', 'app-update.yml'), 'utf8');
  const linha = yml.split(String.fromCharCode(10)).find((item) => item.startsWith('updaterCacheDirName:'));
  return linha.split(': ')[1].trim().replace('-updater', '');
}

function guardarOsDadosDoApp(app) {
  const nome = nomeDaPastaDeDados(app);
  const biblioteca = path.join(os.homedir(), 'Library');
  const dados = path.join(biblioteca, 'Application Support', nome);
  const guardados = `${dados}.guardado-pela-prova`;
  if (fs.existsSync(guardados)) throw new Error(`${guardados} já existe: uma prova anterior não restaurou os dados; confira antes de seguir`);
  const havia = fs.existsSync(dados);
  if (havia) fs.renameSync(dados, guardados);
  registrar(havia ? `dados do app em ${dados} guardados fora do caminho durante a prova` : 'não havia pasta de dados do app');
  return () => {
    fs.rmSync(dados, { recursive: true, force: true });
    fs.rmSync(path.join(biblioteca, 'Caches', `${nome}-updater`, 'pending'), { recursive: true, force: true });
    if (havia) fs.renameSync(guardados, dados);
    registrar('dados do app de volta no lugar');
  };
}

function julgar({ esperado, resultado, versaoAntiga, versaoNova, sobras }) {
  if (esperado === 'passa') return resultado.trocou && resultado.versaoDoPacote === versaoNova && sobras.length === 0;
  const seguiuNaAntiga = resultado.versaoDoPacote === versaoAntiga && resultado.aindaAberto;
  return seguiuNaAntiga && resultado.erros.length > 0 && sobras.length === 0;
}

async function provar(opcoes) {
  const { repositorio, antiga, nova, esperado } = opcoes;
  const trabalho = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-feed-real-'));
  const marcas = registrarMarcasDoSistema();
  const pidsSalvos = new Set();
  const app = instalarAVersao({ repositorio, versao: antiga, trabalho });
  const executavel = executavelDoApp(app);
  const restaurarOsDados = guardarOsDadosDoApp(app);
  try {
    const aberto = await abrirOApp({ app, trabalho, pidsSalvos });
    registrar(`app aberto: pid ${aberto.pid}, versão em execução ${aberto.versao}`);
    const resultado = await atualizar({ aberto, app, versaoNova: nova, pidsSalvos });
    await dormir(15000);
    const sobras = fs.readdirSync(path.dirname(app)).filter((nome) => nome !== path.basename(app));
    registrar('resultado:', JSON.stringify({ ...resultado, versaoEmExecucaoAntes: aberto.versao, sobras }));
    return julgar({ esperado, resultado, versaoAntiga: antiga, versaoNova: nova, sobras });
  } finally {
    await pararOsPidsSalvos({ app, executavel, pidsSalvos });
    restaurarOsDados();
    fs.rmSync(trabalho, { recursive: true, force: true });
    apagarOQueAProvaCriou(marcas);
  }
}

if (require.main === module) {
  provar(lerOpcoes(process.argv.slice(2))).then((passou) => {
    registrar(passou ? 'PASSOU' : 'FALHOU');
    process.exit(passou ? 0 : 1);
  }).catch((erro) => {
    console.error(erro.stack || erro.message);
    process.exit(1);
  });
}

module.exports = { lerOpcoes, urlsDoZip, julgar };
