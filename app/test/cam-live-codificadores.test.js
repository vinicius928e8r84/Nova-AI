'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const MODULO = 'cam-live-codificadores.js';
const CODIGO = fs.readFileSync(path.join(__dirname, '..', 'dist', MODULO), 'utf8');
const CONFIGURACAO = { w: 1280, h: 720, fps: 30, bitrate: 2500, keyint: 2 };
const FILA_CHEIA = 5;
const QUADROS_ATE_A_CHAVE = 60;

const nivelEscolhido = (codec) => parseInt(codec.slice(-2), 16);
const esperar = () => new Promise((resolver) => setImmediate(resolver));

function criarCodificadorFalso(opcoes = {}) {
  const registro = [];
  class CodificadorFalso {
    static async isConfigSupported(configuracao) {
      registro.push(['suporte', configuracao.hardwareAcceleration]);
      const resposta = opcoes.suporte ? opcoes.suporte(configuracao) : { supported: true };
      if (resposta instanceof Error) throw resposta;
      return { supported: resposta.supported, config: configuracao };
    }

    constructor({ output, error }) {
      this.state = 'unconfigured';
      this.saida = output;
      this.erro = error;
      this.encodeQueueSize = 0;
      registro.push(['criado']);
      CodificadorFalso.ultimo = this;
    }

    configure(configuracao) {
      if (opcoes.configurarFalha && this.state === 'configured') throw new Error('recusou');
      this.state = 'configured';
      registro.push(['configure', configuracao.codec, configuracao.bitrate]);
    }

    encode(quadro, { keyFrame }) {
      registro.push(['encode', quadro.timestamp, keyFrame]);
      if (opcoes.encodeFalha) throw new Error('encode falhou');
    }

    async flush() {
      registro.push(['flush']);
      if (opcoes.flushFalha) throw new Error('flush falhou');
    }

    close() {
      registro.push(['close']);
      if (opcoes.closeFalha) throw new Error('close falhou');
    }
  }
  return { CodificadorFalso, registro };
}

function montar({ codificador = {}, semVideoEncoder = false, bridge = { invoke: async () => ({ ok: true }) } } = {}) {
  const { CodificadorFalso, registro } = criarCodificadorFalso(codificador);
  const logs = [];
  const R = { lagged: 0 };
  const sandbox = { console, Math, Uint8Array, Error, Boolean, Promise, VideoFrame: class { constructor(origem, { timestamp }) { this.timestamp = timestamp; } close() { registro.push(['fechou']); } } };
  if (!semVideoEncoder) sandbox.VideoEncoder = CodificadorFalso;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(CODIGO, sandbox, { filename: MODULO });
  const modulo = sandbox.window.CamLiveCodificadores({ bridge, ipcLog: (mensagem) => logs.push(mensagem), R });
  return { ...modulo, CodificadorFalso, registro, logs, R };
}

function montarH264(opcoes = {}, configuracao = CONFIGURACAO) {
  const pacotes = [];
  const descritores = [];
  const falhas = [];
  const base = montar(opcoes);
  const codificador = new base.Encoder({ ...configuracao }, (pacote) => pacotes.push(pacote), (descritor) => descritores.push(descritor), (erro) => falhas.push(erro));
  return { ...base, codificador, pacotes, descritores, falhas };
}

const pedaco = (campos = {}) => ({ byteLength: 3, timestamp: 100, type: 'delta', copyTo: (destino) => destino.set([7, 8, 9]), ...campos });

test('o nível do H.264 sobe com o tamanho e com a taxa de quadros', async () => {
  const tabela = [[1280, 720, 30, 0x1f], [1280, 720, 60, 0x20], [1920, 1080, 30, 0x28], [1920, 1080, 60, 0x2a], [3840, 2160, 60, 0x34], [8192, 4608, 120, 0x34]];
  for (const [w, h, fps, nivel] of tabela) {
    const { codificador, registro } = montarH264({}, { ...CONFIGURACAO, w, h, fps });
    await codificador.start();
    const suporte = registro.find(([nome]) => nome === 'suporte');
    assert.ok(suporte, 'consultou o suporte');
    assert.strictEqual(nivelEscolhido(codificador.escolhida.codec), nivel, `${w}x${h}@${fps}`);
  }
});

test('o codec leva o tamanho, o bitrate em bits e a taxa pedidos', async () => {
  const { codificador } = montarH264();
  await codificador.start();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(codificador.escolhida)), {
    codec: 'avc1.4d001f', width: 1280, height: 720, bitrate: 2500000, framerate: 30, latencyMode: 'realtime', avc: { format: 'avc' }, bitrateMode: 'constant', hardwareAcceleration: 'prefer-hardware',
  });
});

