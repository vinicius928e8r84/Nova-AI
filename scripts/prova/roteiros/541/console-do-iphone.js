'use strict';

const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const RAIZ = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const CASA = os.userInfo().homedir;
const HOMEBREW = process.env.NOVA_PROVA_HOMEBREW || '/opt/homebrew/bin';
const FERRAMENTAS_USB = ['iproxy', 'idevice_id', 'ideviceinfo', 'ideviceinstaller'];
const CHAVE = path.join(CASA, '.ssh', 'id_ed25519');
const CONHECIDOS = path.join(CASA, '.ssh', 'known_hosts_iphone');
const PASTA_DA_AUTOMACAO = process.env.IPHONE_AUTO_DIR || path.join(CASA, '.local', 'share', 'iphone-auto');
const AUTOMACAO = path.join(PASTA_DA_AUTOMACAO, 'iphone.sh');
const OPCOES_DO_SSH = ['-p', '2222', '-i', CHAVE, '-o', 'IdentitiesOnly=yes', '-o', `UserKnownHostsFile=${CONHECIDOS}`, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5'];
const JANELAS = path.join(__dirname, 'janelas.js');
const PRAZO_DO_ELECTRON_MS = 240000;

const naoDeu = (oQue, motivo) => console.log(`NÃO DEU | ${oQue} | ${motivo}`);

function prepararOAmbiente() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'console-541-'));
  const chaves = path.join(pasta, 'dados', 'iphone-ssh');
  fs.mkdirSync(chaves, { recursive: true });
  fs.symlinkSync(CHAVE, path.join(chaves, 'id_iphone'));
  fs.copyFileSync(CONHECIDOS, path.join(chaves, 'known_hosts'));
  const ferramentas = path.join(pasta, 'recursos', 'ios-tools', 'bin');
  fs.mkdirSync(ferramentas, { recursive: true });
  for (const nome of FERRAMENTAS_USB) fs.symlinkSync(path.join(HOMEBREW, nome), path.join(ferramentas, nome));
  fs.mkdirSync(path.join(pasta, 'electron'));
  return pasta;
}

function portaLivre() {
  return new Promise((resolver) => {
    const servidor = net.createServer();
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

function acordarOAparelho() {
  if (!fs.existsSync(AUTOMACAO)) return console.log(`aviso | a automação do iPhone não está em ${PASTA_DA_AUTOMACAO}; a tela tem de estar acesa e desbloqueada`);
  const env = { ...process.env, HOME: CASA, IPHONE_SSH_HOST: '127.0.0.1', IPHONE_SSH_IDENTITY: CHAVE, IPHONE_SSH_KNOWN_HOSTS: CONHECIDOS };
  for (let vez = 0; vez < 2; vez++) execFileSync('bash', [AUTOMACAO, 'abrir', 'com.apple.springboard'], { stdio: 'ignore', env, cwd: PASTA_DA_AUTOMACAO });
}

function ambienteDoElectron(pasta, porta) {
  return {
    ...process.env,
    NOVA_PROVA_541_RAIZ: RAIZ,
    NOVA_PROVA_541_RECURSOS: path.join(pasta, 'recursos'),
    NOVA_PROVA_541_PERFIL: path.join(pasta, 'electron'),
    NOVA_PROVA_541_SSH: JSON.stringify(OPCOES_DO_SSH),
    NOVA_USER_DATA: path.join(pasta, 'dados'),
    NOVA_IOS_PORT: String(porta),
    NOVA_SMOKE_TEST: '1',
  };
}

function rodarAsJanelas(pasta, porta) {
  const eletron = require(path.join(RAIZ, 'app', 'node_modules', 'electron'));
  const rodada = spawnSync(eletron, [JANELAS, '--use-mock-keychain'], { env: ambienteDoElectron(pasta, porta), stdio: 'inherit', timeout: PRAZO_DO_ELECTRON_MS });
  if (rodada.error) naoDeu('o Electron das janelas da prova', rodada.error.message);
  return rodada.status === 0 && !rodada.error;
}

async function principal() {
  const pasta = prepararOAmbiente();
  try {
    acordarOAparelho();
    return rodarAsJanelas(pasta, await portaLivre());
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().then((passou) => process.exit(passou ? 0 : 1), (erro) => {
  console.error(`FALHOU ${erro.stack}`);
  process.exit(1);
});
