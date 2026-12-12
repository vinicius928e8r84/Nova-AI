'use strict';

const { execFileSync, spawn } = require('child_process');
const { criarMedidor } = require('./imperfeicao');

const QUADROS_PADRAO = 300;
const APOIOS = ['mao', 'suporte'];
const CANAIS_RGB = 3;

const LEITURAS = { apoio: String, quadros: Number, ffmpeg: String, ffprobe: String };
const USO = 'uso: node scripts/medicao/imperfeicao-do-video.js <video.mov> [--apoio mao|suporte] [--quadros 300]';

function lerOpcao(opcoes, nome, valor) {
  if (!LEITURAS[nome]) throw new Error(`opção desconhecida: --${nome}`);
  if (valor === undefined) throw new Error(`--${nome} pede um valor`);
  opcoes[nome] = LEITURAS[nome](valor);
}

function conferirAsOpcoes(opcoes) {
  const problemas = [
    [!opcoes.arquivo, USO],
    [!APOIOS.includes(opcoes.apoio), `--apoio é ${APOIOS.join(' ou ')}`],
    [!Number.isInteger(opcoes.quadros) || opcoes.quadros < 2, '--quadros pede um inteiro de 2 para cima'],
  ];
  const primeiro = problemas.find(([falhou]) => falhou);
  if (primeiro) throw new Error(primeiro[1]);
  return opcoes;
}

function lerArgumentos(argv) {
  const opcoes = { arquivo: null, apoio: 'suporte', quadros: QUADROS_PADRAO, ffmpeg: process.env.NOVA_FFMPEG || 'ffmpeg', ffprobe: process.env.NOVA_FFPROBE || 'ffprobe' };
  for (let posicao = 0; posicao < argv.length; posicao++) {
    const atual = argv[posicao];
    if (atual.startsWith('--')) lerOpcao(opcoes, atual.slice(2), argv[++posicao]);
    else opcoes.arquivo = atual;
  }
  return conferirAsOpcoes(opcoes);
}

function tamanhoExibido(ffprobe, arquivo) {
  const saida = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation', '-of', 'json', arquivo]).toString());
  const fluxo = saida.streams[0];
  const rotacao = Math.abs(Number(((fluxo.side_data_list || []).find((dado) => 'rotation' in dado) || {}).rotation || 0)) % 180;
  return rotacao === 90 ? { largura: fluxo.height, altura: fluxo.width } : { largura: fluxo.width, altura: fluxo.height };
}

function medirOVideo({ arquivo, apoio, quadros, ffmpeg, ffprobe }) {
  const { largura, altura } = tamanhoExibido(ffprobe, arquivo);
  const tamanhoDoQuadro = largura * altura * CANAIS_RGB;
  const medidor = criarMedidor();
  const processo = spawn(ffmpeg, ['-v', 'error', '-i', arquivo, '-frames:v', String(quadros), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let pendente = Buffer.alloc(0), erro = '';
  processo.stderr.on('data', (parte) => { erro += parte; });
  processo.stdout.on('data', (parte) => {
    pendente = Buffer.concat([pendente, parte]);
    while (pendente.length >= tamanhoDoQuadro) {
      medidor.adicionar({ largura, altura, canais: CANAIS_RGB, dados: Uint8Array.from(pendente.subarray(0, tamanhoDoQuadro)) });
      pendente = pendente.subarray(tamanhoDoQuadro);
    }
  });
  return new Promise((resolver, rejeitar) => {
    processo.on('error', rejeitar);
    processo.on('close', (codigo) => (codigo === 0 ? resolver(medidor.resumo(apoio)) : rejeitar(new Error(`o ffmpeg saiu com ${codigo}: ${erro.trim()}`))));
  });
}

function pontoDaTabela(resumo) {
  return {
    apoio: resumo.apoio,
    luz: resumo.luz,
    tremorEmPixelsA1080: Number(resumo.tremorEmPixels.maximo.toFixed(2)),
    ruidoPorCanalEm255: resumo.ruido.map((valor) => Number(valor.toFixed(2))),
    exposicao: Number(resumo.exposicao.maximo.toFixed(4)),
  };
}

if (require.main === module) {
  Promise.resolve().then(() => medirOVideo(lerArgumentos(process.argv.slice(2)))).then((resumo) => {
    console.log(JSON.stringify({ resumo, pontoDaTabela: pontoDaTabela(resumo) }, null, 2));
  }, (erro) => {
    console.error(erro.message);
    process.exit(1);
  });
}

module.exports = { lerArgumentos, medirOVideo, pontoDaTabela, tamanhoExibido };
