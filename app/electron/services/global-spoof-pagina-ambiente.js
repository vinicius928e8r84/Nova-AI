'use strict';

function tentar(secao) {
  try {
    return secao();
  } catch (_) {
    return undefined;
  }
}

function ehMarcaDoDriver(nome) {
  return typeof nome === 'string' && /cdc_[a-zA-Z0-9]+_/.test(nome);
}

function apagarPropriedadesDoDriver() {
  for (const nome in window) {
    if (ehMarcaDoDriver(nome)) tentar(() => delete window[nome]);
  }
}

function esconderPropriedadesDoDriver() {
  const original = Object.getOwnPropertyNames;
  Object.getOwnPropertyNames = function (objeto) {
    return original(objeto).filter((nome) => !ehMarcaDoDriver(nome));
  };
}

function forcarWebdriverFalso() {
  Object.defineProperty(Object.getPrototypeOf(navigator), 'webdriver', {
    get: () => false,
    configurable: true,
    enumerable: true,
  });
}

function apagarMarcasDeNavegador() {
  tentar(() => delete window.vivaldi);
  tentar(() => delete window.Brave);
  tentar(() => navigator.brave && delete navigator.brave);
}

function removerSeForDoVivaldi(no) {
  if (typeof no.id === 'string' && no.id.includes('vivaldi')) tentar(() => no.remove());
}

function vigiarElementosDoVivaldi() {
  const observador = new MutationObserver((mutacoes) => {
    for (const mutacao of mutacoes) mutacao.addedNodes.forEach(removerSeForDoVivaldi);
  });
  observador.observe(document.documentElement, { childList: true, subtree: true });
}

function limparRastroDoDriver() {
  tentar(apagarPropriedadesDoDriver);
  tentar(esconderPropriedadesDoDriver);
  tentar(forcarWebdriverFalso);
  tentar(apagarMarcasDeNavegador);
  tentar(vigiarElementosDoVivaldi);
}

function nomeDeFuncaoMascarado(nome) {
  const nomes = ['enumerateDevices', 'getUserMedia', 'getParameter', 'getCurrentPosition', 'readPixels', 'getChannelData', 'getBoundingClientRect', 'getVoices', 'getSettings', 'getCapabilities', 'watchPosition', 'getImageData', 'toDataURL', 'createOscillator', 'fetch', 'open', 'getTimezoneOffset', 'resolvedOptions'];
  return nomes.includes(nome) || ['get', 'set'].some((prefixo) => nome.startsWith(prefixo));
}

function textoMascarado(funcao, texto) {
  if (texto.indexOf('[native code]') !== -1 || !funcao.name) return texto;
  return nomeDeFuncaoMascarado(funcao.name) ? 'function ' + funcao.name + '() { [native code] }' : texto;
}

function mascararToString(janela) {
  if (janela.__nova_toString_hooked) return;
  janela.__nova_toString_hooked = true;
  const original = janela.Function.prototype.toString;
  janela.Function.prototype.toString = function toString() {
    if (this === janela.Function.prototype.toString) return 'function toString() { [native code] }';
    return textoMascarado(this, original.call(this));
  };
}

function trocarFormatadorDeData(janela, cfg) {
  const original = janela.Intl.DateTimeFormat;
  const lerOpcoes = original.prototype.resolvedOptions;
  original.prototype.resolvedOptions = function () {
    const resultado = lerOpcoes.apply(this, arguments);
    resultado.timeZone = cfg.fuso;
    resultado.locale = cfg.idioma;
    return resultado;
  };
  janela.Intl.DateTimeFormat = function (locales, options) {
    const opcoes = Object.assign({}, options);
    if (!opcoes.timeZone) opcoes.timeZone = cfg.fuso;
    return new original(locales || cfg.idiomas, opcoes);
  };
  janela.Intl.DateTimeFormat.prototype = original.prototype;
  janela.Intl.DateTimeFormat.supportedLocalesOf = original.supportedLocalesOf;
  return original;
}

function trocarLeitoresDeData(Data, deslocar) {
  const metodos = ['getDate', 'getDay', 'getFullYear', 'getHours', 'getMilliseconds', 'getMinutes', 'getMonth', 'getSeconds'];
  metodos.forEach((metodo) => {
    const metodoUtc = metodo.replace('get', 'getUTC');
    Data.prototype[metodo] = function () {
      return deslocar(this)[metodoUtc]();
    };
  });
}

function trocarEscritoresDeData(Data, deslocar, diferenca) {
  const metodos = ['setDate', 'setFullYear', 'setHours', 'setMilliseconds', 'setMinutes', 'setMonth', 'setSeconds'];
  metodos.forEach((metodo) => {
    const metodoUtc = metodo.replace('set', 'setUTC');
    Data.prototype[metodo] = function () {
      const deslocada = deslocar(this);
      const resultado = deslocada[metodoUtc].apply(deslocada, arguments);
      this.setTime(deslocada.getTime() - diferenca(this) * 60000);
      return resultado;
    };
  });
}

function partesDaData(Formatador, cfg, instancia) {
  const opcoes = { weekday: 'short', year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: cfg.fuso };
  const partes = {};
  new Formatador(cfg.idioma, opcoes).formatToParts(instancia).forEach((parte) => {
    partes[parte.type] = parte.value;
  });
  return partes;
}

function trocarTextosDeData(Data, cfg, Formatador) {
  Data.prototype.toString = function () {
    const p = partesDaData(Formatador, cfg, this);
    return p.weekday + ' ' + p.month + ' ' + p.day + ' ' + p.year + ' ' + p.hour + ':' + p.minute + ':' + p.second + ' ' + cfg.rotuloGmt;
  };
  Data.prototype.toTimeString = function () {
    const opcoes = { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: cfg.fuso };
    return new Formatador(cfg.idioma, opcoes).format(this) + ' ' + cfg.rotuloGmt;
  };
  Data.prototype.toDateString = function () {
    const opcoes = { weekday: 'short', year: 'numeric', month: 'short', day: '2-digit', timeZone: cfg.fuso };
    return new Formatador(cfg.idioma, opcoes).format(this);
  };
}

