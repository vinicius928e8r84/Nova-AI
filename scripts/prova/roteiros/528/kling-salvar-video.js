'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const falhas = [];

const conferir = (nome, ok, detalhe) => {
  console.log(`${ok ? 'OK' : 'FALHOU'} | ${nome} | ${detalhe}`);
  if (!ok) falhas.push(nome);
};

function carregarOCanalDeSalvar(pastaDeDownloads, mostradas) {
  const canais = new Map();
  const substitutos = {
    electron: {
      app: { getPath: () => pastaDeDownloads },
      ipcMain: { handle: (canal, funcao) => canais.set(canal, funcao) },
      shell: { showItemInFolder: (arquivo) => mostradas.push(arquivo) },
    },
    './services/kling-video-service': class {},
  };
  const carregarOriginal = Module._load;
  Module._load = function carregar(pedido, ...resto) {
    return pedido in substitutos ? substitutos[pedido] : carregarOriginal.call(this, pedido, ...resto);
  };
  try {
    require('../../../../app/electron/main.youtube').registrarYoutube();
  } finally {
    Module._load = carregarOriginal;
  }
  return canais.get('kling:save-video');
}

const comBarrasNormais = (caminho) => caminho.replace(/\\/g, '/');
const comoUrlDeArquivo = (caminho) => `file:///${comBarrasNormais(caminho)}`;
const comoAInterfaceManda = (caminho) => comoUrlDeArquivo(caminho).replace(/^file:\/*/, '/');

async function provar(raiz) {
  const downloads = path.join(raiz, 'downloads');
  fs.mkdirSync(downloads);
  const origem = path.join(raiz, 'video-de-teste.mp4');
  const conteudo = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
  fs.writeFileSync(origem, conteudo);
  const mostradas = [];
  const salvar = carregarOCanalDeSalvar(downloads, mostradas);
  conferir('a prova roda numa unidade do Windows', /^[A-Za-z]:\\/.test(origem), origem);

  const casos = [
    ['/C:/ (a forma que a interface manda)', comoAInterfaceManda(origem), 'video-de-teste.mp4'],
    ['/C:\\ (a barra da interface com a barra invertida)', `/${origem}`, 'video-de-teste-2.mp4'],
    ['caminho puro da unidade', origem, 'video-de-teste-3.mp4'],
    ['file:///C:/ (a forma de URL)', comoUrlDeArquivo(origem), 'video-de-teste-4.mp4'],
    ['file://C:\\ (a barra invertida depois de file:)', `file://${origem}`, 'video-de-teste-5.mp4'],
  ];
  for (const [nome, entrada, esperado] of casos) {
    const resposta = await salvar({}, { sourcePath: entrada });
    const destino = path.join(downloads, esperado);
    const igual = resposta.success === true && resposta.path === destino && fs.existsSync(destino) && fs.readFileSync(destino).equals(conteudo);
    conferir(`kling:save-video salva de ${nome}`, igual, JSON.stringify(resposta));
  }
  const esperadas = casos.map(([, , nome]) => path.join(downloads, nome));
  conferir('o app mostra cada arquivo salvo na pasta', JSON.stringify(mostradas) === JSON.stringify(esperadas), JSON.stringify(mostradas));
  const ausente = await salvar({}, { sourcePath: comoAInterfaceManda(path.join(raiz, 'nao-existe.mp4')) });
  conferir('origem que não existe continua recusada', ausente.success === false, JSON.stringify(ausente));
}

async function main() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-528-'));
  try {
    await provar(raiz);
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
    conferir('a pasta temporária foi apagada', !fs.existsSync(raiz), raiz);
  }
  process.exit(falhas.length ? 1 : 0);
}

main().catch((erro) => {
  console.log(`FALHOU | a prova não terminou | ${erro.message}`);
  process.exit(1);
});
