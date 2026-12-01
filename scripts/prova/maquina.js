'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { aspas, rodar } = require('./processo');

const NOME_DE_VARIAVEL = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SERVIDOR_DO_MAC = 'fm-mac';
const TRAVA_DO_MAC = '/tmp/fm-mac.lock';
const ESPERA_DA_TRAVA = 3600;

function comandoRemoto(argv, { cwd, env = {} }) {
  const atribuicoes = Object.entries(env).map(([nome, valor]) => {
    if (!NOME_DE_VARIAVEL.test(nome)) throw new Error(`nome de variável inválido: ${nome}`);
    return `${nome}=${aspas(valor)}`;
  });
  const entrar = cwd ? `cd ${aspas(cwd)} && ` : '';
  return `export PATH=/opt/homebrew/bin:$PATH; ${entrar}${['env', ...atribuicoes, ...argv.map(aspas)].join(' ')}`;
}

function travarNoMac(executarRemoto, espera) {
  const filho = executarRemoto(`lockf -t ${espera} ${TRAVA_DO_MAC} sh -c 'echo TRAVADO; cat >/dev/null'`);
  return new Promise((resolve, reject) => {
    let lido = '';
    filho.stdout.on('data', pedaco => {
      lido += pedaco;
      if (lido.includes('TRAVADO')) resolve(() => filho.stdin.end());
    });
    filho.on('close', codigo => reject(new Error(`o lock ${TRAVA_DO_MAC} do Mac não foi obtido em ${espera}s (saída ${codigo})`)));
  });
}

function criarMaquinaMac({ iniciar, rodarProcesso = rodar, espera = ESPERA_DA_TRAVA }) {
  let destravar = null;
  const executar = (argv, opcoes = {}) => rodarProcesso('ssh', [SERVIDOR_DO_MAC, comandoRemoto(argv, opcoes)], { entrada: opcoes.entrada, tempo: opcoes.tempo });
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
      destravar = await travarNoMac(comando => iniciar('ssh', [SERVIDOR_DO_MAC, comando]), espera);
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

function travarNoPc(arquivo, espera) {
  const limite = Date.now() + espera * 1000;
  for (;;) {
    try {
      return fs.openSync(arquivo, 'wx');
    } catch (erro) {
      if (erro.code !== 'EEXIST' || Date.now() > limite) throw erro;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
    }
  }
}

const CLIS_DO_NPM = { npm: 'npm-cli.js', npx: 'npx-cli.js' };

function programaNoWindows(argv, node = process.execPath) {
  const cli = CLIS_DO_NPM[argv[0]];
  if (!cli) return argv;
  return [node, path.win32.join(path.win32.dirname(node), 'node_modules', 'npm', 'bin', cli), ...argv.slice(1)];
}

function rodarNoWindows(rodarProcesso, ambiente, argv, opcoes) {
  const [programa, ...args] = programaNoWindows(argv);
  return rodarProcesso(programa, args, { cwd: opcoes.cwd, env: { ...ambiente, ...opcoes.env }, entrada: opcoes.entrada, tempo: opcoes.tempo });
}

function criarMaquinaWindows({ rodarProcesso = rodar, espera = ESPERA_DA_TRAVA, ambiente = process.env, perfilDoUsuario = () => os.userInfo().homedir }) {
  const arquivoDaTrava = path.join(os.tmpdir(), 'iphone8-pc.lock');
  let descritor = null;
  return {
    nome: 'windows',
    caminho: path.win32,
    pastaTemporaria: os.tmpdir(),
    executar: (argv, opcoes = {}) => rodarNoWindows(rodarProcesso, ambiente, argv, opcoes),
    home: async () => os.homedir(),
    baixar: async (remoto, local) => fs.copyFileSync(remoto, local),
    async travar() {
      descritor = travarNoPc(arquivoDaTrava, espera);
    },
    destravar() {
      if (descritor === null) return;
      fs.closeSync(descritor);
      fs.rmSync(arquivoDaTrava, { force: true });
      descritor = null;
    },
    dadosDoDono: () => path.win32.join(perfilDoUsuario(), 'AppData', 'Roaming', 'nova_dsktp'),
    ambienteIsolado: pasta => ({ USERPROFILE: `${pasta}\\casa`, APPDATA: `${pasta}\\casa\\AppData\\Roaming`, LOCALAPPDATA: `${pasta}\\casa\\AppData\\Local`, TEMP: `${pasta}\\tmp`, TMP: `${pasta}\\tmp` }),
    iphone: { porta: 2223, identidade: '.ssh/id_ed25519_iphone8', conhecidos: '.ssh/known_hosts_iphone8', sudo: '.config/iphone8-sudo' },
  };
}

function criarMaquina(plataforma, dependencias = {}) {
  if (plataforma === 'mac') return criarMaquinaMac({ iniciar: require('child_process').spawn, ...dependencias });
  if (plataforma === 'windows') return criarMaquinaWindows(dependencias);
  throw new Error(`plataforma desconhecida: ${plataforma} (use mac ou windows)`);
}

module.exports = { comandoRemoto, criarMaquina, programaNoWindows };
