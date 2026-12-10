'use strict';

const fs = require('fs');
const path = require('path');
const { ENDERECO_DO_IPHONE, ambienteDoIphoneAuto, chaveDoIphone, conhecidosDoIphone } = require('./casa');
const { COMANDO_DO_FFPROBE, lerEstado } = require('./leitores');
const { capturaDe } = require('./toques');

const PORTA_DO_IPHONE = '2222';
const ALVO = `mobile@${ENDERECO_DO_IPHONE}`;
const CAMINHO_NO_IPHONE = '/var/jb/usr/bin:/var/jb/usr/sbin:/var/jb/bin:/var/jb/sbin:/usr/bin:/bin:/usr/sbin:/sbin';
const ESTADO = '/var/tmp/obs-graph-bridge-status.json';
const PASTA_DA_MIDIA = '/var/mobile/Media/DCIM';
const INTERVALO_DO_VIGIA = 1500;
const INTERVALO_DA_PAGINA = 2000;
const PORTA_DA_PAGINA = 8765;
const MODELO = /^iPhone\d+,\d+$/;
const NENHUM_PROCESSO_FECHADO = 1;

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const aspas = texto => `'${String(texto).replace(/'/g, "'\\''")}'`;
const fimDaSaida = resposta => String(resposta.erro || resposta.saida).trim().split('\n').slice(-3).join(' | ');

function opcoesDoSsh(casa) {
  return ['-i', chaveDoIphone(casa), '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', `UserKnownHostsFile=${conhecidosDoIphone(casa)}`];
}

async function exigir(resposta, descricao) {
  if (resposta.codigo !== 0) throw new Error(`${descricao} saiu com ${resposta.codigo}: ${fimDaSaida(resposta)}`);
  return resposta.saida;
}

