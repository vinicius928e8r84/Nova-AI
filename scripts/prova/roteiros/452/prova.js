'use strict';

const http = require('http');
const path = require('path');

const RAIZ = process.env.NOVA_LOTE_RAIZ || path.resolve(__dirname, '..', '..', '..', '..');
const { UsbMedia } = require(path.join(RAIZ, 'app', 'electron', 'services', 'cam-live-iphone-midia'));
const medicao = require(path.join(RAIZ, 'scripts', 'medicao', 'imperfeicao'));

const QUADROS_POR_CENA = 45;
const QUADROS_SEM_CAMERA = 2;
const CONSULTA_DA_PONTE = 'proporcao=1080x1920&camera=traseira';
const RECORTE_DO_CENTRO = { x: 412, y: 832, lado: 256 };
const RETALHO_PLANO = { x: 96, y: 96, lado: 160 };
const FOLGA_DO_TREMOR_EM_PIXELS = 0.2;
const FOLGA_DO_GRAO = 1.1;
const RUIDO_DO_ARREDONDAMENTO = 1 / 12;
const UM_NIVEL_DE_8_BITS = 1;
const FRACAO_MINIMA_DO_LIMITE = 0.25;
const CENAS = [
  { nome: 'luz boa, na mão', cena: { fundo: 128, base: 128, amplitude: 110 }, apoio: 'mao', exigeTremor: true, exigeExposicao: true },
  { nome: 'pouca luz, no suporte', cena: { fundo: 18, base: 60, amplitude: 100 }, apoio: 'suporte', exigeGrao: true },
  { nome: 'sem a imperfeição da sessão', cena: { fundo: 128, base: 128, amplitude: 110 }, apoio: null },
];

function pedir(porta, caminho) {
  return new Promise((resolver, rejeitar) => {
    http.get({ host: '127.0.0.1', port: porta, path: caminho }, (resposta) => {
      const partes = [];
      resposta.on('data', (parte) => partes.push(parte));
      resposta.on('end', () => resolver(Buffer.concat(partes)));
    }).on('error', rejeitar);
  });
}

const quadroDoRecorte = (texto, lado) => ({ largura: lado, altura: lado, canais: 4, dados: Buffer.from(texto, 'base64') });

async function medirOQuadro(pagina, jpeg, fonte) {
  const [centro, plano] = await pagina('recortes', jpeg, [RECORTE_DO_CENTRO, RETALHO_PLANO]);
  const quadroDoCentro = quadroDoRecorte(centro, RECORTE_DO_CENTRO.lado), quadroPlano = quadroDoRecorte(plano, RETALHO_PLANO.lado);
  const par = { referencia: medicao.lumaDe(fonte.centro), movido: medicao.lumaDe(quadroDoCentro), largura: RECORTE_DO_CENTRO.lado, altura: RECORTE_DO_CENTRO.lado };
  const regiao = { x: 0, y: 0, lado: RETALHO_PLANO.lado };
  return {
    deslocamento: medicao.deslocamento(par),
    grao: medicao.desvioNaRegiao(quadroPlano, regiao),
    exposicao: medicao.mediaNaRegiao(quadroPlano, regiao) / medicao.mediaNaRegiao(fonte.plano, regiao) - 1,
  };
}

async function servirPelaPonte(media, porta, jpeg) {
  const resposta = media.frame(Buffer.from(jpeg, 'base64'));
  const servido = await pedir(porta, `${media.framePath}?${CONSULTA_DA_PONTE}`);
  return { camera: resposta.camera || null, servido: servido.toString('base64') };
}

async function rodarACena(pagina, media, porta, { cena, apoio }) {
  const { jpegDaFonte, luminancia } = await pagina('prepararACena', cena);
  const [centro, plano] = await pagina('recortes', jpegDaFonte, [RECORTE_DO_CENTRO, RETALHO_PLANO]);
  const fonte = { centro: quadroDoRecorte(centro, RECORTE_DO_CENTRO.lado), plano: quadroDoRecorte(plano, RETALHO_PLANO.lado) };
  const semente = 452, quadros = [];
  let camera = null;
  for (let indice = 0; indice < QUADROS_POR_CENA; indice++) {
    const parametros = apoio ? { semente, camera, apoio } : null;
    const { jpeg } = await pagina('proximoQuadro', parametros);
    const servido = await servirPelaPonte(media, porta, jpeg);
    quadros.push({ camera, igualAFonte: servido.servido === jpegDaFonte, ...(camera && apoio ? await medirOQuadro(pagina, servido.servido, fonte) : {}) });
    camera = servido.camera;
  }
  const limites = apoio ? await pagina('limites', { camera: 'traseira', apoio }, luminancia) : null;
  return { quadros, limites, luminancia };
}

