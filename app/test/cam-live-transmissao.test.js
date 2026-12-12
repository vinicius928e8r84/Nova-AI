'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const MODULO = 'cam-live-transmissao.js';
const CODIGO = fs.readFileSync(path.join(__dirname, '..', 'dist', MODULO), 'utf8');
const INSTANTE_DO_RELOGIO = 5000;
const INSTANTE_DO_AVISO = 777;
const LIMITE_DA_FILA_DE_PCM = 100 * 1024;
const SEMENTE_DO_SORTEIO = 4242;

const esperar = () => new Promise((resolver) => setImmediate(resolver));
const canais = (eventos, tipo = 'invoke') => eventos.filter(([nome]) => nome === tipo).map(([, canal]) => canal);
const nomes = (eventos) => eventos.map(([nome, detalhe]) => (detalhe === undefined ? nome : `${nome}:${detalhe}`));
const pacoteDePcm = (bytes) => ({ data: { byteLength: bytes }, sampleRate: 48000 });

function criarPagina() {
  const agendados = [];
  const sandbox = {
    console, Math, Boolean, Error, Promise, Uint8Array, Uint32Array, crypto: { getRandomValues: (lista) => lista.fill(SEMENTE_DO_SORTEIO) }, Date: { now: () => INSTANTE_DO_AVISO }, performance: { now: () => INSTANTE_DO_RELOGIO },
    setTimeout: (funcao, atraso) => { agendados.push({ funcao, atraso }); return agendados.length; },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(CODIGO, sandbox, { filename: MODULO });
  return { sandbox, agendados };
}

function criarCodificadores(eventos) {
  class Encoder {
    constructor(configuracao, aoEmpacotar, aoDescrever, aoFalhar) {
      Object.assign(this, { configuracao, aoEmpacotar, aoDescrever, aoFalhar });
      eventos.push(['encoder', JSON.stringify(configuracao)]);
      Encoder.ultimo = this;
    }

    async start() {
      eventos.push(['encoder.start']);
      if (Encoder.recusa) throw new Error(Encoder.recusa);
    }

    async stop() { eventos.push(['encoder.stop']); }
    requestKey() { eventos.push(['encoder.requestKey']); }
    updateBitrate(kbps) { eventos.push(['encoder.updateBitrate', kbps]); }
  }
  class JpegEncoder {
    constructor(aoFalhar, aoPedirProporcao, aoSaberACamera) {
      Object.assign(this, { aoFalhar, aoPedirProporcao, aoSaberACamera });
      eventos.push(['jpeg']);
      JpegEncoder.ultimo = this;
    }

    async stop() { eventos.push(['jpeg.stop']); }
    requestKey() { eventos.push(['jpeg.requestKey']); }
  }
  return { Encoder, JpegEncoder };
}

function criarMixer(eventos, { aac = true, captura = { ok: true }, lanca = '' } = {}) {
  const mixer = {
    eventos,
    supported: async () => aac,
    resume: async () => { mixer.eventos.push(['mixer.resume']); },
    stopCapture: async () => { mixer.eventos.push(['mixer.stopCapture']); },
    startCapture: async (opcoes) => {
      mixer.opcoes = opcoes;
      mixer.eventos.push(['mixer.startCapture', Object.keys(opcoes).sort().join(',')]);
      if (lanca) throw new Error(lanca);
      return captura;
    },
  };
  return mixer;
}

function montar({ hasIpc = true, doc = {}, mixer = undefined, respostas = {}, R = {} } = {}) {
  const eventos = [];
  const ouvintes = {};
  const { sandbox, agendados } = criarPagina();
  const estado = { enc: null, t0: 0 };
  if (mixer) mixer.eventos = eventos;
  const P = { video: { fps: 60, w: 720, h: 1280 }, stream: { target: 'rtmp', url: 'rtmp://x/live', key: 'k', drop: 700, pdrop: 900, dyn: false, bitrate: 2500, keyint: 2, retryDelay: 2, maxRetries: 25 }, ...doc };
  const estadoDaTela = { open: true, loaded: true, streaming: false, starting: false, stopping: false, status: 'Pronto', error: '', liveSince: 0, audioCap: false, stats: {}, ...R };
  const marcar = (nome) => (...argumentos) => { eventos.push([nome, ...argumentos.slice(0, 1)]); };
  const bridge = {
    invoke: async (canal, argumento) => {
      eventos.push(['invoke', canal, argumento]);
      const resposta = respostas[canal];
      if (resposta instanceof Error) throw resposta;
      if (typeof resposta === 'function') return resposta(argumento);
      return resposta === undefined ? { ok: true } : resposta;
    },
    send: (canal, carga) => eventos.push(['send', canal, carga]),
    on: (canal, ouvinte) => { ouvintes[canal] = ouvinte; },
  };
  const contexto = {
    bridge, hasIpc, ipcLog: (mensagem) => eventos.push(['log', mensagem]), audio: () => mixer || null, R: estadoDaTela,
    get P() { return P; },
    get enc() { return estado.enc; },
    set enc(codificador) { estado.enc = codificador; },
    get t0() { return estado.t0; },
    set t0(instante) { estado.t0 = instante; },
    paint: marcar('paint'), paintFormat: marcar('paintFormat'), updateButton: marcar('updateButton'), updateStatusDom: marcar('updateStatusDom'),
    toast: (mensagem) => eventos.push(['toast', mensagem]), save: marcar('save'), renderFrame: marcar('renderFrame'), ensureLoop: marcar('ensureLoop'),
    reiniciarRitmo: marcar('reiniciarRitmo'), playAll: marcar('playAll'), pauseAll: marcar('pauseAll'), load: async () => { eventos.push(['load']); },
    ...criarCodificadores(eventos),
  };
  const modulo = sandbox.window.CamLiveTransmissao(contexto);
  return { ...modulo, contexto, eventos, ouvintes, agendados, R: estadoDaTela, P, estado, mixer };
}

test('sem o app em volta, transmitir só avisa e não toca em nada', async () => {
  const pagina = montar({ hasIpc: false });
  await pagina.startStreaming();
  assert.deepStrictEqual(pagina.eventos, [['toast', 'Transmitir só funciona dentro do app Nova (sem IPC aqui).']]);
  assert.deepStrictEqual(Object.keys(pagina.ouvintes), []);
});

test('já transmitindo, preparando ou parando, iniciar de novo não faz nada', async () => {
  for (const campo of ['streaming', 'starting', 'stopping']) {
    const pagina = montar({ R: { [campo]: true } });
    await pagina.startStreaming();
    assert.deepStrictEqual(pagina.eventos, [], campo);
  }
});

test('o estudo ainda não carregado é carregado antes, e a falha ao carregar não impede', async () => {
  const pagina = montar({ R: { loaded: false }, mixer: criarMixer([]) });
  pagina.contexto.load = async () => { throw new Error('sem disco'); };
  await pagina.startStreaming();
  assert.strictEqual(pagina.R.streaming, true);
});

test('a transmissão RTMP prepara o codificador, liga o áudio e só então abre o serviço', async () => {
  const pagina = montar({ mixer: criarMixer([]) });
  const montada = pagina.eventos;
  await pagina.startStreaming();
  assert.deepStrictEqual(nomes(montada).filter((nome) => !nome.startsWith('paint')), [
    'renderFrame', 'encoder:{"w":720,"h":1280,"fps":60,"bitrate":2500,"keyint":2}', 'encoder.start', 'reiniciarRitmo', 'playAll', 'mixer.resume',
    'mixer.startCapture:bitrateKbps,onAsc,onError,onPacket,t0Ms', 'invoke:camlive:start', 'ensureLoop', 'updateButton', 'save',
  ]);
  const pedido = montada.find(([nome, canal]) => nome === 'invoke' && canal === 'camlive:start')[2];
  assert.deepStrictEqual(JSON.parse(JSON.stringify(pedido)), { target: 'rtmp', url: 'rtmp://x/live', key: 'k', dropMs: 700, pframeDropMs: 900, dyn: false, bitrate: 2500, audio: 128, width: 720, height: 1280, fps: 60, retryDelaySec: 2, maxRetries: 25 });
  assert.deepStrictEqual([pagina.R.streaming, pagina.R.status, pagina.R.audioCap, pagina.estado.t0], [true, 'Conectando…', true, INSTANTE_DO_RELOGIO]);
});

test('o codificador entrega os pacotes, o descritor e as falhas ao serviço pelo canal certo', async () => {
  const pagina = montar({ mixer: criarMixer([]) });
  await pagina.startStreaming();
  const codificador = pagina.estado.enc;
  codificador.aoEmpacotar({ data: 'quadro' });
  codificador.aoDescrever('descritor');
  codificador.aoFalhar(new Error('placa caiu'));
  await esperar();
  const enviados = pagina.eventos.filter(([nome]) => nome === 'send').map(([, canal, carga]) => [canal, carga]);
  assert.deepStrictEqual(enviados, [['camlive:packet', { data: 'quadro' }], ['camlive:avcc', 'descritor']]);
  assert.strictEqual(pagina.R.error, 'Erro no encoder: placa caiu');
  assert.ok(pagina.eventos.some(([nome, mensagem]) => nome === 'log' && mensagem === 'encoder: placa caiu'));
  assert.strictEqual(pagina.R.streaming, false);
});

test('o áudio AAC chega ao serviço com o descritor em bytes, venha como for', async () => {
  const mixer = criarMixer([]);
  const pagina = montar({ mixer });
  await pagina.startStreaming();
  mixer.opcoes.onAsc(new Uint8Array([18, 16]));
  mixer.opcoes.onAsc(new Uint8Array([9, 9, 18, 16]).buffer.slice(2));
  mixer.opcoes.onAsc(new Int8Array(new Uint8Array([0, 0, 18, 16]).buffer, 2, 2));
  mixer.opcoes.onPacket({ data: new Uint8Array([1, 2]), ptsUs: 21333 });
  const enviados = pagina.eventos.filter(([nome, canal]) => nome === 'send' && canal.startsWith('camlive:a')).map(([, canal, carga]) => [canal, Array.from(carga.data || carga), carga.ptsUs]);
  assert.deepStrictEqual(enviados, [['camlive:aasc', [18, 16], undefined], ['camlive:aasc', [18, 16], undefined], ['camlive:aasc', [18, 16], undefined], ['camlive:apacket', [1, 2], 21333]]);
});

test('o erro do mixer com a transmissão no ar só avisa, sem parar', async () => {
  const mixer = criarMixer([]);
  const pagina = montar({ mixer });
  await pagina.startStreaming();
  mixer.opcoes.onError('o microfone caiu');
  assert.ok(pagina.eventos.some(([nome, mensagem]) => nome === 'toast' && mensagem === 'Erro no áudio: o microfone caiu'));
  assert.strictEqual(pagina.R.streaming, true);
});

test('sem áudio AAC, ou com a captura recusada, a transmissão segue só com vídeo', async () => {
  const casos = [
    [undefined, 'Este Electron não codifica áudio AAC (WebCodecs): transmitindo só vídeo.'],
    [criarMixer([], { aac: false }), 'Este Electron não codifica áudio AAC (WebCodecs): transmitindo só vídeo.'],
    [criarMixer([], { captura: { ok: false, error: 'sem microfone' } }), 'Áudio indisponível (sem microfone): transmitindo só vídeo.'],
    [criarMixer([], { captura: null }), 'Áudio indisponível (erro): transmitindo só vídeo.'],
    [criarMixer([], { lanca: 'quebrou' }), 'Áudio indisponível: transmitindo só vídeo.'],
  ];
  for (const [mixer, aviso] of casos) {
    const pagina = montar({ mixer });
    await pagina.startStreaming();
    const pedido = pagina.eventos.find(([nome, canal]) => nome === 'invoke' && canal === 'camlive:start')[2];
    assert.strictEqual(pedido.audio, 0, aviso);
    assert.ok(pagina.eventos.some(([nome, mensagem]) => nome === 'toast' && mensagem === aviso), aviso);
    assert.strictEqual(pagina.R.audioCap, false);
    assert.strictEqual(pagina.R.streaming, true);
  }
});

test('o mixer que não responde sobre AAC conta como sem AAC', async () => {
  const mixer = criarMixer([]);
  mixer.supported = async () => { throw new Error('sem resposta'); };
  const pagina = montar({ mixer });
  await pagina.startStreaming();
  assert.strictEqual(pagina.eventos.find(([nome, canal]) => nome === 'invoke' && canal === 'camlive:start')[2].audio, 0);
});

test('o codificador que recusa deixa a janela pronta com o erro à mostra e não abre o serviço', async () => {
  const pagina = montar({ mixer: criarMixer([]) });
  pagina.contexto.Encoder.recusa = 'Este Electron não codifica H.264 (WebCodecs)';
  await pagina.startStreaming();
  pagina.contexto.Encoder.recusa = '';
  assert.deepStrictEqual([pagina.R.streaming, pagina.R.status, pagina.R.error, pagina.estado.enc], [false, 'Erro no encoder', 'Este Electron não codifica H.264 (WebCodecs)', null]);
  assert.strictEqual(canais(pagina.eventos).includes('camlive:start'), false);
  assert.deepStrictEqual(nomes(pagina.eventos).slice(-3), ['paint', 'toast:Este Electron não codifica H.264 (WebCodecs)', 'updateButton']);
});

test('o serviço que recusa o RTMP desfaz tudo e mostra o motivo, ou o padrão', async () => {
  for (const [resposta, motivo] of [[{ ok: false, error: 'porta ocupada' }, 'porta ocupada'], [null, 'falha ao iniciar']]) {
    const pagina = montar({ mixer: criarMixer([]), respostas: { 'camlive:start': resposta } });
    await pagina.startStreaming();
    assert.deepStrictEqual([pagina.R.streaming, pagina.R.status, pagina.R.error, pagina.R.audioCap, pagina.estado.enc], [false, 'Pronto', motivo, false, null]);
    assert.ok(pagina.eventos.some(([nome, mensagem]) => nome === 'toast' && mensagem === motivo));
    assert.ok(pagina.eventos.some(([nome]) => nome === 'encoder.stop'));
    assert.ok(pagina.eventos.some(([nome]) => nome === 'mixer.stopCapture'));
  }
});

test('pelo USB, o pedido limita a 30 quadros e o áudio vai cru, no tempo da transmissão', async () => {
  const mixer = criarMixer([]);
  const pagina = montar({ doc: { stream: { target: 'iphone' } }, mixer });
  await pagina.startStreaming();
  const pedido = pagina.eventos.find(([nome, canal]) => nome === 'invoke' && canal === 'camlive:start')[2];
  assert.deepStrictEqual(JSON.parse(JSON.stringify(pedido)), { target: 'iphone', fps: 30, sampleRate: 48000 });
  assert.strictEqual(typeof mixer.opcoes.onPcm, 'function');
  assert.deepStrictEqual([mixer.opcoes.rawPcm, mixer.opcoes.t0Ms], [true, INSTANTE_DO_RELOGIO]);
  assert.deepStrictEqual([pagina.R.streaming, pagina.R.status, pagina.R.audioCap, pagina.R.starting], [true, 'Aguardando fonte', true, false]);
  assert.ok(pagina.estado.enc.aoFalhar);
  assert.deepStrictEqual(nomes(pagina.eventos).filter((nome) => !nome.startsWith('paint')), [
    'invoke:camlive:start', 'jpeg', 'reiniciarRitmo', 'playAll', 'renderFrame', 'mixer.startCapture:onError,onPcm,rawPcm,t0Ms', 'ensureLoop', 'save', 'updateButton',
  ]);
});

test('pelo USB, a partida sorteia a semente da imperfeição, sem câmera até a ponte dizer, e o apoio vem do perfil ou é o suporte', async () => {
  const pagina = montar({ doc: { stream: { target: 'iphone' } }, mixer: criarMixer([]) });
  await pagina.startStreaming();
  assert.deepStrictEqual({ ...pagina.contexto.imperfeicaoDoUsb }, { semente: SEMENTE_DO_SORTEIO, camera: null, apoio: 'suporte' });
  pagina.estado.enc.aoSaberACamera('frontal');
  assert.strictEqual(pagina.contexto.imperfeicaoDoUsb.camera, 'frontal');
  const naMao = montar({ doc: { stream: { target: 'iphone' }, video: { fps: 30, apoio: 'mao' } }, mixer: criarMixer([]) });
  await naMao.startStreaming();
  assert.strictEqual(naMao.contexto.imperfeicaoDoUsb.apoio, 'mao');
});

test('parar o USB esquece a imperfeição, e a câmera que chega depois é ignorada', async () => {
  const pagina = montar({ doc: { stream: { target: 'iphone' } }, mixer: criarMixer([]) });
  await pagina.startStreaming();
  const codificador = pagina.estado.enc;
  await pagina.stopStreaming();
  assert.strictEqual(pagina.contexto.imperfeicaoDoUsb, null);
  codificador.aoSaberACamera('traseira');
  assert.strictEqual(pagina.contexto.imperfeicaoDoUsb, null);
});

test('pelo USB, a taxa menor que 30 vai como está', async () => {
  const pagina = montar({ doc: { stream: { target: 'iphone' }, video: { fps: 12 } }, mixer: criarMixer([]) });
  await pagina.startStreaming();
  assert.strictEqual(pagina.eventos.find(([nome, canal]) => nome === 'invoke' && canal === 'camlive:start')[2].fps, 12);
});

test('pelo USB, cada recusa desfaz a partida e mostra o motivo', async () => {
  const casos = [
    [{ respostas: { 'camlive:start': { ok: false, error: 'Conecte o iPhone' } }, mixer: criarMixer([]) }, 'Conecte o iPhone'],
    [{ respostas: { 'camlive:start': null }, mixer: criarMixer([]) }, 'Não foi possível preparar o iPhone.'],
    [{ mixer: undefined }, 'O mixer de áudio do CAM LIVE não foi carregado.'],
    [{ mixer: criarMixer([], { captura: { ok: false, error: 'sem acesso' } }) }, 'sem acesso'],
    [{ mixer: criarMixer([], { captura: null }) }, 'Não foi possível preparar o áudio.'],
    [{ mixer: criarMixer([], { lanca: 'o mixer quebrou' }) }, 'o mixer quebrou'],
  ];
  for (const [opcoes, motivo] of casos) {
    const pagina = montar({ doc: { stream: { target: 'iphone' } }, ...opcoes });
    await pagina.startStreaming();
    assert.deepStrictEqual([pagina.R.streaming, pagina.R.starting, pagina.R.error, pagina.R.status], [false, false, motivo, 'Pronto'], motivo);
    assert.strictEqual(canais(pagina.eventos).includes('camlive:stop'), true, motivo);
    assert.ok(pagina.eventos.some(([nome, mensagem]) => nome === 'toast' && mensagem === motivo), motivo);
  }
});

test('pelo USB, a parada que falha no serviço não impede de desfazer a partida', async () => {
  const pagina = montar({ doc: { stream: { target: 'iphone' } }, respostas: { 'camlive:start': { ok: false, error: 'x' }, 'camlive:stop': new Error('sem resposta') } });
  await pagina.startStreaming();
  assert.strictEqual(pagina.R.error, 'x');
  assert.strictEqual(pagina.R.status, 'Pronto');
});

test('o quadro JPEG que falha pelo USB para a transmissão com o aviso dele', async () => {
  const pagina = montar({ doc: { stream: { target: 'iphone' } }, mixer: criarMixer([]) });
  await pagina.startStreaming();
  pagina.estado.enc.aoFalhar(new Error('Quadro grande demais.'));
  await esperar();
  assert.strictEqual(pagina.R.error, 'Quadro grande demais.');
  assert.strictEqual(pagina.R.streaming, false);
});

async function transmitirPeloUsb(opcoes = {}) {
  const mixer = criarMixer([]);
  const pagina = montar({ doc: { stream: { target: 'iphone' } }, mixer, ...opcoes });
  await pagina.startStreaming();
  pagina.eventos.length = 0;
  return { pagina, aoReceberPcm: mixer.opcoes.onPcm, mixer };
}

test('o áudio PCM vai ao iPhone um pacote por vez, na ordem', async () => {
  const { pagina, aoReceberPcm } = await transmitirPeloUsb();
  const primeiro = pacoteDePcm(10), segundo = pacoteDePcm(20);
  aoReceberPcm(primeiro);
  aoReceberPcm(segundo);
  await esperar();
  assert.deepStrictEqual(pagina.eventos.filter(([nome, canal]) => nome === 'invoke' && canal === 'camlive:pcm').map(([, , pacote]) => pacote), [primeiro, segundo]);
  assert.strictEqual(pagina.R.streaming, true);
});

test('a pressão de volta espera 15 ms e manda o mesmo pacote de novo', async () => {
  let tentativas = 0;
  const { pagina, aoReceberPcm } = await transmitirPeloUsb({ respostas: { 'camlive:pcm': () => (++tentativas === 1 ? { ok: false, backpressure: true } : { ok: true }) } });
  aoReceberPcm(pacoteDePcm(10));
  await esperar();
  assert.strictEqual(tentativas, 1);
  assert.deepStrictEqual(pagina.agendados.map(({ atraso }) => atraso), [15]);
  pagina.agendados[0].funcao();
  await esperar();
  assert.strictEqual(tentativas, 2);
});

test('o áudio que passa de 100 KB parado na fila interrompe a transmissão com o aviso do atraso', async () => {
  const { pagina, aoReceberPcm } = await transmitirPeloUsb({ respostas: { 'camlive:pcm': () => new Promise(() => {}) } });
  aoReceberPcm(pacoteDePcm(LIMITE_DA_FILA_DE_PCM));
  aoReceberPcm(pacoteDePcm(1));
  await esperar();
  assert.strictEqual(pagina.R.error, 'O áudio ficou atrasado. A transmissão foi interrompida para não enviar som fora de sincronia.');
  assert.strictEqual(pagina.R.streaming, false);
});

test('o iPhone que recusa o áudio, ou não responde, interrompe a transmissão', async () => {
  for (const [resposta, motivo] of [[{ ok: false, error: 'o USB caiu' }, 'o USB caiu'], [null, 'Falha no áudio USB.'], [new Error('sem rede'), 'sem rede']]) {
    const { pagina, aoReceberPcm } = await transmitirPeloUsb({ respostas: { 'camlive:pcm': resposta } });
    aoReceberPcm(pacoteDePcm(10));
    await esperar();
    assert.deepStrictEqual([pagina.R.error, pagina.R.streaming], [motivo, false], motivo);
  }
});

test('a resposta que chega depois de parar é ignorada e não reabre a fila', async () => {
  let responder;
  const { pagina, aoReceberPcm } = await transmitirPeloUsb({ respostas: { 'camlive:pcm': () => new Promise((resolver) => { responder = resolver; }) } });
  aoReceberPcm(pacoteDePcm(10));
  await pagina.stopStreaming();
  pagina.eventos.length = 0;
  responder({ ok: false, error: 'tarde demais' });
  aoReceberPcm(pacoteDePcm(10));
  await esperar();
  assert.strictEqual(pagina.R.error, '');
  assert.strictEqual(canais(pagina.eventos).includes('camlive:pcm'), false);
});

test('parar só vale com a transmissão no ar e desfaz tudo uma vez', async () => {
  const parada = montar();
  await parada.stopStreaming();
  assert.deepStrictEqual(parada.eventos, []);

  const mixer = criarMixer([]);
  const pagina = montar({ mixer });
  await pagina.startStreaming();
  pagina.eventos.length = 0;
  await Promise.all([pagina.stopStreaming(), pagina.stopStreaming()]);
  assert.deepStrictEqual(nomes(pagina.eventos).filter((nome) => !nome.startsWith('paint')), ['updateStatusDom', 'invoke:camlive:stop', 'encoder.stop', 'mixer.stopCapture', 'updateButton']);
  assert.deepStrictEqual([pagina.R.streaming, pagina.R.stopping, pagina.R.status, pagina.R.audioCap, pagina.estado.enc], [false, false, 'Pronto', false, null]);
});

test('com a janela fechada, parar também pausa as fontes, e o erro vira aviso', async () => {
  const pagina = montar({ mixer: criarMixer([]), R: { open: false, error: 'algo deu errado' } });
  await pagina.startStreaming();
  pagina.R.error = 'algo deu errado';
  await pagina.stopStreaming();
  assert.ok(pagina.eventos.some(([nome]) => nome === 'pauseAll'));
  assert.ok(pagina.eventos.some(([nome, mensagem]) => nome === 'toast' && mensagem === 'algo deu errado'));
});

test('o mixer que falha ao soltar não impede a parada', async () => {
  const mixer = criarMixer([]);
  mixer.stopCapture = async () => { throw new Error('travou'); };
  const pagina = montar({ mixer });
  await pagina.startStreaming();
  await pagina.stopStreaming();
  assert.strictEqual(pagina.R.audioCap, false);
  assert.strictEqual(pagina.R.status, 'Pronto');
});

test('o aviso do serviço muda o status, guarda o erro e, ao ir ao ar, pede uma chave uma vez', async () => {
  const pagina = montar({ mixer: criarMixer([]) });
  await pagina.startStreaming();
  pagina.eventos.length = 0;
  pagina.ouvintes['camlive:status']({ status: 'Conectando…' });
  assert.strictEqual(pagina.R.liveSince, 0);
  pagina.ouvintes['camlive:status']({ status: 'AO VIVO', error: 'uma queda' });
  pagina.ouvintes['camlive:status']({ status: 'ATIVO' });
  assert.deepStrictEqual([pagina.R.status, pagina.R.error, pagina.R.liveSince], ['ATIVO', 'uma queda', INSTANTE_DO_AVISO]);
  assert.strictEqual(pagina.eventos.filter(([nome]) => nome === 'encoder.requestKey').length, 1);
  assert.strictEqual(pagina.eventos.filter(([nome]) => nome === 'updateButton').length, 3);
});

test('o aviso de fim do serviço desfaz a transmissão, e o aviso sem transmissão é ignorado', async () => {
  const ocioso = montar();
  ocioso.ouvintes['camlive:status']({ status: 'AO VIVO' });
  assert.deepStrictEqual([ocioso.R.status, ocioso.eventos.length], ['Pronto', 0]);

  const pagina = montar({ mixer: criarMixer([]) });
  await pagina.startStreaming();
  pagina.ouvintes['camlive:status']({ status: 'Encerrado', finished: true, error: 'acabou' });
  await esperar();
  assert.deepStrictEqual([pagina.R.streaming, pagina.R.status, pagina.R.error], [false, 'Pronto', 'acabou']);
});

test('as estatísticas, o bitrate e a chave do serviço chegam ao codificador, e sem ele não fazem nada', async () => {
  const pagina = montar({ mixer: criarMixer([]) });
  pagina.ouvintes['camlive:set-bitrate']({ kbps: 900 });
  pagina.ouvintes['camlive:keyframe']();
  assert.deepStrictEqual(pagina.eventos, []);
  await pagina.startStreaming();
  pagina.eventos.length = 0;
  pagina.ouvintes['camlive:stats']({ sentKbps: 2400, dropped: 3, congestion: 0.25, bitrate: 2200 });
  pagina.ouvintes['camlive:set-bitrate']({ kbps: 1800 });
  pagina.ouvintes['camlive:keyframe']();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(pagina.R.stats)), { kbps: 2400, dropped: 3, cong: 0.25, bitrate: 2200, fps: 0, lagged: 0 });
  assert.deepStrictEqual(pagina.eventos, [['encoder.updateBitrate', 1800], ['encoder.requestKey']]);
});

test('sem o app em volta, nenhum ouvinte do serviço é ligado', () => {
  assert.deepStrictEqual(Object.keys(montar({ hasIpc: false }).ouvintes), []);
  assert.deepStrictEqual(Object.keys(montar().ouvintes).sort(), ['camlive:keyframe', 'camlive:set-bitrate', 'camlive:stats', 'camlive:status']);
});

test('o módulo entrega só o que a janela usa', () => {
  assert.deepStrictEqual(Object.keys(montar()).filter((nome) => ['startStreaming', 'stopStreaming', 'finishLocal'].includes(nome)).sort(), ['startStreaming', 'stopStreaming']);
});
