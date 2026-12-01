'use strict';
const { inspect } = require('util');
const { tratadoresDeLogin, rodarUmPerfilDaCorrida } = require('./browser-farm-pagina.palco');

const PERFIL = { id: 'profile_01', name: 'Profile 01', platform: 'windows', browser: 'chrome', ua: 'UA-DE-TESTE', screenResolution: '800x600', windowMode: 'custom' };
const PERFIL_NA_JANELA = { ...PERFIL, browser: 'aloha' };

const PROXIES = [
  'proxy.test:8080',
  'proxy.test:8080:usuario:senha',
  'usuario:senha@proxy.test:8080',
  'socks5://proxy.test:1080',
  'HTTP://proxy.test:80',
  'SOCKS5://usuario:senha@proxy.test:1080',
  'proxy.test',
  'a:b:c',
  'a:b:c:d:e',
  'usuario@proxy.test:1',
  'usuario:@proxy.test:1',
  ':senha@proxy.test:1',
  'usuario:senha:resto@proxy.test:1',
  'usuario:senha@proxy.test:1:resto',
  'a@b@c:1',
  'usuario:p@ss@proxy.test:1',
  'proxy.test:',
  ':80',
  '  proxy.test:80  ',
  'ftp://proxy.test',
  'x://proxy.test:1:usuario:senha',
  '://proxy.test',
  '[::1]:8080',
  'proxy.test:80:usuario',
  'proxy.test:80\n',
  'socks5://proxy.test:1080:usuario:senha',
  'usuario:senha@proxy.test',
  '1x://proxy.test:1',
];

const SEM_PROXY = [undefined, null, '', '   ', '\t\n'];

const verificandoOProxy = id => async ({ servico, ambiente }) => {
  const resultado = await servico.checkProxy(id);
  return { resultado, tratadores: tratadoresDeLogin(ambiente) };
};

const verificandoDuasVezes = async ({ servico, ambiente }) => {
  const primeira = await servico.checkProxy('profile_01');
  const segunda = await servico.checkProxy('profile_01');
  return { primeira, segunda, tratadores: tratadoresDeLogin(ambiente) };
};

const cenaDeVerificacao = (nome, proxy, extras = {}) => ({
  nome: `verificar proxy: ${nome}`,
  perfis: [{ ...PERFIL, proxy }],
  conexao: [{ resposta: { status: 204 } }],
  roteiro: verificandoOProxy('profile_01'),
  ...extras,
});

const cenasDeLeituraNaVerificacao = PROXIES.map(proxy => cenaDeVerificacao(`lê ${inspect(proxy)}`, proxy));

const cenasSemProxy = SEM_PROXY.map(proxy => cenaDeVerificacao(`perfil sem proxy ${inspect(proxy)}`, proxy));

const STATUS = [199, 200, 204, 302, 399, 400, 404, 407, 500];

const cenasDeStatus = STATUS.map(status => cenaDeVerificacao(`resposta ${status}`, 'usuario:senha@proxy.test:8080', { conexao: [{ resposta: { status } }] }));

const cenasDeDesfecho = [
  cenaDeVerificacao('perfil inexistente', 'proxy.test:80', { roteiro: verificandoOProxy('profile_99') }),
  cenaDeVerificacao('erro de conexão com mensagem', 'proxy.test:80', { conexao: [{ erro: 'net::ERR_PROXY_CONNECTION_FAILED' }] }),
  cenaDeVerificacao('erro de conexão sem mensagem', 'proxy.test:80', { conexao: [{ erro: '' }] }),
  cenaDeVerificacao('tempo esgotado aborta e avisa', 'proxy.test:80', { conexao: [] }),
  cenaDeVerificacao('resposta depois do prazo não vale', 'proxy.test:80', { conexao: [[], { resposta: { status: 204 } }] }),
  cenaDeVerificacao('o proxy pede o login: usuário e senha saem pela requisição', 'usuario:senha@proxy.test:80', { conexao: [{ pedeLogin: { isProxy: true } }, { resposta: { status: 204 } }] }),
  cenaDeVerificacao('o pedido de login que não é do proxy fica sem resposta', 'usuario:senha@proxy.test:80', { conexao: [{ pedeLogin: { isProxy: false } }, { resposta: { status: 204 } }] }),
  cenaDeVerificacao('proxy sem usuário não responde ao pedido de login', 'proxy.test:80', { conexao: [{ pedeLogin: { isProxy: true } }, { resposta: { status: 204 } }] }),
  cenaDeVerificacao('duas respostas na mesma hora: vale a primeira', 'proxy.test:80', { conexao: [[{ resposta: { status: 204 } }, { resposta: { status: 500 } }]] }),
  cenaDeVerificacao('resposta ruim e depois boa: vale a primeira', 'proxy.test:80', { conexao: [[{ resposta: { status: 500 } }, { resposta: { status: 204 } }]] }),
  cenaDeVerificacao('resposta e erro na mesma hora: vale a resposta', 'proxy.test:80', { conexao: [[{ resposta: { status: 204 } }, { erro: 'tarde' }]] }),
  cenaDeVerificacao('erro e resposta na mesma hora: vale o erro', 'proxy.test:80', { conexao: [[{ erro: 'cedo' }, { resposta: { status: 204 } }]] }),
  cenaDeVerificacao('a configuração do proxy falha: o erro vira resposta', 'usuario:senha@proxy.test:80', { setProxyFalha: 'proxy recusado' }),
  cenaDeVerificacao('a requisição não pode ser criada: o erro sobe sem virar resposta', 'proxy.test:80', { conexao: 'lanca' }),
  cenaDeVerificacao('duas verificações seguidas não deixam tratador de login na sessão', 'usuario:senha@proxy.test:80', { roteiro: verificandoDuasVezes }),
];

