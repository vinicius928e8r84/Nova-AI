'use strict';

const METODOS_DE_DATA = ['Date', 'Day', 'FullYear', 'Hours', 'Milliseconds', 'Minutes', 'Month', 'Seconds'];
const SEM_SETTER_DE_DIA = new Set(['Day']);

const ALVOS = [
  'Object#getOwnPropertyNames',
  'Function.prototype#toString',
  ...['webdriver', 'platform', 'hardwareConcurrency', 'deviceMemory', 'language', 'languages', 'maxTouchPoints'].map((chave) => `Navigator.prototype#${chave}`),
  'navigator#doNotTrack',
  'window#doNotTrack',
  'window#frames',
  'Intl#DateTimeFormat',
  'Intl.DateTimeFormat#supportedLocalesOf',
  'Intl.DateTimeFormat.prototype#resolvedOptions',
  'Date.prototype#getTimezoneOffset',
  ...METODOS_DE_DATA.map((nome) => `Date.prototype#get${nome}`),
  ...METODOS_DE_DATA.filter((nome) => !SEM_SETTER_DE_DIA.has(nome)).map((nome) => `Date.prototype#set${nome}`),
  'Date.prototype#toString',
  'Date.prototype#toTimeString',
  'Date.prototype#toDateString',
  'navigator.geolocation#getCurrentPosition',
  'navigator.geolocation#watchPosition',
  'WebGLRenderingContext.prototype#getParameter',
  'WebGLRenderingContext.prototype#readPixels',
  'WebGL2RenderingContext.prototype#getParameter',
  'WebGL2RenderingContext.prototype#readPixels',
  'MediaStreamTrack.prototype#getSettings',
  'MediaStreamTrack.prototype#getCapabilities',
  'MediaStreamTrack.prototype#label',
  'MediaStreamTrack.prototype#id',
  'MediaDevices.prototype#enumerateDevices',
  'MediaDevices.prototype#getUserMedia',
  'navigator.mediaDevices#getUserMedia',
  'HTMLCanvasElement.prototype#toDataURL',
  'CanvasRenderingContext2D.prototype#getImageData',
  'Element.prototype#getBoundingClientRect',
  'BaseAudioContext.prototype#createOscillator',
  'AudioBuffer.prototype#getChannelData',
  'SpeechSynthesis.prototype#getVoices',
  'window#fetch',
  'XMLHttpRequest.prototype#open',
  'HTMLIFrameElement.prototype#contentWindow',
];

function caminhoAte(caminho) {
  return caminho.split('.').reduce((atual, parte) => (atual === undefined || atual === null ? undefined : atual[parte]), globalThis);
}

function tentar(acao) {
  try {
    return acao();
  } catch (erro) {
    return { erro: erro.name, mensagem: erro.message };
  }
}

async function tentarEsperando(acao) {
  try {
    return await acao();
  } catch (erro) {
    return { erro: erro.name, mensagem: erro.message };
  }
}

function descreverFuncao(funcao) {
  if (typeof funcao !== 'function') return funcao === undefined ? null : typeof funcao;
  const texto = Function.prototype.toString.call(funcao);
  const aparentaNativo = texto.includes('[native code]');
  return { nome: funcao.name, aridade: funcao.length, aparentaNativo, texto: aparentaNativo ? texto : undefined };
}

function descreverPropriedade(dono, chave) {
  if (!dono) return null;
  const descritor = Object.getOwnPropertyDescriptor(dono, chave);
  if (!descritor) return null;
  const { enumerable, configurable } = descritor;
  if ('value' in descritor) return { tipo: 'valor', writable: descritor.writable, enumerable, configurable, funcao: descreverFuncao(descritor.value) };
  return { tipo: 'acessor', enumerable, configurable, leitor: descreverFuncao(descritor.get), escritor: descreverFuncao(descritor.set) };
}

function tabelaDosAlvos(alvos) {
  const tabela = {};
  for (const alvo of alvos) {
    const [caminho, chave] = alvo.split('#');
    tabela[alvo] = tentar(() => descreverPropriedade(caminhoAte(caminho), chave));
  }
  return tabela;
}

function anotarConsole(anotacoes) {
  const originais = {};
  for (const nivel of ['log', 'info', 'debug', 'warn', 'error']) {
    originais[nivel] = console[nivel];
    console[nivel] = (...partes) => anotacoes.push([nivel, partes.map(String).join(' ')]);
  }
  return () => Object.assign(console, originais);
}

function valoresDoNavigator() {
  const doNavigator = {};
  for (const chave of ['platform', 'hardwareConcurrency', 'deviceMemory', 'webdriver', 'language', 'maxTouchPoints', 'doNotTrack']) {
    doNavigator[chave] = tentar(() => navigator[chave]);
  }
  doNavigator.languages = tentar(() => [...navigator.languages]);
  doNavigator.doNotTrackDaJanela = tentar(() => window.doNotTrack);
  doNavigator.nomesComRastroDoChrome = Object.getOwnPropertyNames({ cdc_abc123_: 1, normal: 2 });
  return doNavigator;
}

