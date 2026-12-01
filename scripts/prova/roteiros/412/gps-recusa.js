'use strict';

const path = require('path');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const servicos = path.join(raiz, 'app', 'electron', 'services');
const { gpsTool } = require(path.join(servicos, 'tool-paths'));
const { aplicarGpsNoIphone, montarImagemDeDesenvolvedor, rodarIdevicesetlocation, removerGpsDoIphone } = require(path.join(servicos, 'celular-gps'));

const MENSAGEM_DE_RECUSA = 'O iPhone recusou o serviço de localização simulada, mesmo com a imagem de desenvolvedor montada. No iOS 16 com jailbreak isso pode ser um limite do aparelho.';
const COORDENADA_DE_TESTE = { latitude: -23.5505, longitude: -46.6333 };

const ferramentaDoAparelho = (nome) => {
  const dela = process.env.NOVA_IDEVICESETLOCATION && nome === 'idevicesetlocation' ? process.env.NOVA_IDEVICESETLOCATION : gpsTool(nome);
  return dela || null;
};

async function principal() {
  const idevicesetlocation = ferramentaDoAparelho('idevicesetlocation');
  const pymobiledevice3 = ferramentaDoAparelho('pymobiledevice3');
  if (!idevicesetlocation) throw new Error('o idevicesetlocation não foi achado (defina NOVA_IDEVICESETLOCATION)');
  if (!pymobiledevice3) throw new Error('o pymobiledevice3 não foi achado (defina NOVA_PYMOBILEDEVICE3)');
  const udid = process.env.NOVA_PROVA_UDID;
  if (!udid) throw new Error('defina NOVA_PROVA_UDID com o UDID do iPhone ligado por USB');
  const servico = {
    idevicesetlocationPath: () => idevicesetlocation,
    pymobiledevice3Path: () => pymobiledevice3,
    iosDeviceTimeZone: async () => null,
    mountDeveloperImage: (id) => montarImagemDeDesenvolvedor(servico, id),
    runIdevicesetlocation: (id, args, tempo) => rodarIdevicesetlocation(servico, id, args, tempo),
  };
  const resposta = await aplicarGpsNoIphone(servico, `ios-${udid}`, COORDENADA_DE_TESTE.latitude, COORDENADA_DE_TESTE.longitude);
  console.log(`resposta do app: ${JSON.stringify(resposta)}`);
  if (resposta.success) {
    const desfeito = await removerGpsDoIphone(servico, `ios-${udid}`);
    console.log(`o iPhone aceitou o GPS simulado; reset: ${JSON.stringify(desfeito)}`);
    return desfeito.success ? 0 : 1;
  }
  if (resposta.error === MENSAGEM_DE_RECUSA) {
    console.log('o iPhone recusou o serviço e o app disse isso em português claro');
    return 0;
  }
  throw new Error(`a falha não é a mensagem da recusa: ${resposta.error}`);
}

principal().then((codigo) => { process.exitCode = codigo; }).catch((erro) => {
  console.error(`FALHOU: ${erro.message}`);
  process.exitCode = 1;
});
