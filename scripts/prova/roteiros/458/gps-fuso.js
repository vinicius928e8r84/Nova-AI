'use strict';

const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const servicos = path.join(raiz, 'app', 'electron', 'services');
const BUNDLE = path.join(raiz, 'app', 'dist', 'assets', 'index-Dun7lr2S.js');
const { gpsTool } = require(path.join(servicos, 'tool-paths'));
const { executarNoIphone, lerFusoDoIphone } = require(path.join(servicos, 'iphone-comando'));
const { aplicarFusoNoIphone, reverterFusoDoIphone } = require(path.join(servicos, 'iphone-fuso'));
const gps = require(path.join(servicos, 'celular-gps'));

const PONTOS_DE_TESTE = [
  { nome: 'Europe/Lisbon', latitude: 38.72, longitude: -9.14 },
  { nome: 'Asia/Tokyo', latitude: 35.68, longitude: 139.69 },
];
const PAIS_DA_SAIDA_DE_TESTE = 'BR';
const INICIO_DO_PARAR = 'pPararComAviso=async()=>{';
const FIM_DO_PARAR = ',Ul=async()=>{';
const VARIAVEL_DA_FERRAMENTA = { idevicesetlocation: 'NOVA_IDEVICESETLOCATION', pymobiledevice3: 'NOVA_PYMOBILEDEVICE3' };

const naoDeu = (oQue, motivo) => console.log(`NÃO DEU | ${oQue} | ${motivo}`);

function ferramentaDoAparelho(nome) {
  const variavel = VARIAVEL_DA_FERRAMENTA[nome];
  const caminho = process.env[variavel] || gpsTool(nome);
  if (!caminho) throw new Error(`o ${nome} não foi achado (defina ${variavel})`);
  return caminho;
}

function udidDoIphone() {
  const udid = process.env.NOVA_PROVA_UDID || String(execFileSync('idevice_id', ['-l'], { encoding: 'utf8' })).split(/\s+/).find(Boolean);
  if (!udid) throw new Error('nenhum iPhone ligado por USB (ou defina NOVA_PROVA_UDID)');
  return udid;
}

function servicoDaProva() {
  const idevicesetlocation = ferramentaDoAparelho('idevicesetlocation');
  const pymobiledevice3 = ferramentaDoAparelho('pymobiledevice3');
  const servico = {
    baseDir: fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'prova-gps-fuso-')),
    fusosPedidos: [],
    reversoesPedidas: 0,
    iosSsh: executarNoIphone,
    iosDeviceTimeZone: () => lerFusoDoIphone(servico),
    iosApplyLocale: (id, fuso) => { servico.fusosPedidos.push(fuso); return aplicarFusoNoIphone(servico, id, fuso); },
    iosRevertLocale: (id) => { servico.reversoesPedidas += 1; return reverterFusoDoIphone(servico, id); },
    idevicesetlocationPath: () => idevicesetlocation,
    pymobiledevice3Path: () => pymobiledevice3,
    mountDeveloperImage: (id) => gps.montarImagemDeDesenvolvedor(servico, id),
    runIdevicesetlocation: (id, args, tempo) => gps.rodarIdevicesetlocation(servico, id, args, tempo),
    iosSetLocation: async (id, latitude, longitude, pais) => gps.acrescentarAvisoDePais(await gps.aplicarGpsNoIphone(servico, id, latitude, longitude), { latitude, longitude }, pais),
    iosStopLocation: (id) => gps.removerGpsDoIphone(servico, id),
    setSpoofLocation: (id, latitude, longitude, paisDaSaida) => gps.definirLocalizacaoFalsa(servico, id, { latitude, longitude, paisDaSaida }),
    stopFakeGPS: (id) => gps.pararLocalizacaoFalsa(servico, id),
  };
  return servico;
}

function registrarOsCanaisDoApp(servico) {
  const canais = {};
  const eletron = { app: { physicalMobileService: servico, getPath: () => servico.baseDir }, ipcMain: { handle: (canal, funcao) => { canais[canal] = funcao; }, on: () => {} }, dialog: {}, shell: {}, systemPreferences: {} };
  const carregarOriginal = Module._load;
  Module._load = function (pedido, ...resto) { return pedido === 'electron' ? eletron : carregarOriginal.call(this, pedido, ...resto); };
  try {
    require(path.join(raiz, 'app', 'electron', 'main.celular')).registrarCelular({});
  } finally {
    Module._load = carregarOriginal;
  }
  return canais;
}