function trocarDataLocal(janela, cfg, Formatador) {
  const Data = janela.Date;
  const deslocamentoDoSistema = Data.prototype.getTimezoneOffset;
  Data.prototype.getTimezoneOffset = function () {
    return cfg.deslocamento;
  };
  const diferenca = (instancia) => deslocamentoDoSistema.call(instancia) - cfg.deslocamento;
  const deslocar = (instancia) => new Data(instancia.getTime() + diferenca(instancia) * 60000);
  trocarLeitoresDeData(Data, deslocar);
  trocarEscritoresDeData(Data, deslocar, diferenca);
  trocarTextosDeData(Data, cfg, Formatador);
}

function fusoEData(janela, cfg) {
  trocarDataLocal(janela, cfg, trocarFormatadorDeData(janela, cfg));
}

function posicaoFalsa(cfg) {
  return { coords: { latitude: cfg.latitude, longitude: cfg.longitude, accuracy: 15, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() };
}

function geolocalizacao(janela, cfg) {
  const geo = janela.navigator.geolocation;
  if (!geo) return;
  geo.getCurrentPosition = function (success) {
    if (typeof success === 'function') setTimeout(() => success(posicaoFalsa(cfg)), 10);
  };
  geo.watchPosition = function (success) {
    if (typeof success !== 'function') return 0;
    const disparar = () => success(posicaoFalsa(cfg));
    disparar();
    return setInterval(disparar, 5000);
  };
}

function definirLeitor(alvo, nome, valor) {
  Object.defineProperty(alvo, nome, { get: function () { return valor; }, configurable: true });
}

function propriedadesDoNavigator(janela, cfg) {
  const alvo = janela.Navigator && janela.Navigator.prototype ? janela.Navigator.prototype : janela.navigator;
  definirLeitor(alvo, 'platform', cfg.plataforma);
  definirLeitor(alvo, 'hardwareConcurrency', cfg.nucleos);
  definirLeitor(alvo, 'deviceMemory', cfg.memoria);
  definirLeitor(alvo, 'webdriver', undefined);
  definirLeitor(alvo, 'language', cfg.idioma);
  definirLeitor(alvo, 'languages', cfg.idiomas);
  if (cfg.celular) definirLeitor(alvo, 'maxTouchPoints', 10);
}

function trocarGetParameter(proto, cfg) {
  if (!proto || !proto.getParameter) return;
  const original = proto.getParameter;
  Object.defineProperty(proto, 'getParameter', {
    value: function (p) {
      if (p === 37446 || p === 7937) return cfg.gpuRenderizador;
      if (p === 37445 || p === 7936) return cfg.gpuFabricante;
      return original.call(this, p);
    },
    writable: true,
    configurable: true,
  });
}

function gpuDoWebgl(janela, cfg) {
  if (janela.WebGLRenderingContext) trocarGetParameter(janela.WebGLRenderingContext.prototype, cfg);
  if (janela.WebGL2RenderingContext) trocarGetParameter(janela.WebGL2RenderingContext.prototype, cfg);
}

function valorDoRastreio(rastreio) {
  if (rastreio === 'enable') return '1';
  return rastreio === 'disable' ? '0' : null;
}

function rastreioDoNavegador(janela, cfg) {
  const valor = valorDoRastreio(cfg.rastreio);
  if (valor === null) return;
  definirLeitor(janela.navigator, 'doNotTrack', valor);
  definirLeitor(janela.window, 'doNotTrack', valor);
}

function ehEnderecoLocal(url) {
  const texto = String(url || '');
  return texto.includes('127.0.0.1') || texto.includes('localhost');
}

function bloquearXhrLocal(janela) {
  if (!janela.XMLHttpRequest) return;
  const original = janela.XMLHttpRequest.prototype.open;
  janela.XMLHttpRequest.prototype.open = function (method, url) {
    if (ehEnderecoLocal(url)) throw new Error('Connection refused (Port Scan Protection Active)');
    return original.apply(this, arguments);
  };
}

function bloqueioDePortas(janela, cfg) {
  if (cfg.protecaoDePortas !== 'enable' || !janela.fetch) return;
  const original = janela.fetch;
  janela.fetch = function (url, options) {
    if (ehEnderecoLocal(url)) return Promise.reject(new TypeError('Failed to fetch (Port Scan Protection Active)'));
    return original.apply(this, arguments);
  };
  bloquearXhrLocal(janela);
}

module.exports = {
  tentar,
  ehMarcaDoDriver,
  apagarPropriedadesDoDriver,
  esconderPropriedadesDoDriver,
  forcarWebdriverFalso,
  apagarMarcasDeNavegador,
  removerSeForDoVivaldi,
  vigiarElementosDoVivaldi,
  limparRastroDoDriver,
  nomeDeFuncaoMascarado,
  textoMascarado,
  mascararToString,
  trocarFormatadorDeData,
  trocarLeitoresDeData,
  trocarEscritoresDeData,
  partesDaData,
  trocarTextosDeData,
  trocarDataLocal,
  fusoEData,
  posicaoFalsa,
  geolocalizacao,
  definirLeitor,
  propriedadesDoNavigator,
  trocarGetParameter,
  gpuDoWebgl,
  valorDoRastreio,
  rastreioDoNavegador,
  ehEnderecoLocal,
  bloquearXhrLocal,
  bloqueioDePortas,
};
