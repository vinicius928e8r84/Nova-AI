'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { criarFerramentasUsb } = require('./ferramentas-usb');
const { criarPacotesNoWsl } = require('./pacotes-no-wsl');
const { aspas, rodar } = require('./processo');

const NOME_DE_VARIAVEL = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SERVIDOR_DO_MAC = 'fm-mac';
const TRAVA_DO_MAC = '/tmp/fm-mac.lock';
const SERVIDOR_DA_TRAVA_DO_IPHONE8 = 'vps';
const TRAVA_DO_IPHONE8 = '/tmp/iphone8-pc.lock';
const ESPERA_DA_TRAVA = 3600;
const MARGEM_PARA_CONECTAR = 30;
const COMANDO_QUE_ESPERA = "sh -c 'echo TRAVADO; cat >/dev/null'";
const COMANDO_QUE_SEGURA_ATE_O_SSH_FECHAR = "sh -c 'echo TRAVADO; while echo .; do sleep 1; done'";
const OPCOES_DO_SSH_DA_TRAVA = { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true };

function comandoRemoto(argv, { cwd, env = {} }) {
  const atribuicoes = Object.entries(env).map(([nome, valor]) => {
    if (!NOME_DE_VARIAVEL.test(nome)) throw new Error(`nome de variável inválido: ${nome}`);
    return `${nome}=${aspas(valor)}`;
  });
  const entrar = cwd ? `cd ${aspas(cwd)} && ` : '';
  return `export PATH=/opt/homebrew/bin:$PATH; ${entrar}${['env', ...atribuicoes, ...argv.map(aspas)].join(' ')}`;
}

function segurarATrava(filho, semTrava, { espera, margem }) {
  return new Promise((resolve, reject) => {
    let lido = '';
    const limite = setTimeout(() => {
      filho.kill();
      reject(new Error(`${semTrava}: nada chegou em ${espera + margem}s (${espera}s de espera mais ${margem}s para conectar)`));
    }, (espera + margem) * 1000);
    const encerrar = (decidir, valor) => {
      clearTimeout(limite);
      decidir(valor);
    };
    filho.stdout.on('data', pedaco => {
      lido += pedaco;
      if (lido.includes('TRAVADO')) encerrar(resolve, filho);
    });
    filho.on('error', erro => encerrar(reject, new Error(`${semTrava}: ${erro.message}`)));
    filho.on('close', codigo => encerrar(reject, new Error(`${semTrava} em ${espera}s (saída ${codigo})`)));
  });
}

async function travarNoMac(executarRemoto, tempos) {
  const filho = executarRemoto(`lockf -t ${tempos.espera} ${TRAVA_DO_MAC} ${COMANDO_QUE_ESPERA}`);
  await segurarATrava(filho, `o lock ${TRAVA_DO_MAC} do Mac não foi obtido`, tempos);
  return () => filho.stdin.end();
}

async function travarNaVps(iniciar, tempos) {
  const comando = `flock -w ${tempos.espera} ${TRAVA_DO_IPHONE8} ${COMANDO_QUE_SEGURA_ATE_O_SSH_FECHAR}`;
  const filho = iniciar('ssh', [SERVIDOR_DA_TRAVA_DO_IPHONE8, comando], OPCOES_DO_SSH_DA_TRAVA);
  await segurarATrava(filho, `a trava ${TRAVA_DO_IPHONE8} da VPS não foi obtida`, tempos);
  return () => filho.kill();
}