function valoresDoRelogio() {
  const momento = new Date(Date.UTC(2026, 10, 27, 12, 34, 56, 789));
  const lidos = { deslocamento: momento.getTimezoneOffset() };
  for (const nome of ['Date', 'Day', 'FullYear', 'Hours', 'Milliseconds', 'Minutes', 'Month', 'Seconds']) lidos[`get${nome}`] = momento[`get${nome}`]();
  Object.assign(lidos, { toString: momento.toString(), toTimeString: momento.toTimeString(), toDateString: momento.toDateString() });
  return lidos;
}

function valoresDasEscritasDeData() {
  const escritas = {};
  const gravacoes = { setDate: 3, setFullYear: 2030, setHours: 5, setMilliseconds: 11, setMinutes: 7, setMonth: 0, setSeconds: 9 };
  for (const [metodo, valor] of Object.entries(gravacoes)) {
    const momento = new Date(Date.UTC(2026, 10, 27, 12, 34, 56, 789));
    escritas[metodo] = { devolvido: momento[metodo](valor), tempo: momento.getTime() };
  }
  return escritas;
}

function valoresDeIntl() {
  const comOpcoes = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', hour12: false });
  return {
    semArgumentos: tentar(() => new Intl.DateTimeFormat().resolvedOptions()).timeZone,
    idiomaSemArgumentos: tentar(() => new Intl.DateTimeFormat().resolvedOptions()).locale,
    idiomaPedido: tentar(() => new Intl.DateTimeFormat('pt-BR').resolvedOptions()).locale,
    formatado: comOpcoes.format(new Date(Date.UTC(2026, 10, 27, 12, 34, 56))),
    suportados: Intl.DateTimeFormat.supportedLocalesOf(['en-US']),
    ehInstancia: comOpcoes instanceof Intl.DateTimeFormat,
  };
}

function posicaoDe(chamar) {
  return new Promise((resolver) => {
    const identificador = chamar((posicao) => resolver({ coords: posicao.coords, temCarimbo: typeof posicao.timestamp }));
    if (identificador) clearInterval(identificador);
  });
}

async function valoresDaGeolocalizacao() {
  const geo = navigator.geolocation;
  return {
    atual: await tentarEsperando(() => posicaoDe((retorno) => geo.getCurrentPosition(retorno))),
    acompanhada: await tentarEsperando(() => posicaoDe((retorno) => geo.watchPosition(retorno))),
    semFuncao: tentar(() => geo.watchPosition()),
  };
}

function valoresDoWebgl() {
  const contexto = document.createElement('canvas').getContext('webgl');
  if (!contexto) return { semWebgl: true };
  const pixels = new Uint8Array(16);
  contexto.readPixels(0, 0, 2, 2, contexto.RGBA, contexto.UNSIGNED_BYTE, pixels);
  return {
    renderizador: contexto.getParameter(37446),
    fabricante: contexto.getParameter(37445),
    renderizadorPadrao: contexto.getParameter(7937),
    fabricantePadrao: contexto.getParameter(7936),
    versao: typeof contexto.getParameter(7938),
    pixels: [...pixels],
  };
}

function valoresDoCanvas() {
  const tela = document.createElement('canvas');
  tela.width = 4;
  tela.height = 2;
  const contexto = tela.getContext('2d');
  const antes = descreverFuncao(contexto.fillText);
  const url = tela.toDataURL();
  const depois = descreverFuncao(contexto.fillText);
  contexto.fillText('a', 0, 0);
  const dados = contexto.getImageData(0, 0, 4, 2).data;
  return { prefixoDaUrl: url.slice(0, 14), fillTextAntes: antes, fillTextDepois: depois, estiloDepoisDoTexto: contexto.fillStyle, dados: [...dados] };
}

function valoresDoRetangulo() {
  const retangulo = document.createElement('div').getBoundingClientRect();
  return { largura: tentar(() => typeof retangulo.width), altura: tentar(() => typeof retangulo.height), valorDaLargura: tentar(() => retangulo.width) };
}

function valoresDoAudio() {
  const contexto = new OfflineAudioContext(1, 128, 44100);
  const oscilador = contexto.createOscillator();
  oscilador.frequency.value = 440;
  const canal = contexto.createBuffer(1, 100, 44100).getChannelData(0);
  return { frequencia: oscilador.frequency.value, amostras: [...canal.slice(0, 6)], ruidoDeAmostra: canal[49] };
}

function valoresDasVozes() {
  return { quantidade: speechSynthesis.getVoices().length };
}

async function valoresDeRede() {
  const alvo = 'http://127.0.0.1:9/x';
  const aberto = tentar(() => new XMLHttpRequest().open('GET', alvo));
  const buscado = await tentarEsperando(() => fetch(alvo));
  return { xhr: aberto, fetch: buscado instanceof Response ? 'resposta' : buscado };
}

