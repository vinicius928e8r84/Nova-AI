'use strict';

const OTIMO = 'optimal';
const RESOLUCAO_AUTOMATICA = 'Based on User-Agent';
const FUSO_PADRAO = 'Asia/Dubai';
const LATITUDE_PADRAO = 25.2048;
const LONGITUDE_PADRAO = 55.2708;
const IDIOMA_PADRAO = 'en-AE';
const HORAS_PADRAO_DE_DESLOCAMENTO = 4;
const ROTULO_GMT_PADRAO = 'GMT+0400 (Gulf Standard Time)';
const SUFIXO_DO_FUSO_PERSONALIZADO = ' (Custom Timezone)';
const IDIOMAS_DE_RESERVA = ['en-US', 'en'];
const SUFIXO_DO_ACCEPT_LANGUAGE = ';q=0.9,en;q=0.8';
const MINUTOS_POR_HORA = 60;
const MILISSEGUNDOS_POR_MINUTO = 60000;

const TAMANHO_DE_COMPUTADOR = { largura: 1920, altura: 1080 };
const TAMANHO_DE_CELULAR = { largura: 412, altura: 915 };
const TAMANHO_DE_MAC = { largura: 1440, altura: 900 };
const CAMERA_DE_CELULAR = { largura: 1080, altura: 1920 };
const PLATAFORMAS_DE_CELULAR = new Set(['android', 'ios']);
const TAMANHO_PELA_PLATAFORMA = new Map([['android', TAMANHO_DE_CELULAR], ['ios', TAMANHO_DE_CELULAR], ['mac', TAMANHO_DE_MAC]]);

const SEM_PROXY = { esquema: '', servidor: '', usuario: '', senha: '' };
const ESQUEMA_NO_COMECO = /^(http|https|socks5|socks5h):\/\/(.*)$/i;

const temValor = (valor) => valor !== undefined && valor !== null;

function valorFixo(valor, atual) {
  return valor && valor !== OTIMO ? valor : atual;
}

function deslocamentoDoFuso(timeZone) {
  try {
    const data = new Date();
    const local = data.toLocaleString('en-US', { timeZone, hour12: false });
    const utc = data.toLocaleString('en-US', { timeZone: 'UTC', hour12: false });
    const diferenca = new Date(local).getTime() - new Date(utc).getTime();
    return -Math.round(diferenca / MILISSEGUNDOS_POR_MINUTO);
  } catch (_) {
    return 0;
  }
}

function rotuloGmt(deslocamento) {
  const real = -deslocamento;
  const minutosAbsolutos = Math.abs(real);
  const horas = Math.floor(minutosAbsolutos / MINUTOS_POR_HORA);
  const minutos = minutosAbsolutos % MINUTOS_POR_HORA;
  const sinal = real >= 0 ? '+' : '-';
  return 'GMT' + sinal + String(horas).padStart(2, '0') + String(minutos).padStart(2, '0');
}

function localDaInterface(regional) {
  return {
    fuso: valorFixo(regional.timezone, FUSO_PADRAO),
    latitude: regional.lat !== undefined ? regional.lat : LATITUDE_PADRAO,
    longitude: regional.lng !== undefined ? regional.lng : LONGITUDE_PADRAO,
    idioma: valorFixo(regional.language, IDIOMA_PADRAO),
  };
}

const pedeLocalPelaRede = (perfil) => [perfil.timezone, perfil.locale, perfil.locationMode].includes(OTIMO);
const sabeConsultarOLocal = (farm) => Boolean(farm) && typeof farm.getOptimalGeoDetails === 'function';

async function consultarLocalPelaRede(perfil, farm) {
  if (!pedeLocalPelaRede(perfil) || !sabeConsultarOLocal(farm)) return null;
  console.info('[GlobalSpoof] Fetching optimal geo details via proxy/IP...');
  const geo = await farm.getOptimalGeoDetails(perfil);
  if (geo) console.info('[GlobalSpoof] Retrieved optimal geo details:', geo);
  return geo;
}

function localPelaRede(local, perfil, geo) {
  if (!geo) return local;
  const pelaRede = { ...local };
  if (perfil.timezone === OTIMO) pelaRede.fuso = geo.timezone;
  if (perfil.locationMode === OTIMO) Object.assign(pelaRede, { latitude: geo.lat, longitude: geo.lng });
  if (perfil.locale === OTIMO) pelaRede.idioma = geo.locale;
  return pelaRede;
}