const geolocalizando = (perfil = { id: 'profile_01', proxy: '' }) => async ({ servico, ambiente }) => {
  const resultado = await servico.getOptimalGeoDetails(perfil);
  return { resultado, tratadores: tratadoresDeLogin(ambiente) };
};

const geolocalizandoDuasVezes = async ({ servico, ambiente }) => {
  const perfil = { id: 'profile_01', proxy: 'usuario:senha@proxy.test:80' };
  const primeira = await servico.getOptimalGeoDetails(perfil);
  const segunda = await servico.getOptimalGeoDetails(perfil);
  return { primeira, segunda, tratadores: tratadoresDeLogin(ambiente) };
};

const respostaDoGeo = (extras = {}) => ({ resposta: { status: 200, corpo: [JSON.stringify({ status: 'success', timezone: 'America/Sao_Paulo', lat: -23.5, lon: -46.6, countryCode: 'BR', ...extras })] } });
const corpo = (...pedacos) => [{ resposta: { status: 200, corpo: pedacos } }];

const cenaDeGeo = (nome, extras = {}) => ({
  nome: `geolocalização: ${nome}`,
  perfis: [PERFIL],
  conexao: [respostaDoGeo()],
  roteiro: geolocalizando(),
  ...extras,
});

const cenasDeGeoPorProxy = [...SEM_PROXY, ...PROXIES.slice(0, 8), 'x://proxy.test:1:usuario:senha', '  proxy.test:80  '].map(proxy => cenaDeGeo(`perfil com proxy ${inspect(proxy)}`, { roteiro: geolocalizando({ id: 'profile_01', proxy }) }));

const PAISES = ['BR', 'US', 'JP', 'XX', 'br', '', null, 5];

const cenasDeGeoPorPais = PAISES.map(pais => cenaDeGeo(`país ${inspect(pais)}`, { conexao: [respostaDoGeo({ countryCode: pais })] }));

