'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { esperar, dormir, registrar } = require('../394/ambiente');
const { conectarNaJanela } = require('../394/cdp');

const NOME_DO_APP = 'Nova AI ProvaWin';
const PASTA_DE_DADOS = 'nova-provawin';
const ESPERA_DA_TROCA = 300000;

const lerOpcoes = (argv) => Object.fromEntries(argv.map((item) => item.replace(/^--/, '').split('=')));
const urlDoInstalador = ({ repositorio, versao }) => `https://github.com/${repositorio}/releases/download/v${versao}/Nova-AI-ProvaWin-Setup-${versao}.exe`;

function powershell(comando) {
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', comando], { encoding: 'utf8' }).stdout.trim();
}

function pidsDoApp(executavel) {
  const alvo = executavel.split("'").join("''");
  const saida = powershell(`Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq '${alvo}' } | ForEach-Object { $_.ProcessId }`);
  return saida.split(String.fromCharCode(10)).map((linha) => Number(linha.trim())).filter(Boolean);
}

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

async function baixar(url, destino) {
  const resposta = await fetch(url, { redirect: 'follow' });
  if (!resposta.ok) throw new Error(`${url} respondeu ${resposta.status}`);
  fs.writeFileSync(destino, Buffer.from(await resposta.arrayBuffer()));
}

const versaoInstalada = (pasta) => JSON.parse(fs.readFileSync(path.join(pasta, 'resources', 'app', 'package.json'), 'utf8')).version;

async function instalarAVersao({ repositorio, versao, trabalho }) {
  const instalador = path.join(trabalho, 'instalador-antigo.exe');
  await baixar(urlDoInstalador({ repositorio, versao }), instalador);
  const pasta = path.join(trabalho, 'instalado');
  const resultado = spawnSync(instalador, ['/S', `/D=${pasta}`], { encoding: 'utf8' });
  if (resultado.status !== 0) throw new Error(`o instalador saiu com ${resultado.status}`);
  await esperar('o app instalado', () => fs.existsSync(path.join(pasta, `${NOME_DO_APP}.exe`)), 120000);
  registrar(`instalada fora do lugar padrão, em ${pasta}: versão do pacote ${versaoInstalada(pasta)}`);
  return pasta;
}

async function abrirOApp({ pasta, trabalho, pidsSalvos }) {
  const executavel = path.join(pasta, `${NOME_DO_APP}.exe`);
  const cdp = await portaLivre();
  spawn(executavel, [`--user-data-dir=${path.join(trabalho, 'dados')}`, `--remote-debugging-port=${cdp}`], { detached: true, stdio: 'ignore' }).unref();
  const pids = await esperar('o processo do app', () => (pidsDoApp(executavel).length ? pidsDoApp(executavel) : null), 60000);
  pids.forEach((pid) => pidsSalvos.add(pid));
  const janela = await conectarNaJanela(cdp);
  return { executavel, pid: pids[0], janela, versao: await janela.invocar('get-app-version') };
}

async function atualizar({ aberto, pasta, pidsSalvos }) {
  const { janela, pid, executavel } = aberto;
  const busca = await janela.invocar('check-for-update');
  registrar('check-for-update:', JSON.stringify(busca));
  registrar('download-update:', JSON.stringify(await janela.invocar('download-update')));
  await dormir(1500);
  registrar('install-update:', JSON.stringify(await janela.invocar('install-update')));
  janela.fechar();
  await esperar('o app antigo fechar', () => !pidsDoApp(executavel).includes(pid), 120000);
  await esperar('o app novo abrir', () => pidsDoApp(executavel).some((outro) => outro !== pid), ESPERA_DA_TROCA);
  pidsDoApp(executavel).forEach((outro) => pidsSalvos.add(outro));
  return { busca, versaoDoPacote: versaoInstalada(pasta) };
}

function pararOsPidsSalvos({ executavel, pidsSalvos }) {
  pidsDoApp(executavel).filter((pid) => pidsSalvos.has(pid)).forEach((pid) => spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']));
}

async function desinstalar({ pasta, executavel, pidsSalvos }) {
  pararOsPidsSalvos({ executavel, pidsSalvos });
  await dormir(3000);
  const desinstalador = path.join(pasta, `Uninstall ${NOME_DO_APP}.exe`);
  if (fs.existsSync(desinstalador)) spawnSync(desinstalador, ['/S', `_?=${pasta}`], { encoding: 'utf8' });
  fs.rmSync(pasta, { recursive: true, force: true });
}

function marcasDeDados() {
  const dados = path.join(process.env.APPDATA, PASTA_DE_DADOS);
  const cache = path.join(process.env.LOCALAPPDATA, `${PASTA_DE_DADOS}-updater`);
  return [dados, cache].map((caminho) => [caminho, fs.existsSync(caminho)]);
}

function apagarOQueAProvaCriou(marcas) {
  for (const [caminho, existia] of marcas) {
    if (existia || !fs.existsSync(caminho)) continue;
    fs.rmSync(caminho, { recursive: true, force: true });
    registrar(`apagado o que a prova criou: ${caminho}`);
  }
}

async function provar({ repositorio, antiga, nova }) {
  const trabalho = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-feed-real-'));
  const marcas = marcasDeDados();
  const pidsSalvos = new Set();
  const pasta = await instalarAVersao({ repositorio, versao: antiga, trabalho });
  const executavel = path.join(pasta, `${NOME_DO_APP}.exe`);
  try {
    const aberto = await abrirOApp({ pasta, trabalho, pidsSalvos });
    registrar(`app aberto: pid ${aberto.pid}, versão em execução ${aberto.versao}`);
    const resultado = await atualizar({ aberto, pasta, pidsSalvos });
    await dormir(10000);
    registrar('resultado:', JSON.stringify({ ...resultado, versaoEmExecucaoAntes: aberto.versao }));
    return aberto.versao === antiga && resultado.versaoDoPacote === nova;
  } finally {
    await desinstalar({ pasta, executavel, pidsSalvos });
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

module.exports = { lerOpcoes, urlDoInstalador };
