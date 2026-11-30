'use strict';

const { abrirPagina, avaliar } = require('./cam-live-janela.palco');
const { codigoDaTransmissao } = require('./cam-live-janela.transmissao.pagina.cenas');

const INICIO_DO_RELOGIO_MS = 5000;
const QUADROS_POR_SEGUNDO_DO_TESTE = 5;
const PACOTE_DE_AUDIO = [1, 2, 3, 4];
const BYTES_DO_PCM = 1000;
const BYTES_DO_PCM_GRANDE = 11000;
const PACOTES_ATE_O_ATRASO = 10;
const ESPERA_DO_REENVIO_MS = 15;
const MEIO_DO_INTERVALO_DE_CHAVES_MS = 600;
const ESPERA_DO_QUADRO_MS = 400;
const SEM_IPC = `(() => {
  let ponte;
  Object.defineProperty(window, 'electronAPI', { configurable: true, get: () => ponte, set: (valor) => { ponte = { ...valor, isMobile: true }; } });
})();`;

const pagina = (ctx, expressao) => avaliar(ctx.cdp, `window.__transmissao.${expressao}`);
const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');
const chamar = (ctx, nome, ...valores) => pagina(ctx, `${nome}(${argumentos(...valores)})`);
const passar = (ctx, milissegundos) => chamar(ctx, 'avancar', milissegundos);
const ler = async (ctx, passo) => ({ passo, ...(await chamar(ctx, 'ler')) });
const bytes = (quantos) => Array.from({ length: quantos }, (_, indice) => indice % 256);

async function prepararAJanela(ctx, deps, { alvo, fps }) {
  await avaliar(ctx.cdp, codigoDaTransmissao());
  await chamar(ctx, 'preparar');
  await chamar(ctx, 'instalarORelogio', INICIO_DO_RELOGIO_MS);
  await deps.abrirPeloBotao(ctx);
  await passar(ctx, 100);
  await chamar(ctx, 'definir', 'P.stream.target', alvo);
  await chamar(ctx, 'definir', 'P.video.fps', fps);
  await chamar(ctx, 'ler');
}

async function abrir(ctx, deps, { alvo = 'rtmp', fps = QUADROS_POR_SEGUNDO_DO_TESTE } = {}) {
  await deps.abrirJanelaDaBancada(ctx);
  await prepararAJanela(ctx, deps, { alvo, fps });
}

async function transmitirEParar(ctx, passos, rotulo) {
  await chamar(ctx, 'iniciar');
  passos.push(await ler(ctx, `${rotulo}: tentou iniciar`));
  await chamar(ctx, 'parar');
  passos.push(await ler(ctx, `${rotulo}: parou`));
}

async function rtmpDoInicioAoFim(ctx, deps) {
  await abrir(ctx, deps);
  await chamar(ctx, 'definir', 'P.stream.keyint', 1);
  const passos = [await ler(ctx, 'antes de transmitir')];
  await chamar(ctx, 'iniciar');
  passos.push(await ler(ctx, 'iniciou: o codificador, o áudio e o serviço'));
  await passar(ctx, 1000);
  passos.push(await ler(ctx, 'um segundo: o primeiro quadro é chave e leva o descritor'));
  await chamar(ctx, 'emitirAsc', 'u8');
  await chamar(ctx, 'emitirAudio', 21333, PACOTE_DE_AUDIO);
  passos.push(await ler(ctx, 'o áudio AAC chegou ao serviço'));
  await chamar(ctx, 'evento', 'camlive:status', { status: 'Conectando…' });
  passos.push(await ler(ctx, 'o serviço conecta'));
  await chamar(ctx, 'evento', 'camlive:status', { status: 'AO VIVO' });
  await chamar(ctx, 'evento', 'camlive:stats', { sentKbps: 2400, dropped: 3, congestion: 0.25, bitrate: 2200 });
  await passar(ctx, 1000);
  passos.push(await ler(ctx, 'ao vivo: nova chave pedida e as estatísticas na tela'));
  return rtmpAteParar(ctx, passos);
}