const cenasDeGeoPorResposta = [
  cenaDeGeo('resposta completa'),
  cenaDeGeo('só o status: usa os padrões', { conexao: corpo('{"status":"success"}') }),
  cenaDeGeo('campos vazios e zeros usam os padrões', { conexao: [respostaDoGeo({ timezone: '', lat: 0, lon: 0, countryCode: '' })] }),
  cenaDeGeo('latitude e longitude vazias, falsas ou textos usam os padrões', { conexao: [respostaDoGeo({ lat: '', lon: false })] }),
  cenaDeGeo('latitude e longitude em texto são devolvidas como vieram', { conexao: [respostaDoGeo({ lat: '12.5', lon: '-7' })] }),
  cenaDeGeo('outro status dá nulo', { conexao: corpo('{"status":"fail","message":"private range"}') }),
  cenaDeGeo('status em maiúsculas dá nulo', { conexao: corpo('{"status":"SUCCESS"}') }),
  cenaDeGeo('corpo que não é JSON dá nulo', { conexao: corpo('<html>bloqueado</html>') }),
  cenaDeGeo('corpo vazio dá nulo', { conexao: corpo() }),
  cenaDeGeo('JSON nulo dá nulo', { conexao: corpo('null') }),
  cenaDeGeo('JSON de texto dá nulo', { conexao: corpo('"success"') }),
  cenaDeGeo('JSON de lista dá nulo', { conexao: corpo('[]') }),
  cenaDeGeo('JSON em dois pedaços', { conexao: corpo('{"status":"succ', 'ess","countryCode":"JP","lat":35.6,"lon":139.7}') }),
  (() => {
    const inteiro = Buffer.from('{"status":"success","timezone":"Aç/B","countryCode":"BR"}');
    const corte = inteiro.indexOf(0xc3) + 1;
    return cenaDeGeo('pedaço que corta uma letra no meio é lido pedaço a pedaço', { conexao: corpo(inteiro.subarray(0, corte), inteiro.subarray(corte)) });
  })(),
  cenaDeGeo('erro de rede dá nulo', { conexao: [{ erro: 'net::ERR_CONNECTION_RESET' }] }),
  cenaDeGeo('sem resposta em 3 s dá nulo', { conexao: [] }),
  cenaDeGeo('resposta depois dos 3 s não vale', { conexao: [[], respostaDoGeo()] }),
  cenaDeGeo('resposta e erro depois: vale a resposta', { conexao: [respostaDoGeo(), { erro: 'tarde' }] }),
  cenaDeGeo('erro e resposta depois: vale o erro', { conexao: [{ erro: 'cedo' }, respostaDoGeo()] }),
  cenaDeGeo('a configuração do proxy falha em silêncio e a consulta segue', { roteiro: geolocalizando({ id: 'profile_01', proxy: 'usuario:senha@proxy.test:80' }), setProxyFalha: 'proxy recusado' }),
  cenaDeGeo('a requisição não pode ser criada: o erro sobe', { conexao: 'lanca' }),
  cenaDeGeo('duas consultas seguidas não deixam tratador de login na sessão', { roteiro: geolocalizandoDuasVezes }),
  cenaDeGeo('o proxy pede o login: usuário e senha saem pela requisição', { roteiro: geolocalizando({ id: 'profile_01', proxy: 'usuario:senha@proxy.test:80' }), conexao: [{ pedeLogin: { isProxy: true } }, respostaDoGeo()] }),
  cenaDeGeo('o pedido de login que não é do proxy fica sem resposta', { roteiro: geolocalizando({ id: 'profile_01', proxy: 'usuario:senha@proxy.test:80' }), conexao: [{ pedeLogin: { isProxy: false } }, respostaDoGeo()] }),
  cenaDeGeo('perfil de outro número usa a partição dele', { roteiro: geolocalizando({ id: 'profile_07', proxy: 'proxy.test:80' }) }),
];

const ENDERECOS_DE_PLATAFORMA = [
  'https://www.youtube.com/watch?v=abc',
  'https://youtu.be/abc',
  'https://m.youtube.com/watch?v=abc',
  'https://www.tiktok.com/@alguem/video/1',
  'https://www.instagram.com/p/xyz/',
  'https://twitter.com/alguem/status/1',
  'https://x.com/alguem/status/1',
  'https://www.netflix.com/title/1',
  'https://box.com/arquivo',
  'https://example.com/pagina',
  'https://x.com/redirect?to=youtube.com',
  'https://tiktok.com/?ref=instagram.com',
  'https://instagram.com/?utm=twitter.com',
  'HTTPS://WWW.YOUTUBE.COM/WATCH',
  'youtube.com',
  '',
  null,
  undefined,
];

const preparar = servico => {
  servico.currentRunId = 'corrida-1';
  servico.getChromeExecutablePath = () => '/navegador/chrome';
  servico.getStealthSpoofScript = perfil => `<disfarce ${perfil.id}>`;
};

const abrindoOLogin = plataforma => async ({ servico, ambiente }) => {
  preparar(servico);
  const aberto = await servico.openLoginBrowser('profile_01', plataforma);
  return { aberto, tratadores: tratadoresDeLogin(ambiente) };
};

const correndo = (endereco = ENDERECOS_DE_PLATAFORMA[0]) => async ({ servico, ambiente }) => {
  preparar(servico);
  const resultado = await rodarUmPerfilDaCorrida(servico, servico.profiles[0], { endereco, acao: 'like', atraso: 3, comentario: undefined }, 'corrida-1');
  return { resultado, tratadores: tratadoresDeLogin(ambiente) };
};

const CAMINHOS = [
  { nome: 'Playwright', perfil: PERFIL, carregamento: undefined },
  { nome: 'janela do Electron', perfil: PERFIL_NA_JANELA, carregamento: 'termina' },
];

