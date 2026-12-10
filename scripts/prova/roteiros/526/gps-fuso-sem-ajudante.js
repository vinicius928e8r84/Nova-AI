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
const { aplicarFusoNoIphone, ajudanteDeFusoInstalado } = require(path.join(servicos, 'iphone-fuso'));
const gps = require(path.join(servicos, 'celular-gps'));

const PONTOS_DE_TESTE = [
  { nome: 'Asia/Tokyo', latitude: 35.68, longitude: 139.69 },
  { nome: 'Europe/Lisbon', latitude: 38.72, longitude: -9.14 },
];
const PAIS_DA_SAIDA_DE_TESTE = 'BR';
const AJUDANTE_AUSENTE = { success: false, error: 'helper-not-installed' };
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

function servicoSemOAjudante() {
  const idevicesetlocation = ferramentaDoAparelho('idevicesetlocation');
  const pymobiledevice3 = ferramentaDoAparelho('pymobiledevice3');
  const servico = {
    baseDir: fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'prova-fuso-sem-ajudante-')),
    pedidosAoAjudante: 0,
    iosSsh: executarNoIphone,
    iosDeviceTimeZone: () => lerFusoDoIphone(servico),
    iosApplyLocale: async () => { servico.pedidosAoAjudante += 1; return AJUDANTE_AUSENTE; },
    iosRevertLocale: async () => { servico.pedidosAoAjudante += 1; return AJUDANTE_AUSENTE; },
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

async function conferirOParar(servico, canais, deviceId, fusoAntes) {
  const { registro, parar } = pararDaTela(canais);
  const inicio = Date.now();
  await parar(deviceId);
  const segundos = Math.round((Date.now() - inicio) / 1000);
  const fusoDepois = await servico.iosDeviceTimeZone();
  console.log(`Parar da tela em ${segundos} s: canais ${JSON.stringify(registro.canais)}; mensagem: ${registro.mensagens.at(-1)}; fuso depois: ${fusoDepois}`);
  if (JSON.stringify(registro.canais) !== JSON.stringify(['spoofer:stop-gps'])) throw new Error(`o Parar chamou ${registro.canais.join(', ')} e devia chamar só spoofer:stop-gps`);
  if (fusoDepois !== fusoAntes) throw new Error(`o fuso do aparelho ficou ${fusoDepois} e devia ter voltado para ${fusoAntes}`);
  if (String(registro.mensagens.at(-1)).includes('⚠')) throw new Error(`o fuso voltou, mas o Parar avisou: ${registro.mensagens.at(-1)}`);
  console.log(`sem o ajudante, o fuso voltou para ${fusoAntes} só pelo Parar, pela cidade do fuso, com ${servico.pedidosAoAjudante} pedido(s) ao ajudante ausente`);
}

async function devolverOAparelho(servico, deviceId, fusoAntes) {
  await servico.runIdevicesetlocation(deviceId.replace(/^ios-/, ''), ['reset']);
  const fuso = await servico.iosDeviceTimeZone();
  if (!fusoAntes || fuso === fusoAntes) return;
  const devolvido = await aplicarFusoNoIphone(servico, deviceId, fusoAntes);
  console.log(`o fuso ficou ${fuso}; pedido ao ajudante real para voltar a ${fusoAntes}: ${JSON.stringify(devolvido)}`);
}

async function provar(servico, deviceId, fusoAntes) {
  console.log(`fuso antes: ${fusoAntes}; ajudante de fuso instalado no aparelho: ${await ajudanteDeFusoInstalado(servico)} (a prova o trata como ausente)`);
  const ponto = PONTOS_DE_TESTE.find((candidato) => candidato.nome !== fusoAntes);
  const canais = registrarOsCanaisDoApp(servico);
  const aplicado = await canais['spoofer:set-location'](null, { deviceId, latitude: ponto.latitude, longitude: ponto.longitude, countryCode: PAIS_DA_SAIDA_DE_TESTE });
  console.log(`GPS aplicado em ${ponto.nome}: ${JSON.stringify(aplicado)}`);
  if (!aplicado.success) return naoDeu('o GPS simulado', aplicado.error);
  if (aplicado.timezone === fusoAntes) return naoDeu('o fuso muda com o GPS', `ficou ${fusoAntes}: o fuso automático do aparelho está desligado`);
  await conferirOParar(servico, canais, deviceId, fusoAntes);
}

async function principal() {
  const servico = servicoSemOAjudante();
  const deviceId = `ios-${udidDoIphone()}`;
  const fusoAntes = await servico.iosDeviceTimeZone();
  if (!fusoAntes) throw new Error('não consegui ler o fuso do aparelho pelo SSH');
  try {
    await provar(servico, deviceId, fusoAntes);
  } finally {
    await devolverOAparelho(servico, deviceId, fusoAntes);
  }
}

principal().catch((erro) => {
  console.error(`FALHOU: ${erro.message}`);
  process.exitCode = 1;
});