async function rtmpAteParar(ctx, passos) {
  await chamar(ctx, 'evento', 'camlive:set-bitrate', { kbps: 1800 });
  await chamar(ctx, 'evento', 'camlive:set-bitrate', { kbps: 1800 });
  await chamar(ctx, 'evento', 'camlive:keyframe');
  await passar(ctx, 400);
  passos.push(await ler(ctx, 'o bitrate caiu uma vez e o serviço pediu uma chave'));
  await chamar(ctx, 'evento', 'camlive:status', { status: 'Reconectando…', error: 'a rede caiu' });
  passos.push(await ler(ctx, 'o serviço avisa de um erro'));
  await chamar(ctx, 'iniciar');
  passos.push(await ler(ctx, 'iniciar de novo com a transmissão no ar não faz nada'));
  await chamar(ctx, 'parar');
  passos.push(await ler(ctx, 'parou: o codificador e o áudio fechados'));
  await chamar(ctx, 'evento', 'camlive:status', { status: 'AO VIVO' });
  await chamar(ctx, 'parar');
  passos.push(await ler(ctx, 'depois de parar o aviso do serviço é ignorado'));
  return passos;
}

async function nivelDoH264(ctx, deps) {
  await abrir(ctx, deps, { fps: 30 });
  const passos = [];
  await transmitirEParar(ctx, passos, 'celular em pé, 30 quadros');
  await deps.clicarEEsperar(ctx, '[data-m="fmt"][data-v="pc"]');
  await deps.clicarEEsperar(ctx, '[data-m="q"][data-v="1080"]');
  await transmitirEParar(ctx, passos, 'computador 1080p, 30 quadros');
  await chamar(ctx, 'definir', 'P.video.fps', 60);
  await transmitirEParar(ctx, passos, 'computador 1080p, 60 quadros');
  return passos;
}

async function escolhaDoCodificador(ctx, deps) {
  await abrir(ctx, deps);
  const passos = [];
  await transmitirEParar(ctx, passos, 'hardware e software aceitos');
  await chamar(ctx, 'ajustar', 'codecs', { hardware: false });
  await transmitirEParar(ctx, passos, 'só o software');
  await chamar(ctx, 'ajustar', 'codecs', { hardware: true, hardwareFalha: true });
  await transmitirEParar(ctx, passos, 'o hardware lança, o software serve');
  await chamar(ctx, 'ajustar', 'codecs', { hardwareFalha: false, hardware: false, software: false });
  await transmitirEParar(ctx, passos, 'nenhum aceita H.264');
  await chamar(ctx, 'semWebCodecs');
  await transmitirEParar(ctx, passos, 'sem WebCodecs');
  return passos;
}

async function audioDoRtmp(ctx, deps) {
  await abrir(ctx, deps);
  const passos = [];
  await chamar(ctx, 'ajustar', 'audio', { suporta: false });
  await transmitirEParar(ctx, passos, 'o Electron não codifica AAC');
  await chamar(ctx, 'ajustar', 'audio', { suporta: true, retorno: { ok: false, error: 'sem microfone' } });
  await transmitirEParar(ctx, passos, 'a captura recusa');
  await chamar(ctx, 'ajustar', 'audio', { retorno: null });
  await transmitirEParar(ctx, passos, 'a captura não responde');
  await chamar(ctx, 'ajustar', 'audio', { retorno: { ok: true }, falha: 'o mixer quebrou' });
  await transmitirEParar(ctx, passos, 'a captura lança');
  await chamar(ctx, 'ajustar', 'audio', { falha: '' });
  return audioComFalhaNoAr(ctx, passos);
}

async function audioComFalhaNoAr(ctx, passos) {
  await chamar(ctx, 'iniciar');
  await chamar(ctx, 'erroDoMixer', 'o microfone caiu');
  passos.push(await ler(ctx, 'o mixer avisa de um erro com a transmissão no ar'));
  await chamar(ctx, 'parar');
  await chamar(ctx, 'emitirAsc', 'buffer');
  await chamar(ctx, 'emitirAsc', 'visao');
  passos.push(await ler(ctx, 'o descritor chega como buffer e como visão'));
  await chamar(ctx, 'semMixer');
  await transmitirEParar(ctx, passos, 'sem mixer');
  return passos;
}