function criarAparelho({ executar, casa, pasta, pastaDoIphoneAuto, pastaDasFerramentas, toques, senhaDoSudo, arquivoDaPagina }) {
  const opcoes = opcoesDoSsh(casa);
  const vigia = { modelo: null, amostras: null, laco: null };
  const ssh = comando => executar('ssh', ['-p', PORTA_DO_IPHONE, ...opcoes, ALVO, `PATH=${CAMINHO_NO_IPHONE} ${comando}`]);
  const copiar = (origem, destino) => executar('scp', ['-P', PORTA_DO_IPHONE, ...opcoes, origem, destino]);

  const ambienteDoToque = () => {
    const captura = capturaDe(toques, vigia.modelo);
    const base = ambienteDoIphoneAuto(casa);
    return captura ? { ...base, IPHONE_SHOT_LARGURA: String(captura[0]), IPHONE_SHOT_ALTURA: String(captura[1]) } : base;
  };
  const ferramenta = (...args) => executar('bash', [path.join(pastaDoIphoneAuto, 'iphone.sh'), ...args], { env: ambienteDoToque() });

  async function amostrar() {
    const resposta = await ssh(`cat ${ESTADO}`);
    return resposta.codigo === 0 ? lerEstado(resposta.saida) : null;
  }

  async function listarMidia() {
    const saida = await exigir(await ssh(`ls ${PASTA_DA_MIDIA}/*APPLE`), 'ls DCIM');
    return saida.split('\n').map(linha => linha.trim()).filter(linha => linha && !linha.endsWith(':'));
  }

  async function trazerMidiaNova(antes, padrao) {
    const nova = (await listarMidia()).filter(nome => !antes.includes(nome) && padrao.test(nome)).sort().at(-1);
    if (!nova) return null;
    const caminho = (await exigir(await ssh(`ls ${PASTA_DA_MIDIA}/*APPLE/${nova}`), 'ls da mídia nova')).trim().split('\n').at(-1);
    const local = path.join(pasta, nova);
    await exigir(await copiar(`${ALVO}:${caminho}`, local), `scp ${nova}`);
    return local;
  }

  const lerResultadoDaPagina = () => (fs.existsSync(arquivoDaPagina) ? fs.readFileSync(arquivoDaPagina, 'utf8') : '');

  return {
    async modelo() {
      vigia.modelo = (await exigir(await ssh('sysctl -n hw.machine'), 'sysctl hw.machine')).trim();
      if (!MODELO.test(vigia.modelo)) throw new Error(`modelo do aparelho não reconhecido: ${vigia.modelo}`);
      return vigia.modelo;
    },
    noIphone: async comando => exigir(await ssh(comando), comando),
    comoRoot: async comando => exigir(await executar('ssh', ['-p', PORTA_DO_IPHONE, ...opcoes, ALVO, `PATH=${CAMINHO_NO_IPHONE} /var/jb/usr/bin/sudo -S -p '' ${comando}`], { entrada: senhaDoSudo() }), `sudo ${comando}`),
    para: async (local, remoto) => exigir(await copiar(local, `${ALVO}:${remoto}`), `scp ${path.basename(local)}`),
    de: async (remoto, local) => exigir(await copiar(`${ALVO}:${remoto}`, local), `scp ${path.basename(remoto)}`),
    async fechar(processo) {
      const resposta = await ssh(`killall ${aspas(processo)}`);
      if (resposta.codigo !== NENHUM_PROCESSO_FECHADO) await exigir(resposta, `killall ${processo}`);
    },
    abrir: async bundle => exigir(await ferramenta('abrir', bundle), `iphone.sh abrir ${bundle}`),
    tocar: async (x, y) => exigir(await ferramenta('tap', String(x), String(y)), `iphone.sh tap ${x} ${y}`),
    capturar: async arquivo => exigir(await ferramenta('shot', arquivo), 'iphone.sh shot'),
    esperar,
    comecarAAmostrar(amostras) {
      vigia.amostras = amostras;
      vigia.laco = (async () => {
        while (vigia.amostras === amostras) {
          const leitura = await amostrar();
          if (leitura && vigia.amostras === amostras) amostras.push(leitura);
          await esperar(INTERVALO_DO_VIGIA);
        }
      })();
    },
    async pararDeAmostrar() {
      const amostras = vigia.amostras;
      if (!amostras) return;
      const leitura = await amostrar();
      if (leitura) amostras.push(leitura);
      vigia.amostras = null;
      await vigia.laco;
    },
    listarMidia,
    trazerMidiaNova,
    lerExif: async arquivo => exigir(await executar('swift', [path.join(pastaDasFerramentas, 'ler-exif.swift'), arquivo]), 'ler-exif.swift'),
    lerFfprobe: async arquivo => exigir(await executar('ffprobe', [...COMANDO_DO_FFPROBE, arquivo]), 'ffprobe'),
    async abrirPagina(consulta) {
      fs.writeFileSync(arquivoDaPagina, '');
      return exigir(await ssh(`uiopen ${aspas(`http://localhost:${PORTA_DA_PAGINA}/pagina-de-prova.html?${consulta}`)}`), 'uiopen da página');
    },
    async aguardarPagina(limite) {
      const fim = Date.now() + limite;
      while (Date.now() < fim && !lerResultadoDaPagina().trim()) await esperar(INTERVALO_DA_PAGINA);
      return lerResultadoDaPagina();
    },
  };
}

function iniciarAPagina({ iniciar, casa, pastaDasFerramentas, arquivoDaPagina }) {
  const porta = String(PORTA_DA_PAGINA);
  const servidor = iniciar('python3', ['-I', path.join(pastaDasFerramentas, 'servidor-da-pagina.py'), pastaDasFerramentas, porta, arquivoDaPagina], { stdio: 'ignore' });
  const tunel = iniciar('ssh', ['-p', PORTA_DO_IPHONE, ...opcoesDoSsh(casa), '-N', '-R', `${porta}:127.0.0.1:${porta}`, ALVO], { stdio: 'ignore' });
  return () => {
    servidor.kill();
    tunel.kill();
  };
}

module.exports = { criarAparelho, iniciarAPagina };