const maiorAbsoluto = (valores) => valores.reduce((maior, valor) => Math.max(maior, Math.abs(valor)), 0);
const comCasas = (valor, casas = 2) => Number(valor).toFixed(casas);
const tetoDoGrao = (limite) => Math.sqrt((limite * 255) ** 2 + RUIDO_DO_ARREDONDAMENTO) * FOLGA_DO_GRAO;

function conferirOTremor(conferir, { definicao: { nome, exigeTremor }, medidos, limites }) {
  const maior = maiorAbsoluto(medidos.flatMap(({ deslocamento }) => [deslocamento.dx, deslocamento.dy]));
  const teto = limites.tremor + FOLGA_DO_TREMOR_EM_PIXELS;
  conferir(`${nome}: o tremor do quadro servido não passa de ${comCasas(limites.tremor)} px (mais ${FOLGA_DO_TREMOR_EM_PIXELS} px de erro da medida)`, maior <= teto, `maior deslocamento ${comCasas(maior, 3)} px em ${medidos.length} quadros`);
  if (exigeTremor) conferir(`${nome}: o quadro servido treme`, maior >= limites.tremor * FRACAO_MINIMA_DO_LIMITE, `maior deslocamento ${comCasas(maior, 3)} px`);
}

function conferirOGrao(conferir, { definicao: { nome, exigeGrao }, medidos, limites }) {
  const maiores = [0, 1, 2].map((canal) => Math.max(...medidos.map(({ grao }) => grao[canal])));
  const tetos = limites.ruido.map(tetoDoGrao);
  const detalhe = `desvio por canal ${maiores.map((valor) => comCasas(valor)).join('/')} de 255, limite ${limites.ruido.map((valor) => comCasas(valor * 255)).join('/')}`;
  conferir(`${nome}: o grão de cada canal fica dentro do limite (mais 10 % e o arredondamento de 8 bits)`, maiores.every((valor, canal) => valor <= tetos[canal]), detalhe);
  if (exigeGrao) conferir(`${nome}: o quadro servido tem grão em cada canal`, maiores.every((valor, canal) => valor >= limites.ruido[canal] * 255 * FRACAO_MINIMA_DO_LIMITE), detalhe);
}

function conferirAExposicao(conferir, { definicao: { nome, cena }, medidos, limites }) {
  const fonteMedia = cena.fundo;
  const maior = maiorAbsoluto(medidos.map(({ exposicao }) => exposicao));
  const teto = limites.exposicao + UM_NIVEL_DE_8_BITS / fonteMedia;
  conferir(`${nome}: a exposição varia sem passar de ${comCasas(limites.exposicao * 100, 1)} % (mais um nível de 8 bits, ${comCasas(100 * UM_NIVEL_DE_8_BITS / fonteMedia)} % neste fundo)`, maior <= teto && maior >= limites.exposicao * FRACAO_MINIMA_DO_LIMITE, `maior variação ${comCasas(maior * 100, 2)} %`);
}

function conferirACena(conferir, definicao, { quadros, limites }) {
  const { nome, apoio } = definicao;
  const semCamera = quadros.filter(({ camera }) => !camera);
  if (!apoio) return conferir(`${nome}: todo quadro servido é byte a byte o JPEG da fonte`, quadros.every(({ igualAFonte }) => igualAFonte), `${quadros.filter(({ igualAFonte }) => igualAFonte).length} de ${quadros.length} iguais`);
  conferir(`${nome}: antes de a ponte dizer a câmera o quadro servido é byte a byte o da fonte`, semCamera.length === QUADROS_SEM_CAMERA && semCamera.every(({ igualAFonte }) => igualAFonte), `${semCamera.length} quadro(s) sem câmera`);
  const medidos = quadros.filter(({ camera }) => camera);
  conferir(`${nome}: com a câmera traseira dita, nenhum quadro servido é igual ao da fonte`, medidos.length > 0 && medidos.every(({ igualAFonte }) => !igualAFonte), `${medidos.length} quadro(s) com câmera`);
  const cenaMedida = { definicao, medidos, limites };
  conferirOTremor(conferir, cenaMedida);
  conferirOGrao(conferir, cenaMedida);
  if (definicao.exigeExposicao) conferirAExposicao(conferir, cenaMedida);
  return undefined;
}

async function provarACena(pagina, conferir, definicao) {
  const media = new UsbMedia();
  const porta = await media.listen();
  try {
    conferirACena(conferir, definicao, await rodarACena(pagina, media, porta, definicao));
  } finally {
    await media.close();
  }
}

async function provar(pagina, conferir) {
  for (const definicao of CENAS) await provarACena(pagina, conferir, definicao);
}

module.exports = { provar, CENAS, tetoDoGrao };