async function servicoRecusa(ctx, deps) {
  await abrir(ctx, deps);
  const passos = [];
  await chamar(ctx, 'responder', 'camlive:start', { ok: false, error: 'porta ocupada' });
  await transmitirEParar(ctx, passos, 'o serviço recusa com motivo');
  await chamar(ctx, 'responder', 'camlive:start', null);
  await transmitirEParar(ctx, passos, 'o serviço não responde');
  return passos;
}

async function codificadorFalha(ctx, deps) {
  await abrir(ctx, deps);
  await chamar(ctx, 'iniciar');
  await passar(ctx, 400);
  const passos = [await ler(ctx, 'transmitindo')];
  await chamar(ctx, 'erroDoCodificador', 'a placa de vídeo caiu');
  passos.push(await ler(ctx, 'o codificador falhou: a transmissão para'));
  return passos;
}

async function filaCheia(ctx, deps) {
  await abrir(ctx, deps);
  await chamar(ctx, 'iniciar');
  await chamar(ctx, 'ajustar', 'codecs', { fila: 5 });
  await passar(ctx, 1000);
  const passos = [await ler(ctx, 'a fila do codificador cheia: os quadros são contados como atrasados')];
  await chamar(ctx, 'ajustar', 'codecs', { fila: 0 });
  await passar(ctx, 400);
  passos.push(await ler(ctx, 'a fila esvaziou: os quadros voltam, o primeiro é chave'));
  await chamar(ctx, 'parar');
  return passos;
}

async function avisosDoServico(ctx, deps) {
  await abrir(ctx, deps);
  await chamar(ctx, 'evento', 'camlive:status', { status: 'AO VIVO' });
  const passos = [await ler(ctx, 'o aviso chega sem transmissão: ignorado')];
  await chamar(ctx, 'iniciar');
  await passar(ctx, MEIO_DO_INTERVALO_DE_CHAVES_MS);
  await chamar(ctx, 'evento', 'camlive:status', { status: 'ATIVO' });
  await passar(ctx, ESPERA_DO_QUADRO_MS);
  passos.push(await ler(ctx, 'ATIVO conta como ao vivo e o próximo quadro é chave'));
  await chamar(ctx, 'evento', 'camlive:status', { status: 'ATIVO', error: 'o servidor reiniciou' });
  await chamar(ctx, 'evento', 'camlive:status', { status: 'Encerrado', error: 'acabou', finished: true });
  await passar(ctx, 100);
  passos.push(await ler(ctx, 'o serviço terminou: a janela limpa tudo'));
  return passos;
}

async function semPonteDoApp(ctx, deps) {
  await ctx.cdp.enviar('Storage.clearDataForOrigin', { origin: ctx.url, storageTypes: 'all' });
  await abrirPagina(ctx.cdp, `${ctx.url}/`, SEM_IPC);
  await deps.instalarAuxiliares(ctx);
  await prepararAJanela(ctx, deps, { alvo: 'rtmp', fps: QUADROS_POR_SEGUNDO_DO_TESTE });
  await chamar(ctx, 'iniciar');
  return [await ler(ctx, 'sem a ponte do app: avisa e não transmite')];
}

async function usbDoInicioAoFim(ctx, deps) {
  await abrir(ctx, deps, { alvo: 'iphone', fps: 60 });
  const passos = [await ler(ctx, 'antes de transmitir')];
  await chamar(ctx, 'iniciar');
  passos.push(await ler(ctx, 'iniciou com 60 quadros: o USB pede só 30'));
  await chamar(ctx, 'parar');
  await chamar(ctx, 'definir', 'P.video.fps', 10);
  await chamar(ctx, 'iniciarDuasVezes');
  passos.push(await ler(ctx, 'duas chamadas juntas iniciam uma vez só'));
  await passar(ctx, 300);
  passos.push(await ler(ctx, 'os quadros JPEG vão ao iPhone'));
  await chamar(ctx, 'evento', 'camlive:status', { status: 'ATIVO' });
  passos.push(await ler(ctx, 'o serviço avisa que está ativo'));
  await chamar(ctx, 'parar');
  await chamar(ctx, 'parar');
  passos.push(await ler(ctx, 'parou, e parar de novo não faz nada'));
  return passos;
}