const FLUXOS = [
  { nome: 'login', rotear: abrindoOLogin },
  { nome: 'corrida', rotear: () => correndo() },
];

const PROXIES_NOS_FLUXOS = [...SEM_PROXY.slice(0, 3), ...PROXIES.slice(0, 4), 'proxy.test:80:usuario', 'a:b:c', 'usuario@proxy.test:1'];

const cenasDeProxyNosFluxos = CAMINHOS.flatMap(caminho => FLUXOS.flatMap(fluxo => PROXIES_NOS_FLUXOS.map(proxy => ({
  nome: `${fluxo.nome} pela ${caminho.nome} com proxy ${inspect(proxy)}`,
  perfis: [{ ...caminho.perfil, proxy }],
  carregamento: caminho.carregamento,
  roteiro: fluxo.rotear('youtube'),
}))));

const cenasDeProxyQueFalhaNaJanela = FLUXOS.map(fluxo => ({
  nome: `${fluxo.nome} pela janela do Electron: a configuração do proxy falha e o fluxo segue`,
  perfis: [{ ...PERFIL_NA_JANELA, proxy: 'usuario:senha@proxy.test:80' }],
  carregamento: 'termina',
  setProxyFalha: 'proxy recusado',
  roteiro: fluxo.rotear('youtube'),
}));

const cenasDeGeoNosFluxos = CAMINHOS.flatMap(caminho => FLUXOS.flatMap(fluxo => ['optimal'].flatMap(modo => [
  { nome: `${fluxo.nome} pela ${caminho.nome}: fuso e idioma ${modo} com proxy e resposta`, conexao: [respostaDoGeo({ countryCode: 'DE' })] },
  { nome: `${fluxo.nome} pela ${caminho.nome}: fuso e idioma ${modo} com proxy e sem resposta`, conexao: [] },
].map(extras => ({
  nome: extras.nome,
  perfis: [{ ...caminho.perfil, proxy: 'usuario:senha@proxy.test:80', timezone: modo, locale: modo }],
  carregamento: caminho.carregamento,
  conexao: extras.conexao,
  roteiro: fluxo.rotear('youtube'),
})))));

const PLATAFORMAS_DO_LOGIN = ['youtube', 'tiktok', 'instagram', 'twitter', 'unknown', 'facebook', 'YouTube', undefined, null, '', 'constructor', '__proto__', 'toString'];

const cenasDePlataformaDoLogin = CAMINHOS.flatMap(caminho => PLATAFORMAS_DO_LOGIN.map(plataforma => ({
  nome: `login pela ${caminho.nome} na plataforma ${inspect(plataforma)}`,
  perfis: [caminho.perfil],
  carregamento: caminho.carregamento,
  roteiro: abrindoOLogin(plataforma),
})));

const cenasDeLoginComEmail = CAMINHOS.map(caminho => ({
  nome: `login pela ${caminho.nome} com e-mail no perfil vai para a conta Google em qualquer plataforma`,
  perfis: [{ ...caminho.perfil, email: 'conta@exemplo.com' }],
  carregamento: caminho.carregamento,
  roteiro: abrindoOLogin('tiktok'),
}));

const cenasDePlataformaDaCorrida = ENDERECOS_DE_PLATAFORMA.map(endereco => ({
  nome: `corrida pelo Playwright em ${inspect(endereco)}`,
  perfis: [PERFIL],
  roteiro: correndo(endereco),
}));

const cenasDePlataformaDaCorridaNaJanela = ENDERECOS_DE_PLATAFORMA.slice(0, 9).map(endereco => ({
  nome: `corrida pela janela do Electron em ${inspect(endereco)}`,
  perfis: [PERFIL_NA_JANELA],
  carregamento: 'termina',
  roteiro: correndo(endereco),
}));

const CENAS = [
  ...cenasDeLeituraNaVerificacao,
  ...cenasSemProxy,
  ...cenasDeStatus,
  ...cenasDeDesfecho,
  ...cenasDeGeoPorProxy,
  ...cenasDeGeoPorPais,
  ...cenasDeGeoPorResposta,
  ...cenasDeProxyNosFluxos,
  ...cenasDeProxyQueFalhaNaJanela,
  ...cenasDeGeoNosFluxos,
  ...cenasDePlataformaDoLogin,
  ...cenasDeLoginComEmail,
  ...cenasDePlataformaDaCorrida,
  ...cenasDePlataformaDaCorridaNaJanela,
];

module.exports = { CENAS };
