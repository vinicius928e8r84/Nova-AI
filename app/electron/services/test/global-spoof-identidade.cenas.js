'use strict';

const desktop = { id: 'desktop' };
const iphone = { id: 'iphone-15', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' };
const android = { id: 'pixel-8', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' };

const regional = {
  timezone: 'America/Sao_Paulo', language: 'pt-BR', lat: -23.55, lng: -46.63, utcOffset: -3,
  ip: '203.0.113.30', isp: 'Vivo "Fibra"', org: 'Telefonica Brasil S.A.', asn: 'AS18881',
  country: 'Brazil', countryCode: 'BR', region: 'Sao Paulo', city: 'Sao "Paulo"', gmtLabel: 'GMT-0300 (Brasilia Standard Time)',
};

const geoDeToquio = { timezone: 'Asia/Tokyo', lat: 35.68, lng: 139.69, locale: 'ja-JP' };
const farmComGeo = (geo) => ({ perfis: [], grava: false, geo });
const farmSemGeo = { perfis: [], grava: false };

const abrir = (nome, ajustes) => ({ nome, plataforma: 'win32', registrarIdentidade: true, ...ajustes });
const comPerfil = (nome, perfil, extras = {}) => abrir(nome, { perfil, ajustes: { profile: 'profile_01', device: desktop, regional, ...extras.ajustes }, ...extras.cena });
const comProxy = (nome, proxy) => comPerfil(`proxy ${nome}`, { platform: 'windows', timezone: 'Europe/Lisbon', locale: 'pt-PT', proxy });
const comResolucao = (nome, perfil) => comPerfil(`janela ${nome}`, { timezone: 'Europe/Lisbon', locale: 'pt-PT', ...perfil });
const comIdioma = (nome, locale) => comPerfil(`idioma ${nome}`, { platform: 'windows', timezone: 'Europe/Lisbon', locale });

module.exports = [
  comPerfil('optimal em tudo com o farm devolvendo o geo completo', { timezone: 'optimal', locale: 'optimal', locationMode: 'optimal' }, { cena: { farm: farmComGeo(geoDeToquio) } }),
  comPerfil('optimal só no fuso: o idioma e o local ficam com o regional', { timezone: 'optimal', locale: 'pt-PT' }, { cena: { farm: farmComGeo(geoDeToquio) } }),
  comPerfil('optimal só no idioma', { timezone: 'Europe/Lisbon', locale: 'optimal' }, { cena: { farm: farmComGeo(geoDeToquio) } }),
  comPerfil('optimal só no local', { timezone: 'Europe/Lisbon', locale: 'pt-PT', locationMode: 'optimal' }, { cena: { farm: farmComGeo(geoDeToquio) } }),
  comPerfil('optimal com o farm devolvendo null cai no regional', { timezone: 'optimal', locale: 'optimal', locationMode: 'optimal' }, { cena: { farm: farmComGeo(null) } }),
  comPerfil('optimal com o farm sem o método do geo cai no regional', { timezone: 'optimal', locale: 'optimal', locationMode: 'optimal' }, { cena: { farm: farmSemGeo } }),
  comPerfil('optimal sem farm cai no regional', { timezone: 'optimal', locale: 'optimal', locationMode: 'optimal' }),
  comPerfil('optimal com o geo sem latitude nem longitude deixa o local indefinido', { timezone: 'optimal', locale: 'optimal', locationMode: 'optimal' }, { cena: { farm: farmComGeo({ timezone: 'Europe/Paris', locale: 'fr-FR' }) } }),
  comPerfil('optimal com fuso vazio no geo usa o deslocamento e o rótulo do regional', { timezone: 'optimal', locale: 'pt-PT' }, { cena: { farm: farmComGeo({ timezone: '', lat: 1, lng: 2, locale: 'x' }) } }),
  comPerfil('optimal com geo sem idioma lança TypeError ao montar a lista de idiomas', { timezone: 'optimal', locale: 'optimal' }, { cena: { farm: farmComGeo({ timezone: 'Asia/Tokyo' }) } }),
  comPerfil('sem optimal o farm nem é consultado', { timezone: 'Europe/Lisbon', locale: 'pt-PT' }, { cena: { farm: farmComGeo(geoDeToquio) } }),
  comPerfil('local personalizado com latitude zero vale o zero', { timezone: 'Europe/Lisbon', locale: 'pt-PT', locationMode: 'custom', latitude: 0, longitude: -9.14 }),
  comPerfil('local personalizado com latitude nula e longitude definida mistura com o regional', { timezone: 'Europe/Lisbon', locale: 'pt-PT', locationMode: 'custom', latitude: null, longitude: -9.14 }),
  comPerfil('local personalizado sem latitude nem longitude fica no regional', { timezone: 'Europe/Lisbon', locale: 'pt-PT', locationMode: 'custom' }),
  comPerfil('local que não é personalizado ignora latitude e longitude do perfil', { timezone: 'Europe/Lisbon', locale: 'pt-PT', locationMode: 'auto', latitude: 10, longitude: 20 }),
  comPerfil('fuso e idioma fixos do perfil vencem o regional', { timezone: 'Pacific/Auckland', locale: 'en-NZ' }),
  comPerfil('perfil sem fuso nem idioma usa o regional', { platform: 'windows' }),
  comPerfil('perfil com fuso e idioma optimal mas sem farm e regional optimal cai nos padrões', { timezone: 'optimal', locale: 'optimal' }, { ajustes: { regional: { timezone: 'optimal', language: 'optimal', utcOffset: 2 } } }),
  comPerfil('fuso inválido dá deslocamento zero e rótulo GMT+0000', { timezone: 'Marte/Fobos', locale: 'pt-PT' }),
  comPerfil('fuso com deslocamento negativo e meia hora', { timezone: 'Asia/Kolkata', locale: 'hi-IN' }),
  comPerfil('fuso de fração de hora e sinal inverso', { timezone: 'America/St_Johns', locale: 'en-CA' }),
  comPerfil('fuso do hemisfério sul no horário de verão', { timezone: 'Australia/Sydney', locale: 'en-AU' }),
  comPerfil('regional vazio usa os padrões de Dubai quando o perfil não decide', { platform: 'windows' }, { ajustes: { regional: {} } }),
  comPerfil('regional ausente usa os padrões de Dubai quando o perfil não decide', { platform: 'windows' }, { ajustes: { regional: undefined } }),
  comPerfil('regional só com latitude zero e utcOffset zero', { platform: 'windows' }, { ajustes: { regional: { lat: 0, lng: 0, utcOffset: 0, ip: '', isp: '', country: '' } } }),
  comPerfil('optimal com fuso vazio no geo e utcOffset fracionado no regional', { platform: 'windows', timezone: 'optimal', locale: 'pt-PT' }, { cena: { farm: farmComGeo({ timezone: '', lat: 1, lng: 2 }) }, ajustes: { regional: { utcOffset: 5.5, gmtLabel: 'GMT+0530 (India)' } } }),
  comPerfil('optimal com fuso vazio no geo e regional sem utcOffset usa quatro horas', { platform: 'windows', timezone: 'optimal', locale: 'pt-PT' }, { cena: { farm: farmComGeo({ timezone: '', lat: 1, lng: 2 }) }, ajustes: { regional: {} } }),
  comIdioma('sem hífen', 'pt'),
  comIdioma('com hífen e região', 'pt-BR'),
  comIdioma('já é en-US', 'en-US'),
  comIdioma('já é en', 'en'),
  comIdioma('inglês britânico', 'en-GB'),
  comProxy('com usuário e senha antes do arroba', 'ana:segredo@203.0.113.1:8080'),
  comProxy('só com usuário antes do arroba', 'ana@203.0.113.1:8080'),
  comProxy('com mais de dois pedaços nas credenciais', 'ana:segredo:extra@203.0.113.1:8080'),
  comProxy('com mais de um arroba usa só os dois primeiros pedaços', 'ana:seg@redo@203.0.113.1:8080'),
  comProxy('com arroba e servidor vazio', 'ana:segredo@'),
  comProxy('no formato host:porta:usuário:senha', '203.0.113.1:8080:ana:segredo'),
  comProxy('no formato host:porta', '203.0.113.1:8080'),
  comProxy('só o host', 'proxy.example.com'),
  comProxy('com três pedaços e sem arroba', '203.0.113.1:8080:ana'),
  comProxy('com cinco pedaços e sem arroba', 'a:b:c:d:e'),
  comProxy('com espaços em volta', '  ana:segredo@203.0.113.1:8080  '),
  comProxy('só espaços', '   '),
  comProxy('vazio', ''),
  comProxy('http com esquema, usuário e senha', 'http://ana:segredo@203.0.113.1:8080'),
  comProxy('socks5 sem senha vai direto ao Chrome', 'socks5://203.0.113.1:1080'),
  comProxy('socks5h sem senha vira socks5 no Chrome', 'socks5h://203.0.113.1:1080'),
  comProxy('https com usuário e senha', 'https://ana:segredo@203.0.113.1:8443'),
  comPerfil('sem proxy no perfil', { platform: 'windows', timezone: 'Europe/Lisbon', locale: 'pt-PT' }),
  comResolucao('412x915 própria em desktop', { platform: 'windows', screenResolution: '412x915' }),
  comResolucao('texto sem x cai no padrão da plataforma', { platform: 'mac', screenResolution: 'abc' }),
  comResolucao('Based on User-Agent cai no padrão da plataforma', { platform: 'windows', screenResolution: 'Based on User-Agent', windowMode: 'maximized' }),
  comResolucao('1920x1080 com janela maximizada abre maximizada', { platform: 'windows', screenResolution: '1920x1080', windowMode: 'maximized' }),
  comResolucao('1366x768 em Linux não abre maximizada', { platform: 'linux', screenResolution: '1366x768' }),
  comResolucao('largura que não é número cai no padrão', { platform: 'windows', screenResolution: 'ax768' }),
  comResolucao('altura que não é número cai no padrão', { platform: 'windows', screenResolution: '1366xb' }),
  comResolucao('altura vazia vale zero', { platform: 'windows', screenResolution: '1280x' }),
  comResolucao('três medidas usam só as duas primeiras', { platform: 'windows', screenResolution: '800x600x32' }),
  comResolucao('Mac sem resolução própria', { platform: 'mac' }),
  comResolucao('Linux sem resolução própria', { platform: 'linux' }),
  comResolucao('plataforma desconhecida sem resolução própria', { platform: 'beos' }),
  comResolucao('sem plataforma no perfil', {}),
  comResolucao('Android sem resolução própria muda a janela e a câmera', { platform: 'android' }),
  comResolucao('iOS sem resolução própria muda a janela e a câmera', { platform: 'ios' }),
  comResolucao('Android com resolução própria só muda a janela', { platform: 'android', screenResolution: '360x800' }),
  comResolucao('Mac com resolução própria leva a câmera junto', { platform: 'mac', screenResolution: '1280x720' }),
  comPerfil('celular em Android sem proxy', { platform: 'android', timezone: 'Asia/Tokyo', locale: 'ja-JP' }, { ajustes: { device: android } }),
  comPerfil('celular em iOS com proxy autenticado', { platform: 'ios', timezone: 'Asia/Tokyo', locale: 'ja-JP', proxy: 'ana:segredo@203.0.113.1:8080' }, { ajustes: { device: iphone } }),
  comPerfil('celular em Android com plataforma de computador no perfil', { platform: 'windows', timezone: 'Asia/Tokyo', locale: 'ja-JP' }, { ajustes: { device: android } }),
  comPerfil('computador com plataforma de celular no perfil e dispositivo desktop', { platform: 'android', timezone: 'Asia/Tokyo', locale: 'ja-JP' }),
  abrir('Default em Android usa os padrões de Dubai no que o regional não diz', { ajustes: { profile: 'Default', device: android, regional: {} } }),
  abrir('Default em iPhone com o regional da interface', { ajustes: { profile: 'Default', device: iphone, regional } }),
  abrir('Default em desktop com o regional optimal da interface', { ajustes: { profile: 'Default', device: desktop, regional: { timezone: 'optimal', language: 'optimal', utcOffset: 4 } } }),
  abrir('nome livre em iPhone com proxy e farm devolvendo o geo', { farm: { perfis: [], grava: true, geo: geoDeToquio }, ajustes: { profile: 'Meu perfil', device: iphone, regional, proxy: { user: 'ana', pass: 'segredo', ip: '203.0.113.5', port: 8080 } } }),
];