async function usbRecusado(ctx, deps) {
  await abrir(ctx, deps, { alvo: 'iphone' });
  const passos = [];
  await chamar(ctx, 'responder', 'camlive:start', { ok: false, error: 'Conecte o iPhone' });
  await transmitirEParar(ctx, passos, 'o serviço recusa com motivo');
  await chamar(ctx, 'responder', 'camlive:start', null);
  await transmitirEParar(ctx, passos, 'o serviço não responde');
  await chamar(ctx, 'responder', 'camlive:start', { lanca: 'o cabo soltou' }, { ok: true });
  await chamar(ctx, 'responder', 'camlive:stop', { lanca: 'sem resposta' });
  await transmitirEParar(ctx, passos, 'o início lança e a parada também');
  await chamar(ctx, 'responder', 'camlive:start', { ok: true });
  await chamar(ctx, 'responder', 'camlive:stop', { ok: true });
  await chamar(ctx, 'ajustar', 'audio', { retorno: { ok: false, error: 'sem acesso ao áudio' } });
  await transmitirEParar(ctx, passos, 'a captura recusa');
  await chamar(ctx, 'ajustar', 'audio', { retorno: null });
  await transmitirEParar(ctx, passos, 'a captura não responde');
  await chamar(ctx, 'ajustar', 'audio', { retorno: { ok: true }, falha: 'o mixer quebrou' });
  await transmitirEParar(ctx, passos, 'a captura lança');
  await chamar(ctx, 'semMixer');
  await transmitirEParar(ctx, passos, 'sem mixer');
  return passos;
}

async function usbComQuadro(ctx, rotulo) {
  await chamar(ctx, 'iniciar');
  await passar(ctx, 150);
  return ler(ctx, rotulo);
}

const RESPOSTAS_DO_QUADRO = [
  [{ ok: false, error: 'o iPhone desconectou' }, 'o iPhone recusa o quadro'],
  [null, 'o iPhone não responde'],
  [{ lanca: 'o USB caiu' }, 'o envio lança'],
];

async function usbQuadrosRecusados(ctx, deps) {
  await abrir(ctx, deps, { alvo: 'iphone', fps: 10 });
  const passos = [];
  for (const [resposta, rotulo] of RESPOSTAS_DO_QUADRO) {
    await chamar(ctx, 'responder', 'camlive:frame', resposta);
    passos.push(await usbComQuadro(ctx, rotulo));
  }
  await chamar(ctx, 'responder', 'camlive:frame', { ok: true });
  await chamar(ctx, 'ajustar', 'quadro', { proximo: 'grande' });
  passos.push(await usbComQuadro(ctx, 'o quadro passa de 2 MB'));
  await chamar(ctx, 'ajustar', 'quadro', { proximo: 'nulo' });
  passos.push(await usbComQuadro(ctx, 'o navegador não gera o JPEG'));
  await chamar(ctx, 'ajustar', 'quadro', { proximo: 'bom' });
  passos.push(await usbComQuadro(ctx, 'o quadro volta ao normal'));
  await chamar(ctx, 'parar');
  return passos;
}

async function usbAudioPcm(ctx, deps) {
  await abrir(ctx, deps, { alvo: 'iphone' });
  await chamar(ctx, 'iniciar');
  await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM));
  const passos = [await ler(ctx, 'um pacote de áudio chega ao iPhone')];
  await chamar(ctx, 'responder', 'camlive:pcm', { ok: false, backpressure: true }, { ok: true });
  await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM));
  await passar(ctx, ESPERA_DO_REENVIO_MS);
  passos.push(await ler(ctx, 'a pressão de volta espera 15 ms e reenvia'));
  return usbFilaDoPcm(ctx, passos);
}

