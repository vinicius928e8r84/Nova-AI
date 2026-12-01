'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const servicos = path.join(raiz, 'app', 'electron', 'services');
const { gpsTool } = require(path.join(servicos, 'tool-paths'));
const { executarNoIphone, lerFusoDoIphone } = require(path.join(servicos, 'iphone-comando'));
const { aplicarFusoNoIphone } = require(path.join(servicos, 'iphone-fuso'));
const { aplicarGpsNoIphone, montarImagemDeDesenvolvedor, rodarIdevicesetlocation, removerGpsDoIphone } = require(path.join(servicos, 'celular-gps'));

const PONTOS_DE_TESTE = [
  { nome: 'Europe/Lisbon', latitude: 38.72, longitude: -9.14 },
  { nome: 'Asia/Tokyo', latitude: 35.68, longitude: 139.69 },
];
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
    iosSsh: executarNoIphone,
    iosDeviceTimeZone: () => lerFusoDoIphone(servico),
    iosApplyLocale: (id, fuso) => aplicarFusoNoIphone(servico, id, fuso),
    iosProxyCheck: async () => ({ success: false }),
    idevicesetlocationPath: () => idevicesetlocation,
    pymobiledevice3Path: () => pymobiledevice3,
    mountDeveloperImage: (id) => montarImagemDeDesenvolvedor(servico, id),
    runIdevicesetlocation: (id, args, tempo) => rodarIdevicesetlocation(servico, id, args, tempo),
  };
  return servico;
}

const pontoEmOutroFuso = (fusoAntes) => PONTOS_DE_TESTE.find((ponto) => ponto.nome !== fusoAntes);

async function desligarEConferir(servico, deviceId, fusoAntes) {
  const desligado = await removerGpsDoIphone(servico, deviceId);
  const fusoDepois = await servico.iosDeviceTimeZone();
  console.log(`GPS desligado: ${JSON.stringify(desligado)}; fuso depois: ${fusoDepois}`);
  if (!desligado.success) throw new Error(`o reset do GPS falhou: ${desligado.error}`);
  if (desligado.avisoFuso) return naoDeu('o fuso volta ao real', desligado.avisoFuso);
  if (fusoDepois !== fusoAntes) throw new Error(`o fuso do aparelho ficou ${fusoDepois} e devia ter voltado para ${fusoAntes}`);
  console.log(`o fuso voltou para ${fusoAntes} ao desligar o GPS simulado`);
}

async function principal() {
  const servico = servicoDaProva();
  const deviceId = `ios-${udidDoIphone()}`;
  const fusoAntes = await servico.iosDeviceTimeZone();
  if (!fusoAntes) throw new Error('não consegui ler o fuso do aparelho pelo SSH');
  const ponto = pontoEmOutroFuso(fusoAntes);
  const aplicado = await aplicarGpsNoIphone(servico, deviceId, ponto.latitude, ponto.longitude);
  console.log(`GPS aplicado: ${JSON.stringify(aplicado)}`);
  if (!aplicado.success) return naoDeu('o GPS simulado', aplicado.error);
  try {
    if (aplicado.timezone === fusoAntes) naoDeu('o fuso muda com o GPS', `ficou ${fusoAntes}`);
  } finally {
    await desligarEConferir(servico, deviceId, fusoAntes);
  }
}

principal().catch((erro) => {
  console.error(`FALHOU: ${erro.message}`);
  process.exitCode = 1;
});