function localDoPerfil(local, perfil) {
  const doPerfil = { ...local, fuso: valorFixo(perfil.timezone, local.fuso) };
  if (perfil.locationMode === 'custom' && temValor(perfil.latitude)) doPerfil.latitude = perfil.latitude;
  if (perfil.locationMode === 'custom' && temValor(perfil.longitude)) doPerfil.longitude = perfil.longitude;
  doPerfil.idioma = valorFixo(perfil.locale, doPerfil.idioma);
  return doPerfil;
}

function deslocamentoDoRegional(regional, fuso) {
  if (fuso) return deslocamentoDoFuso(fuso);
  const horas = regional.utcOffset !== undefined ? regional.utcOffset : HORAS_PADRAO_DE_DESLOCAMENTO;
  return -Math.round(horas * MINUTOS_POR_HORA);
}

function rotuloGmtDoRegional(regional, fuso, deslocamento) {
  if (fuso) return `${rotuloGmt(deslocamento)}${SUFIXO_DO_FUSO_PERSONALIZADO}`;
  return regional.gmtLabel || ROTULO_GMT_PADRAO;
}

function idiomasDoNavegador(idioma) {
  const idiomas = [idioma];
  if (idioma.includes('-')) idiomas.push(idioma.split('-')[0]);
  for (const reserva of IDIOMAS_DE_RESERVA) {
    if (!idiomas.includes(reserva)) idiomas.push(reserva);
  }
  return { idiomas, acceptLanguage: idiomas.join(',') + SUFIXO_DO_ACCEPT_LANGUAGE };
}

async function resolverIdentidade(regional, perfil, farm) {
  const doRegional = localDaInterface(regional);
  const geo = await consultarLocalPelaRede(perfil, farm);
  const local = localDoPerfil(localPelaRede(doRegional, perfil, geo), perfil);
  const deslocamento = deslocamentoDoRegional(regional, local.fuso);
  return {
    ...local,
    deslocamento,
    rotuloGmt: rotuloGmtDoRegional(regional, local.fuso, deslocamento),
    ...idiomasDoNavegador(local.idioma),
  };
}

function proxyComCredenciais(texto) {
  const [credenciais, servidor] = texto.split('@');
  if (!credenciais.includes(':')) return { servidor, usuario: credenciais, senha: '' };
  const [usuario, senha] = credenciais.split(':');
  return { servidor, usuario, senha };
}

function proxySemCredenciais(texto) {
  const partes = texto.split(':');
  if (partes.length !== 4) return { servidor: texto, usuario: '', senha: '' };
  return { servidor: `${partes[0]}:${partes[1]}`, usuario: partes[2], senha: partes[3] };
}

function separarEsquema(texto) {
  const achado = ESQUEMA_NO_COMECO.exec(texto);
  return achado ? { esquema: achado[1].toLowerCase(), resto: achado[2] } : { esquema: '', resto: texto };
}

function lerProxy(texto) {
  const limpo = texto ? texto.trim() : '';
  if (!limpo) return SEM_PROXY;
  const { esquema, resto } = separarEsquema(limpo);
  const lido = resto.includes('@') ? proxyComCredenciais(resto) : proxySemCredenciais(resto);
  return { ...lido, esquema };
}

function ehCelular(perfil) {
  return PLATAFORMAS_DE_CELULAR.has(perfil.platform);
}

function medidasDaResolucao(texto) {
  if (!texto || texto === RESOLUCAO_AUTOMATICA) return null;
  if (!texto.includes('x')) return null;
  const [largura, altura] = texto.split('x').map(Number);
  if (Number.isNaN(largura) || Number.isNaN(altura)) return null;
  return { largura, altura };
}

function tamanhoDaJanela(perfil) {
  const daPlataforma = TAMANHO_PELA_PLATAFORMA.get(perfil.platform) || TAMANHO_DE_COMPUTADOR;
  return medidasDaResolucao(perfil.screenResolution) || daPlataforma;
}

function tamanhoDaCamera(perfil, janela) {
  return ehCelular(perfil) ? CAMERA_DE_CELULAR : janela;
}

module.exports = { resolverIdentidade, lerProxy, ehCelular, tamanhoDaJanela, tamanhoDaCamera, RESOLUCAO_AUTOMATICA };