async function usbFilaDoPcm(ctx, passos) {
  await chamar(ctx, 'responder', 'camlive:pcm', 'pendente');
  await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM));
  await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM));
  passos.push(await ler(ctx, 'dois pacotes: só o primeiro está a caminho'));
  await chamar(ctx, 'responder', 'camlive:pcm', { ok: true });
  await chamar(ctx, 'resolverPendente', 'camlive:pcm', { ok: true });
  await passar(ctx, 0);
  passos.push(await ler(ctx, 'o primeiro foi aceito: o segundo segue'));
  await chamar(ctx, 'responder', 'camlive:pcm', 'pendente');
  await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM));
  await chamar(ctx, 'parar');
  await chamar(ctx, 'resolverPendente', 'camlive:pcm', { ok: true });
  await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM));
  passos.push(await ler(ctx, 'parou com um pacote no ar: a resposta tardia e o pacote novo são ignorados'));
  return passos;
}

async function usbAudioComFalha(ctx, deps) {
  await abrir(ctx, deps, { alvo: 'iphone' });
  const passos = [];
  const respostas = [[{ ok: false, error: 'o USB caiu' }, 'o iPhone recusa o áudio'], [null, 'o iPhone não responde ao áudio'], [{ lanca: 'sem rede' }, 'o envio do áudio lança']];
  for (const [resposta, rotulo] of respostas) {
    await chamar(ctx, 'responder', 'camlive:pcm', resposta);
    await chamar(ctx, 'iniciar');
    await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM));
    passos.push(await ler(ctx, rotulo));
  }
  await chamar(ctx, 'responder', 'camlive:pcm', { ok: false, backpressure: true });
  await chamar(ctx, 'iniciar');
  for (let pacote = 0; pacote < PACOTES_ATE_O_ATRASO; pacote++) await chamar(ctx, 'emitirPcm', bytes(BYTES_DO_PCM_GRANDE));
  passos.push(await ler(ctx, 'o áudio acumulou mais de 100 KB: a transmissão para'));
  await chamar(ctx, 'iniciar');
  await chamar(ctx, 'erroDoMixer', 'o microfone caiu');
  passos.push(await ler(ctx, 'o mixer avisa de um erro'));
  return passos;
}

const cenasDaTransmissao = (deps) => [
  { nome: 'transmissão: o RTMP do início ao fim', roteiro: (ctx) => rtmpDoInicioAoFim(ctx, deps) },
  { nome: 'transmissão: o nível do H.264 pelo tamanho e pela taxa', roteiro: (ctx) => nivelDoH264(ctx, deps) },
  { nome: 'transmissão: o codificador escolhe hardware ou software', roteiro: (ctx) => escolhaDoCodificador(ctx, deps) },
  { nome: 'transmissão: o áudio do RTMP', roteiro: (ctx) => audioDoRtmp(ctx, deps) },
  { nome: 'transmissão: o serviço recusa o RTMP', roteiro: (ctx) => servicoRecusa(ctx, deps) },
  { nome: 'transmissão: o codificador falha no ar', roteiro: (ctx) => codificadorFalha(ctx, deps) },
  { nome: 'transmissão: a fila do codificador cheia', roteiro: (ctx) => filaCheia(ctx, deps) },
  { nome: 'transmissão: os avisos do serviço', roteiro: (ctx) => avisosDoServico(ctx, deps) },
  { nome: 'transmissão: o USB do início ao fim', roteiro: (ctx) => usbDoInicioAoFim(ctx, deps) },
  { nome: 'transmissão: o USB recusado', roteiro: (ctx) => usbRecusado(ctx, deps) },
  { nome: 'transmissão: os quadros recusados pelo USB', roteiro: (ctx) => usbQuadrosRecusados(ctx, deps) },
  { nome: 'transmissão: o áudio PCM pelo USB', roteiro: (ctx) => usbAudioPcm(ctx, deps) },
  { nome: 'transmissão: sem a ponte do app', roteiro: (ctx) => semPonteDoApp(ctx, deps) },
  { nome: 'transmissão: o áudio do USB com falha', roteiro: (ctx) => usbAudioComFalha(ctx, deps) },
];

module.exports = { cenasDaTransmissao };
