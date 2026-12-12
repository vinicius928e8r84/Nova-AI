'use strict';

const BUNDLES = {
  inicio: 'com.apple.springboard',
  camera: 'com.apple.camera',
  safari: 'com.apple.mobilesafari',
  instagram: 'com.burbn.instagram',
  tiktok: 'com.zhiliaoapp.musically',
  whatsapp: 'net.whatsapp.WhatsApp',
};

const PROCESSOS_FECHADOS_ANTES_DE_ABRIR = {
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
};

const APPS = ['camera', 'safari', 'instagram', 'tiktok', 'whatsapp'];

const abrir = app => ({ abrir: BUNDLES[app] });
const fecharEAbrir = app => [{ fechar: PROCESSOS_FECHADOS_ANTES_DE_ABRIR[app] }, esperar(1000), abrir(app)];
const voltarAoInicio = () => ({ abrir: BUNDLES.inicio });
const esperar = ms => ({ esperar: ms });
const tocar = (toque, extras = {}) => ({ toque, ...extras });

const ABRIR_E_FECHAR_A_CAMERA = [1, 2, 3].flatMap(() => [abrir('camera'), esperar(6000), voltarAoInicio(), esperar(2000)]);

const passosDaPaginaDoSafari = ({ vezes, aberta, fechada }) => [
  { pagina: { consulta: `modo=ciclos&vezes=${vezes}&aberta=${aberta}&fechada=${fechada}`, vezes } },
  esperar(4000),
  tocar('safari.permitirCamera'),
  { aguardarPagina: vezes * (aberta + fechada) + 30000 },
  voltarAoInicio(),
];

const abrirAPelaCameraDoApp = (app, toque) => [...(PROCESSOS_FECHADOS_ANTES_DE_ABRIR[app] ? fecharEAbrir(app) : [abrir(app)]), esperar(5000), tocar(toque), esperar(8000), voltarAoInicio(), esperar(2000)];

const ABRIR_A_CAMERA_DO_INSTAGRAM = [...fecharEAbrir('instagram'), esperar(5000), tocar('instagram.abrirCamera'), esperar(3000), tocar('instagram.cameraDaHistoria'), esperar(8000), voltarAoInicio(), esperar(2000)];

const CENARIOS = [
  { id: 'camera-abrir-e-fechar', app: 'camera', passos: ABRIR_E_FECHAR_A_CAMERA },
  {
    id: 'camera-foto-traseira',
    app: 'camera',
    coleta: { foto: 'traseira' },
    passos: [abrir('camera'), esperar(3000), tocar('camera.modoFoto'), esperar(1000), tocar('camera.obturador'), esperar(4000), voltarAoInicio(), esperar(1000)],
  },
  {
    id: 'camera-foto-frontal',
    app: 'camera',
    coleta: { foto: 'frontal' },
    passos: [abrir('camera'), esperar(3000), tocar('camera.modoFoto'), tocar('camera.trocarCamera'), esperar(2000), tocar('camera.obturador'), esperar(4000), tocar('camera.trocarCamera'), esperar(1000), voltarAoInicio(), esperar(1000)],
  },
  {
    id: 'camera-video-traseiro',
    app: 'camera',
    coleta: { video: true },
    passos: [abrir('camera'), esperar(3000), tocar('camera.modoVideo'), esperar(1500), tocar('camera.obturador'), esperar(12000), tocar('camera.obturador'), esperar(4000), tocar('camera.modoFotoNoVideo'), voltarAoInicio(), esperar(1000)],
  },
  {
    id: 'safari-aberturas-espacadas',
    app: 'safari',
    passos: passosDaPaginaDoSafari({ vezes: 6, aberta: 3000, fechada: 10000 }),
  },
  {
    id: 'safari-aberturas-rapidas',
    app: 'safari',
    passos: passosDaPaginaDoSafari({ vezes: 10, aberta: 3000, fechada: 3000 }),
  },
  { id: 'instagram-abrir-a-camera', app: 'instagram', passos: ABRIR_A_CAMERA_DO_INSTAGRAM },
  { id: 'tiktok-abrir-a-camera', app: 'tiktok', passos: abrirAPelaCameraDoApp('tiktok', 'tiktok.botaoMais') },
  { id: 'whatsapp-abrir-a-camera', app: 'whatsapp', passos: abrirAPelaCameraDoApp('whatsapp', 'whatsapp.abrirCamera') },
];

const toquesObrigatorios = cenario => cenario.passos.filter(passo => passo.toque).map(passo => passo.toque);

const cenariosDos = apps => CENARIOS.filter(cenario => !apps.length || apps.includes(cenario.app));

module.exports = { APPS, BUNDLES, CENARIOS, PROCESSOS_FECHADOS_ANTES_DE_ABRIR, cenariosDos, toquesObrigatorios };