function criarMaquinaMac({ iniciar, rodarProcesso = rodar, espera = ESPERA_DA_TRAVA, margem = MARGEM_PARA_CONECTAR }) {
  let destravar = null;
  const executar = (argv, opcoes = {}) => rodarProcesso('ssh', [SERVIDOR_DO_MAC, comandoRemoto(argv, opcoes)], { entrada: opcoes.entrada, tempo: opcoes.tempo, cancelar: opcoes.cancelar });
  return {
    nome: 'mac',
    caminho: path.posix,
    pastaTemporaria: '/tmp',
    executar,
    async home() {
      return (await executar(['printenv', 'HOME'])).saida.trim();
    },
    baixar: (remoto, local) => rodarProcesso('scp', ['-q', `${SERVIDOR_DO_MAC}:${remoto}`, local]),
    async travar() {
      destravar = await travarNoMac(comando => iniciar('ssh', [SERVIDOR_DO_MAC, comando]), { espera, margem });
    },
    destravar() {
      if (destravar) destravar();
      destravar = null;
    },
    dadosDoDono: home => path.posix.join(home, 'Library', 'Application Support', 'nova_dsktp'),
    ambienteIsolado: pasta => ({ HOME: `${pasta}/casa`, TMPDIR: `${pasta}/tmp` }),
    iphone: { porta: 2222, identidade: '.ssh/id_ed25519', conhecidos: '.ssh/known_hosts_iphone', sudo: '.config/iphone-sudo' },
  };
}

const CLIS_DO_NPM = { npm: 'npm-cli.js', npx: 'npx-cli.js' };

function programaNoWindows(argv, node = process.execPath) {
  const cli = CLIS_DO_NPM[argv[0]];
  if (!cli) return argv;
  return [node, path.win32.join(path.win32.dirname(node), 'node_modules', 'npm', 'bin', cli), ...argv.slice(1)];
}

function rodarNoWindows(rodarProcesso, ambiente, argv, opcoes) {
  const [programa, ...args] = programaNoWindows(argv);
  return rodarProcesso(programa, args, { cwd: opcoes.cwd, env: { ...ambiente, ...opcoes.env }, entrada: opcoes.entrada, tempo: opcoes.tempo, cancelar: opcoes.cancelar });
}

function criarMaquinaWindows({ iniciar, rodarProcesso = rodar, espera = ESPERA_DA_TRAVA, margem = MARGEM_PARA_CONECTAR, ambiente = process.env, perfilDoUsuario = () => os.userInfo().homedir }) {
  let destravar = null;
  return {
    nome: 'windows',
    caminho: path.win32,
    pastaTemporaria: os.tmpdir(),
    executar: (argv, opcoes = {}) => rodarNoWindows(rodarProcesso, ambiente, argv, opcoes),
    home: async () => os.homedir(),
    baixar: async (remoto, local) => fs.copyFileSync(remoto, local),
    async travar() {
      destravar = await travarNaVps(iniciar, { espera, margem });
    },
    destravar() {
      if (destravar) destravar();
      destravar = null;
    },
    dadosDoDono: () => path.win32.join(perfilDoUsuario(), 'AppData', 'Roaming', 'nova_dsktp'),
    ambienteIsolado: pasta => ({ USERPROFILE: `${pasta}\\casa`, APPDATA: `${pasta}\\casa\\AppData\\Roaming`, LOCALAPPDATA: `${pasta}\\casa\\AppData\\Local`, TEMP: `${pasta}\\tmp`, TMP: `${pasta}\\tmp` }),
    iphone: { porta: 2223, identidade: '.ssh/id_ed25519_iphone8', conhecidos: '.ssh/known_hosts_iphone8', sudo: '.config/iphone8-sudo' },
    pacotes: criarPacotesNoWsl({ rodarProcesso }),
    ferramentasUsb: criarFerramentasUsb({ rodarProcesso }),
  };
}

function criarMaquina(plataforma, dependencias = {}) {
  if (plataforma === 'mac') return criarMaquinaMac({ iniciar: require('child_process').spawn, ...dependencias });
  if (plataforma === 'windows') return criarMaquinaWindows({ iniciar: require('child_process').spawn, ...dependencias });
  throw new Error(`plataforma desconhecida: ${plataforma} (use mac ou windows)`);
}

module.exports = { comandoRemoto, criarMaquina, programaNoWindows };
