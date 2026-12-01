'use strict';

const path = require('path');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const servicos = path.join(raiz, 'app', 'electron', 'services');
const { gpsTool } = require(path.join(servicos, 'tool-paths'));
const { aplicarGpsNoIphone, montarImagemDeDesenvolvedor, rodarIdevicesetlocation, removerGpsDoIphone } = require(path.join(servicos, 'celular-gps'));

const MENSAGEM_DE_RECUSA = 'O iPhone recusou o serviço de localização simulada, mesmo com a imagem de desenvolvedor montada. No iOS 16 com jailbreak isso pode ser um limite do aparelho.';
const COORDENADA_DE_TESTE = { latitude: -23.5505, longitude: -46.6333 };
const VARIAVEL_DA_FERRAMENTA = { idevicesetlocation: 'NOVA_IDEVICESETLOCATION', pymobiledevice3: 'NOVA_PYMOBILEDEVICE3' };

function ferramentaDoAparelho(nome) {
  const variavel = VARIAVEL_DA_FERRAMENTA[nome];
  const caminho = process.env[variavel] || gpsTool(nome);
  if (!caminho) throw new Error(`o ${nome} não foi achado (defina ${variavel})`);
  return caminho;
}

function udidDaProva() {
  const udid = process.env.NOVA_PROVA_UDID;
  if (!udid) throw new Error('defina NOVA_PROVA_UDID com o UDID do iPhone ligado por USB');
  return udid;
}

function servicoDaProva() {
  const idevicesetlocation = ferramentaDoAparelho('idevicesetlocation');
  const pymobiledevice3 = ferramentaDoAparelho('pymobiledevice3');
  const servico = {
    idevicesetlocationPath: () => idevicesetlocation,
    pymobiledevice3Path: () => pymobiledevice3,
    iosDeviceTimeZone: async () => null,
    mountDeveloperImage: (id) => montarImagemDeDesenvolvedor(servico, id),
    runIdevicesetlocation: (id, args, tempo) => rodarIdevicesetlocation(servico, id, args, tempo),
  };
  return servico;
}

async function desfazerOGps(servico, deviceId) {
  const desfeito = await removerGpsDoIphone(servico, deviceId);
  console.log(`o iPhone aceitou o GPS simulado; reset: ${JSON.stringify(desfeito)}`);
  return desfeito.success ? 0 : 1;
}

function julgarARecusa(resposta) {
  if (resposta.error !== MENSAGEM_DE_RECUSA) throw new Error(`a falha não é a mensagem da recusa: ${resposta.error}`);
  console.log('o iPhone recusou o serviço e o app disse isso em português claro');
  return 0;
}

async function principal() {
  const servico = servicoDaProva();
  const deviceId = `ios-${udidDaProva()}`;
  const resposta = await aplicarGpsNoIphone(servico, deviceId, COORDENADA_DE_TESTE.latitude, COORDENADA_DE_TESTE.longitude);
  console.log(`resposta do app: ${JSON.stringify(resposta)}`);
  return resposta.success ? desfazerOGps(servico, deviceId) : julgarARecusa(resposta);
}

principal().then((codigo) => { process.exitCode = codigo; }).catch((erro) => {
  console.error(`FALHOU: ${erro.message}`);
  process.exitCode = 1;
});