function descreverDispositivo(dispositivo) {
  const rotulo = Object.getOwnPropertyDescriptor(dispositivo, 'label');
  return { tipo: dispositivo.kind, rotulo: dispositivo.label, id: dispositivo.deviceId, grupo: dispositivo.groupId, rotuloEhPropriedadeDoObjeto: Boolean(rotulo) };
}

async function valoresDosDispositivos() {
  const lista = await navigator.mediaDevices.enumerateDevices();
  return lista.map(descreverDispositivo);
}

function descreverTrilha(trilha) {
  return { tipo: trilha.kind, rotulo: trilha.label, id: trilha.id, ajustes: trilha.getSettings(), capacidades: tentar(() => trilha.getCapabilities()) };
}

async function valoresDaCamera(pedido) {
  const fluxo = await navigator.mediaDevices.getUserMedia(pedido);
  const trilhas = fluxo.getTracks().map(descreverTrilha);
  fluxo.getTracks().forEach((trilha) => trilha.stop());
  return trilhas;
}

async function valoresDosPedidosDaCamera(dispositivos) {
  const virtual = dispositivos.find((item) => item.tipo === 'videoinput');
  const pedidos = {
    verdadeiro: { video: true },
    exato: { video: { deviceId: { exact: virtual.id } } },
    desejado: { video: { deviceId: { ideal: virtual.id } } },
    simples: { video: { deviceId: virtual.id } },
    outroId: { video: { deviceId: { exact: 'outro-id' } } },
    comAudio: { video: true, audio: true },
  };
  const lidos = {};
  for (const [nome, pedido] of Object.entries(pedidos)) lidos[nome] = await tentarEsperando(() => valoresDaCamera(pedido));
  return lidos;
}

function valoresDoQuadro() {
  const quadro = document.createElement('iframe');
  document.body.appendChild(quadro);
  const janela = quadro.contentWindow;
  const lidos = { plataforma: janela.navigator.platform, aplicado: Boolean(janela.__nova_stealth_applied), fusoDoQuadro: new janela.Intl.DateTimeFormat().resolvedOptions().timeZone };
  lidos.quadrosDaJanela = tentar(() => window.frames[0].navigator.platform);
  lidos.frameEhAJanela = window.frames === window;
  quadro.remove();
  return lidos;
}

function nomesDoRastro() {
  return Object.getOwnPropertyNames(window).filter((nome) => /^_[A-Za-z]/.test(nome) || nome === 'applyStealth' || nome.startsWith('__nova')).sort();
}

async function sondar(alvos) {
  const anotacoes = [];
  const restaurar = anotarConsole(anotacoes);
  const lidos = { alvos: tabelaDosAlvos(alvos) };
  try {
    lidos.navigator = valoresDoNavigator();
    lidos.relogio = tentar(valoresDoRelogio);
    lidos.escritasDeData = tentar(valoresDasEscritasDeData);
    lidos.intl = tentar(valoresDeIntl);
    lidos.geolocalizacao = await valoresDaGeolocalizacao();
    lidos.webgl = tentar(valoresDoWebgl);
    lidos.canvas = tentar(valoresDoCanvas);
    lidos.retangulo = tentar(valoresDoRetangulo);
    lidos.audio = tentar(valoresDoAudio);
    lidos.vozes = tentar(valoresDasVozes);
    lidos.rede = await valoresDeRede();
    lidos.dispositivos = await tentarEsperando(valoresDosDispositivos);
    lidos.camera = await tentarEsperando(() => valoresDosPedidosDaCamera(lidos.dispositivos));
    lidos.quadro = tentar(valoresDoQuadro);
    lidos.rastroNaJanela = nomesDoRastro();
  } finally {
    restaurar();
  }
  lidos.console = anotacoes;
  return lidos;
}

const FUNCOES_DA_SONDA = [
  caminhoAte, tentar, tentarEsperando, descreverFuncao, descreverPropriedade, tabelaDosAlvos, anotarConsole, valoresDoNavigator, valoresDoRelogio,
  valoresDasEscritasDeData, valoresDeIntl, posicaoDe, valoresDaGeolocalizacao, valoresDoWebgl, valoresDoCanvas, valoresDoRetangulo, valoresDoAudio,
  valoresDasVozes, valoresDeRede, descreverDispositivo, valoresDosDispositivos, descreverTrilha, valoresDaCamera, valoresDosPedidosDaCamera,
  valoresDoQuadro, nomesDoRastro, sondar,
];

function textoDaSonda() {
  const definicoes = FUNCOES_DA_SONDA.map(String).join('\n');
  return `(async function () {\n${definicoes}\nreturn sondar(${JSON.stringify(ALVOS)});\n})()`;
}

module.exports = { ALVOS, textoDaSonda };