test('o hardware vem primeiro e o software só entra quando o hardware não serve', async () => {
  const semHardware = montarH264({ codificador: { suporte: ({ hardwareAcceleration }) => ({ supported: hardwareAcceleration === 'prefer-software' }) } });
  await semHardware.codificador.start();
  assert.deepStrictEqual(semHardware.registro.filter(([nome]) => nome === 'suporte'), [['suporte', 'prefer-hardware'], ['suporte', 'prefer-software']]);
  assert.strictEqual(semHardware.codificador.escolhida.hardwareAcceleration, 'prefer-software');

  const comHardware = montarH264();
  await comHardware.codificador.start();
  assert.deepStrictEqual(comHardware.registro.filter(([nome]) => nome === 'suporte'), [['suporte', 'prefer-hardware']]);
});

test('o hardware que lança é pulado e o software serve', async () => {
  const { codificador } = montarH264({ codificador: { suporte: ({ hardwareAcceleration }) => (hardwareAcceleration === 'prefer-hardware' ? new Error('quebrou') : { supported: true }) } });
  await codificador.start();
  assert.strictEqual(codificador.escolhida.hardwareAcceleration, 'prefer-software');
});

test('sem nenhum motor aceito, o início falha com a mensagem do H.264', async () => {
  const { codificador, registro } = montarH264({ codificador: { suporte: () => ({ supported: false }) } });
  await assert.rejects(codificador.start(), /não codifica H\.264/);
  assert.strictEqual(registro.some(([nome]) => nome === 'criado'), false);
});

test('sem o VideoEncoder do navegador, o início falha antes de qualquer consulta', async () => {
  const { codificador } = montarH264({ semVideoEncoder: true });
  await assert.rejects(codificador.start(), /WebCodecs \(VideoEncoder\) indisponível/);
});

test('ao ficar pronto, o codificador conta ao registro do app o que escolheu', async () => {
  const { codificador, logs } = montarH264();
  await codificador.start();
  assert.deepStrictEqual(logs, ['encoder H.264 pronto: avc1.4d001f 1280x720 2500kbps prefer-hardware']);
});

test('o descritor sai uma vez só e cada pedaço vira um pacote com o tempo e o tipo', async () => {
  const { codificador, pacotes, descritores } = montarH264();
  await codificador.start();
  const saida = codificador.codificador.saida;
  saida(pedaco({ type: 'key', timestamp: 10 }), { decoderConfig: { description: new Uint8Array([1, 2]).buffer } });
  saida(pedaco({ type: 'delta', timestamp: 20 }), { decoderConfig: { description: new Uint8Array([3, 4]).buffer } });
  assert.deepStrictEqual(descritores.map((descritor) => Array.from(descritor)), [[1, 2]]);
  assert.deepStrictEqual(pacotes.map(({ data, ptsUs, key }) => [Array.from(data), ptsUs, key]), [[[7, 8, 9], 10, true], [[7, 8, 9], 20, false]]);
  assert.strictEqual(codificador.frames, 2);
});

test('um pedaço sem descritor não envia descritor', async () => {
  const { codificador, descritores, pacotes } = montarH264();
  await codificador.start();
  codificador.codificador.saida(pedaco(), undefined);
  codificador.codificador.saida(pedaco(), { decoderConfig: {} });
  assert.strictEqual(descritores.length, 0);
  assert.strictEqual(pacotes.length, 2);
});

test('o erro do navegador chega a quem pediu o codificador', async () => {
  const { codificador, falhas } = montarH264();
  await codificador.start();
  const erro = new Error('placa');
  codificador.codificador.erro(erro);
  assert.deepStrictEqual(falhas, [erro]);
});

test('o primeiro quadro é chave e as chaves seguintes vêm no intervalo pedido', async () => {
  const { codificador, registro } = montarH264();
  await codificador.start();
  for (let quadro = 0; quadro < QUADROS_ATE_A_CHAVE + 2; quadro++) codificador.push({}, quadro);
  const chaves = registro.filter(([nome]) => nome === 'encode').map(([, tempo, chave]) => [tempo, chave]).filter(([, chave]) => chave).map(([tempo]) => tempo);
  assert.deepStrictEqual(chaves, [0, QUADROS_ATE_A_CHAVE]);
});

test('pedir uma chave faz o quadro seguinte ser chave e só ele', async () => {
  const { codificador, registro } = montarH264();
  await codificador.start();
  codificador.push({}, 1);
  codificador.push({}, 2);
  codificador.requestKey();
  codificador.push({}, 3);
  codificador.push({}, 4);
  assert.deepStrictEqual(registro.filter(([nome]) => nome === 'encode').map(([, , chave]) => chave), [true, false, true, false]);
});