function pararDaTela(canais) {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  const corpo = bundle.slice(bundle.indexOf(INICIO_DO_PARAR), bundle.indexOf(FIM_DO_PARAR));
  const registro = { canais: [], mensagens: [] };
  const SI = { invoke: async (canal, argumentos) => { registro.canais.push(canal); return canais[canal](null, argumentos); } };
  const montar = new Function('W', 'SI', 'M', 'kI', 'VI', `const ${corpo};return pPararComAviso`);
  return { registro, parar: (deviceId) => montar(deviceId, SI, () => {}, (mensagem) => registro.mensagens.push(mensagem), () => {})() };
}

const pontoEmOutroFuso = (fusoAntes) => PONTOS_DE_TESTE.find((ponto) => ponto.nome !== fusoAntes);

const pedidosAoAjudante = (servico) => servico.fusosPedidos.length + servico.reversoesPedidas;

async function conferirOParar(servico, canais, deviceId, fusoAntes) {
  const pedidosAntes = pedidosAoAjudante(servico);
  const { registro, parar } = pararDaTela(canais);
  await parar(deviceId);
  const fusoDepois = await servico.iosDeviceTimeZone();
  console.log(`Parar da tela: canais ${JSON.stringify(registro.canais)}; mensagem: ${registro.mensagens.at(-1)}; fuso depois: ${fusoDepois}`);
  if (JSON.stringify(registro.canais) !== JSON.stringify(['spoofer:stop-gps'])) {
    throw new Error(`o Parar chamou ${registro.canais.join(', ')} e devia chamar só spoofer:stop-gps`);
  }
  const pedidosDoParar = pedidosAoAjudante(servico) - pedidosAntes;
  if (pedidosDoParar !== 1) throw new Error(`o Parar fez ${pedidosDoParar} pedido(s) ao ajudante de fuso e devia fazer um só`);
  if (String(registro.mensagens.at(-1)).includes('⚠')) return naoDeu('o fuso volta ao real', registro.mensagens.at(-1));
  if (fusoDepois !== fusoAntes) throw new Error(`o fuso do aparelho ficou ${fusoDepois} e devia ter voltado para ${fusoAntes}`);
  console.log(`o fuso voltou para ${fusoAntes} só pelo Parar, com um único pedido ao ajudante (${servico.reversoesPedidas ? 'retrato do ajudante' : 'fuso guardado no Nova'})`);
}

async function principal() {
  const servico = servicoDaProva();
  const deviceId = `ios-${udidDoIphone()}`;
  const fusoAntes = await servico.iosDeviceTimeZone();
  if (!fusoAntes) throw new Error('não consegui ler o fuso do aparelho pelo SSH');
  const ponto = pontoEmOutroFuso(fusoAntes);
  const canais = registrarOsCanaisDoApp(servico);
  const aplicado = await canais['spoofer:set-location'](null, { deviceId, latitude: ponto.latitude, longitude: ponto.longitude, countryCode: PAIS_DA_SAIDA_DE_TESTE });
  console.log(`GPS aplicado: ${JSON.stringify(aplicado)}`);
  if (!aplicado.success) return naoDeu('o GPS simulado', aplicado.error);
  if (!aplicado.aviso) throw new Error(`o ponto ${ponto.nome} está fora do país ${PAIS_DA_SAIDA_DE_TESTE} e a resposta não trouxe aviso`);
  if (aplicado.timezone === fusoAntes) naoDeu('o fuso muda com o GPS', `ficou ${fusoAntes}`);
  const fusoDaTela = await canais['spoofer:apply-locale'](null, { deviceId, timezone: ponto.nome, countryCode: PAIS_DA_SAIDA_DE_TESTE });
  console.log(`apply-locale da tela: ${JSON.stringify(fusoDaTela)}`);
  await conferirOParar(servico, canais, deviceId, fusoAntes);
}

principal().catch((erro) => {
  console.error(`FALHOU: ${erro.message}`);
  process.exitCode = 1;
});