test('com a fila do codificador cheia o quadro é descartado e contado como atrasado', async () => {
  const { codificador, registro, R } = montarH264();
  await codificador.start();
  codificador.codificador.encodeQueueSize = FILA_CHEIA;
  codificador.push({}, 1);
  assert.strictEqual(R.lagged, 1);
  assert.strictEqual(registro.some(([nome]) => nome === 'encode'), false);
  codificador.codificador.encodeQueueSize = FILA_CHEIA - 1;
  codificador.push({}, 2);
  assert.strictEqual(R.lagged, 1);
  assert.strictEqual(registro.filter(([nome]) => nome === 'encode').length, 1);
});

test('o quadro do navegador é fechado mesmo quando a codificação lança', async () => {
  const { codificador, registro } = montarH264({ codificador: { encodeFalha: true } });
  await codificador.start();
  assert.throws(() => codificador.push({}, 1), /encode falhou/);
  assert.strictEqual(registro.filter(([nome]) => nome === 'fechou').length, 1);
});

test('antes de iniciar e depois de parar o push não faz nada', async () => {
  const { codificador, registro } = montarH264();
  codificador.push({}, 1);
  await codificador.start();
  await codificador.stop();
  codificador.push({}, 2);
  assert.strictEqual(registro.some(([nome]) => nome === 'encode'), false);
});

test('o bitrate novo reconfigura o codificador, o repetido não, e a falha vai ao registro', async () => {
  const { codificador, registro, logs } = montarH264();
  await codificador.start();
  codificador.updateBitrate(2500);
  codificador.updateBitrate(1800);
  codificador.updateBitrate(1800);
  assert.deepStrictEqual(registro.filter(([nome]) => nome === 'configure').map(([, , bitrate]) => bitrate), [2500000, 1800000]);

  const quebrado = montarH264({ codificador: { configurarFalha: true } });
  await quebrado.codificador.start();
  quebrado.codificador.updateBitrate(900);
  assert.deepStrictEqual(quebrado.logs.slice(-1), ['updateBitrate: recusou']);
  assert.strictEqual(logs.length, 1);
});

test('parar descarrega e fecha, e erros do navegador ao parar são engolidos', async () => {
  const limpo = montarH264();
  await limpo.codificador.start();
  await limpo.codificador.stop();
  assert.deepStrictEqual(limpo.registro.slice(-2), [['flush'], ['close']]);
  assert.strictEqual(limpo.codificador.codificador, null);

  const quebrado = montarH264({ codificador: { flushFalha: true, closeFalha: true } });
  await quebrado.codificador.start();
  await quebrado.codificador.stop();
  assert.strictEqual(quebrado.codificador.codificador, null);
  await quebrado.codificador.stop();
});

function montarJpeg({ resposta = { ok: true }, bytes = 4, blobNulo = false } = {}) {
  const enviados = [];
  const falhas = [];
  const bridge = { invoke: async (canal, dados) => { enviados.push([canal, Array.from(dados)]); return typeof resposta === 'function' ? resposta() : resposta; } };
  const base = montar({ bridge });
  const codificador = new base.JpegEncoder((erro) => falhas.push(erro.message));
  const pedidos = [];
  const canvas = { toBlob: (aoTerminar, tipo, qualidade) => pedidos.push({ aoTerminar, tipo, qualidade }) };
  const blob = blobNulo ? null : { size: bytes, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer };
  return { codificador, enviados, falhas, canvas, pedidos, blob };
}

test('o JPEG repassa a proporção que o iPhone pediu na resposta e devolve null quando não pediu', async () => {
  const pedidas = [];
  let resposta = { ok: true, proporcao: { w: 1080, h: 1920 } };
  const bridge = { invoke: async () => resposta };
  const base = montar({ bridge });
  const codificador = new base.JpegEncoder(() => {}, (proporcao) => pedidas.push(proporcao));
  const pedidos = [];
  const canvas = { toBlob: (aoTerminar) => pedidos.push(aoTerminar) };
  const blob = { size: 4, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer };
  codificador.push(canvas);
  await pedidos[0](blob);
  await esperar();
  resposta = { ok: true };
  codificador.push(canvas);
  await pedidos[1](blob);
  await esperar();
  assert.deepStrictEqual(pedidas, [{ w: 1080, h: 1920 }, null]);
});

test('o JPEG sem ouvinte da proporção continua enviando, e uma falha do envio não repassa proporção', async () => {
  const { codificador, canvas, pedidos, blob } = montarJpeg({ resposta: { ok: true, proporcao: { w: 720, h: 1280 } } });
  codificador.push(canvas);
  await pedidos[0].aoTerminar(blob);
  await esperar();
  assert.strictEqual(codificador.frames, 1);
  const pedidas = [];
  const base = montar({ bridge: { invoke: async () => ({ ok: false, error: 'x' }) } });
  const falho = new base.JpegEncoder(() => {}, (proporcao) => pedidas.push(proporcao));
  const fila = [];
  falho.push({ toBlob: (aoTerminar) => fila.push(aoTerminar) });
  await fila[0](blob);
  await esperar();
  assert.deepStrictEqual(pedidas, []);
});

test('o JPEG repassa a câmera que a ponte disse; sem câmera na resposta não avisa', async () => {
  const cameras = [];
  let resposta = { ok: true, camera: 'frontal' };
  const base = montar({ bridge: { invoke: async () => resposta } });
  const codificador = new base.JpegEncoder(() => {}, () => {}, (camera) => cameras.push(camera));
  const pedidos = [];
  const canvas = { toBlob: (aoTerminar) => pedidos.push(aoTerminar) };
  const blob = { size: 4, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer };
  codificador.push(canvas);
  await pedidos[0](blob);
  await esperar();
  resposta = { ok: true };
  codificador.push(canvas);
  await pedidos[1](blob);
  await esperar();
  assert.deepStrictEqual(cameras, ['frontal']);
  assert.strictEqual(codificador.frames, 2);
});

test('o JPEG pede o quadro ao canvas a 85 % e envia ao iPhone pelo USB', async () => {
  const { codificador, enviados, canvas, pedidos, blob } = montarJpeg();
  codificador.push(canvas);
  assert.deepStrictEqual([pedidos[0].tipo, pedidos[0].qualidade], ['image/jpeg', 0.85]);
  await pedidos[0].aoTerminar(blob);
  await esperar();
  assert.deepStrictEqual(enviados, [['camlive:frame', [1, 2, 3, 4]]]);
  assert.strictEqual(codificador.frames, 1);
});

test('enquanto um quadro está a caminho o seguinte é ignorado', async () => {
  const { codificador, canvas, pedidos, blob } = montarJpeg();
  codificador.push(canvas);
  codificador.push(canvas);
  assert.strictEqual(pedidos.length, 1);
  await pedidos[0].aoTerminar(blob);
  await esperar();
  codificador.push(canvas);
  assert.strictEqual(pedidos.length, 2);
});

test('o quadro de mais de 2 MB, ou que o navegador não gerou, para a transmissão com aviso', async () => {
  const grande = montarJpeg({ bytes: 2 * 1024 * 1024 + 1 });
  grande.codificador.push(grande.canvas);
  await grande.pedidos[0].aoTerminar(grande.blob);
  assert.deepStrictEqual(grande.falhas, ['Quadro grande demais. Reduza a resolução do CAM LIVE.']);
  assert.strictEqual(grande.enviados.length, 0);

  const nulo = montarJpeg({ blobNulo: true });
  nulo.codificador.push(nulo.canvas);
  await nulo.pedidos[0].aoTerminar(nulo.blob);
  assert.deepStrictEqual(nulo.falhas, ['Quadro grande demais. Reduza a resolução do CAM LIVE.']);
});

test('a recusa do iPhone vira o aviso dele, ou o aviso padrão do USB', async () => {
  const comMotivo = montarJpeg({ resposta: { ok: false, error: 'o iPhone desconectou' } });
  comMotivo.codificador.push(comMotivo.canvas);
  await comMotivo.pedidos[0].aoTerminar(comMotivo.blob);
  assert.deepStrictEqual(comMotivo.falhas, ['o iPhone desconectou']);

  const semResposta = montarJpeg({ resposta: null });
  semResposta.codificador.push(semResposta.canvas);
  await semResposta.pedidos[0].aoTerminar(semResposta.blob);
  assert.deepStrictEqual(semResposta.falhas, ['Falha ao enviar a imagem pelo USB.']);
  assert.strictEqual(semResposta.codificador.frames, 0);
});

test('depois de parar, o quadro que chega não é enviado nem acusa erro', async () => {
  const { codificador, enviados, falhas, canvas, pedidos, blob } = montarJpeg({ resposta: { ok: false } });
  codificador.push(canvas);
  await codificador.stop();
  await pedidos[0].aoTerminar(blob);
  await esperar();
  assert.deepStrictEqual([enviados.length, falhas.length], [0, 0]);
  codificador.push(canvas);
  assert.strictEqual(pedidos.length, 1);
});

test('o JPEG não tem chave para pedir e começa sem esperar nada', async () => {
  const { codificador } = montarJpeg();
  assert.strictEqual(await codificador.start(), undefined);
  assert.strictEqual(codificador.requestKey(), undefined);
});
