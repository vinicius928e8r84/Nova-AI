'use strict';

const desktop = { id: 'desktop' };
const iphone = { id: 'iphone-15', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' };
const android = { id: 'pixel-8', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' };
const androidSemUa = { id: 'pixel-8' };

const regional = { timezone: 'America/Sao_Paulo', language: 'pt-BR', lat: -23.55, lng: -46.63, utcOffset: -3 };
const base = { timezone: 'Europe/Lisbon', locale: 'pt-PT' };
const proxyAutenticado = 'ana:segredo@203.0.113.1:8080';

const pagina = (sessionId, extras = {}) => ({ sessionId, targetInfo: { type: 'page', url: 'about:blank', ...extras.alvo }, waitingForDebugger: false, ...extras.espera });
const esperando = (sessionId, extras = {}) => pagina(sessionId, { ...extras, espera: { waitingForDebugger: true } });
const iframe = (sessionId, espera = false) => ({ sessionId, targetInfo: { type: 'iframe', url: 'about:blank' }, waitingForDebugger: espera });
const trabalhador = (sessionId, espera = false) => ({ sessionId, targetInfo: { type: 'service_worker', url: 'https://example.com/sw.js' }, waitingForDebugger: espera });

const abrir = (nome, cdp = {}, extras = {}) => ({
  nome, plataforma: 'win32', cdp: { passos: [], ...cdp }, ajustes: { profile: 'Default', device: desktop, regional, ...extras.ajustes }, ...extras.cena,
});
const comPerfil = (nome, perfil, cdp = {}, extras = {}) => abrir(nome, cdp, {
  ajustes: { profile: 'profile_01', ...extras.ajustes },
  cena: { perfil: { ...base, ...perfil }, ...extras.cena },
});
const comProxy = (nome, cdp = {}) => comPerfil(nome, { platform: 'windows', proxy: proxyAutenticado }, cdp);
const noAndroid = (nome, cdp = {}, device = android) => comPerfil(nome, { platform: 'android' }, cdp, { ajustes: { device } });
const noIphone = (nome, cdp = {}) => comPerfil(nome, { platform: 'ios' }, cdp, { ajustes: { device: iphone } });
const semUrl = { url: '' };
const comFarm = (perfis, extras = {}) => ({ farm: { perfis, grava: true, ...extras } });
const comPerfilNoFarm = (email = '') => comFarm([{ id: 'profile_01', email }]);
const comEmail = (nome, cdp, cena = {}) => comPerfil(nome, { platform: 'windows' }, { janela: true, ...cdp }, { cena });

module.exports = [
  abrir('ligação: o perfil Default liga o CDP sem vigia de e-mail e sem proxy', { passos: [['anexar', pagina('aba-1')]] }),
  comPerfil('ligação: o perfil profile_01 liga a vigia de e-mail de 5 em 5 segundos', { platform: 'windows' }),
  abrir('ligação: o perfil de nome livre vira profile_01 e liga a vigia', {}, { ajustes: { profile: 'Meu perfil' } }),
  comProxy('ligação: o proxy com usuário e senha registra os tratadores de autenticação'),
  comPerfil('ligação: o proxy só com usuário não registra tratadores', { platform: 'windows', proxy: 'ana@203.0.113.1:8080' }, { passos: [['anexar', pagina('aba-1')]] }),
  comPerfil('ligação: o proxy sem credenciais não registra tratadores', { platform: 'windows', proxy: '203.0.113.1:8080' }, { passos: [['anexar', pagina('aba-1')]] }),
  abrir('ligação: a permissão de geolocalização que falha não impede a ligação', { falhas: { 'Browser.grantPermissions': true }, passos: [['anexar', pagina('aba-1')]] }),
  abrir('ligação: o auto-attach que falha termina no erro de integração', { falhas: { 'Target.setAutoAttach': true } }),
  abrir('ligação: o Chrome que não responde termina no erro de integração', { conexaoFalha: true }),
  noAndroid('ligação: perfil de celular com aparelho sem id termina no erro de integração', {}, {}),

  abrir('alvo página: o disfarce sai na ordem de sempre e a primeira página abre a URL pedida', { passos: [['anexar', pagina('aba-1')]] }, { ajustes: { url: 'https://example.com/entrada' } }),
  abrir('alvo página: esperando o depurador é liberada depois do disfarce e antes da URL', { passos: [['anexar', esperando('aba-1')]] }, { ajustes: { url: 'https://example.com/entrada' } }),
  abrir('alvo página: sem URL pedida não navega', { passos: [['anexar', pagina('aba-1')]] }, { ajustes: semUrl }),
  abrir('alvo página: a página que não é about:blank não navega', { passos: [['anexar', pagina('aba-1', { alvo: { url: 'https://example.com/outra' } })]] }),
  abrir('alvo página: a página aberta por outra (openerId) não navega', { passos: [['anexar', pagina('aba-2', { alvo: { openerId: 'aba-1' } })]] }),
  abrir('alvo página: duas páginas e um iframe ficam nas sessões ativas e a que sai é esquecida', {
    passos: [['anexar', pagina('aba-1')], ['anexar', iframe('quadro-1')], ['anexar', pagina('aba-2', { alvo: { openerId: 'aba-1' } })], ['desanexar', 'aba-1'], ['desanexar', 'nunca-existiu']],
  }),
  abrir('alvo iframe: recebe o disfarce mas nunca a URL nem a medida de celular', { passos: [['anexar', iframe('quadro-1')]] }),
  abrir('alvo iframe: esperando o depurador é liberado', { passos: [['anexar', iframe('quadro-1', true)]] }),
  abrir('alvo de outro tipo: sem espera não recebe nada', { passos: [['anexar', trabalhador('sw-1')]] }),
  abrir('alvo de outro tipo: esperando o depurador é só liberado e não entra nas sessões', { passos: [['anexar', trabalhador('sw-1', true)]] }),

  noAndroid('celular Android: o user agent do aparelho, a plataforma arm e a medida de celular só na página', { passos: [['anexar', pagina('aba-1')], ['anexar', iframe('quadro-1')]] }),
  noAndroid('celular Android sem user agent próprio usa o do Windows', { passos: [['anexar', pagina('aba-1')]] }, androidSemUa),
  noIphone('celular iPhone: plataforma iPhone e o modelo nos metadados', { passos: [['anexar', pagina('aba-1')]] }),
  noIphone('celular iPhone esperando o depurador: medida de celular antes da liberação', { passos: [['anexar', esperando('aba-1')]] }),
  noAndroid('celular: a medida de celular que falha não impede a liberação nem a URL', { falhas: { 'Emulation.setDeviceMetricsOverride': true }, passos: [['anexar', esperando('aba-1')]] }),
  noAndroid('celular: o toque que falha não impede a liberação nem a URL', { falhas: { 'Emulation.setTouchEmulationEnabled': true }, passos: [['anexar', esperando('aba-1')]] }),
  noAndroid('celular: o dpr do aparelho vai para a medida', { passos: [['anexar', pagina('aba-1')]] }, { ...android, dpr: 2 }),

  abrir('falha: Network.enable que falha esperando o depurador libera e não envia mais nada', { falhas: { 'Network.enable': true }, passos: [['anexar', esperando('aba-1')]] }),
  abrir('falha: Network.enable que falha sem esperar o depurador não envia mais nada', { falhas: { 'Network.enable': true }, passos: [['anexar', pagina('aba-1')]] }),
  abrir('falha: o user agent que falha corta o resto', { falhas: { 'Network.setUserAgentOverride': true }, passos: [['anexar', esperando('aba-1')]] }),
  abrir('falha: o fuso que falha corta o resto', { falhas: { 'Emulation.setTimezoneOverride': true }, passos: [['anexar', esperando('aba-1')]] }),
  abrir('falha: a geolocalização que falha corta o resto', { falhas: { 'Emulation.setGeolocationOverride': true }, passos: [['anexar', esperando('aba-1')]] }),
  abrir('falha: Page.enable que falha deixa a página sem disfarce, libera e não abre a URL', { falhas: { 'Page.enable': true }, passos: [['anexar', esperando('aba-1')]] }),
  abrir('falha: o bloqueio de CSP que falha deixa a página sem disfarce e não abre a URL', { falhas: { 'Page.setBypassCSP': true }, passos: [['anexar', pagina('aba-1')]] }),
  abrir('falha: o script que não registra deixa a página sem disfarce e não abre a URL', { falhas: { 'Page.addScriptToEvaluateOnNewDocument': true }, passos: [['anexar', pagina('aba-1')]] }),
  abrir('falha: a liberação que falha uma vez é tentada de novo e depois some', { falhas: { 'Runtime.runIfWaitingForDebugger': 1 }, passos: [['anexar', esperando('aba-1')]] }),
  abrir('falha: a liberação que falha sempre não derruba a ligação', { falhas: { 'Runtime.runIfWaitingForDebugger': true }, passos: [['anexar', esperando('aba-1')]] }),
  abrir('falha: a URL que não navega não derruba a ligação', { falhas: { 'Page.navigate': true }, passos: [['anexar', pagina('aba-1')]] }),
  abrir('falha: o alvo de outro tipo cuja liberação falha é ignorado', { falhas: { 'Runtime.runIfWaitingForDebugger': true }, passos: [['anexar', trabalhador('sw-1', true)]] }),

  comProxy('proxy: a página recebe Fetch.enable antes do resto', { passos: [['anexar', pagina('aba-1')]] }),
  comProxy('proxy: o iframe também recebe Fetch.enable', { passos: [['anexar', iframe('quadro-1')]] }),
  comProxy('proxy: o Fetch.enable que falha é registrado e a ligação segue', { falhas: { 'Fetch.enable': true }, passos: [['anexar', pagina('aba-1')]] }),
  comProxy('proxy: o pedido de autenticação responde com usuário e senha na sessão', { passos: [['autenticar', { params: { requestId: 'pedido-1', authChallenge: { source: 'Proxy' } }, sessao: 'aba-1' }]] }),
  comProxy('proxy: o site que pede senha não recebe a do proxy e segue o padrão do Chrome', { passos: [['autenticar', { params: { requestId: 'pedido-1', authChallenge: { source: 'Server' } }, sessao: 'aba-1' }]] }),
  comProxy('proxy: a resposta de autenticação que falha é registrada', { falhas: { 'Fetch.continueWithAuth': true }, passos: [['autenticar', { params: { requestId: 'pedido-1', authChallenge: { source: 'Proxy' } }, sessao: 'aba-1' }]] }),
  comProxy('proxy: o pedido pausado segue sem mudança', { passos: [['pausar', { params: { requestId: 'pedido-2' }, sessao: 'aba-1' }]] }),
  comProxy('proxy: o pedido pausado que não segue é registrado', { falhas: { 'Fetch.continueRequest': true }, passos: [['pausar', { params: { requestId: 'pedido-2' }, sessao: 'aba-1' }]] }),

  comEmail('e-mail: o novo e-mail entra no farm, grava e avisa a janela', { passos: [['tique', 0]], emails: ['ana@example.com'] }, comPerfilNoFarm()),
  comEmail('e-mail: o mesmo e-mail de novo não grava nem avisa', { passos: [['tique', 0], ['tique', 0]], emails: ['ana@example.com'] }, comPerfilNoFarm()),
  comEmail('e-mail: um e-mail diferente depois substitui o anterior', { passos: [['tique', 0], ['tique', 0]], emails: ['ana@example.com', 'bia@example.com'] }, comPerfilNoFarm()),
  comEmail('e-mail: o perfil que já tem o mesmo e-mail não grava', { passos: [['tique', 0]], emails: ['ana@example.com'] }, comPerfilNoFarm('ana@example.com')),
  comEmail('e-mail: o perfil que não está no farm não grava', { passos: [['tique', 0]], emails: ['ana@example.com'] }, comFarm([{ id: 'profile_02', email: '' }])),
  comEmail('e-mail: o e-mail com espaços em volta é aparado', { passos: [['tique', 0]], emails: ['  ana@example.com \n'] }, comPerfilNoFarm()),
  comEmail('e-mail: a janela destruída não recebe o aviso', { janela: 'destruida', passos: [['tique', 0]], emails: ['ana@example.com'] }, comPerfilNoFarm()),
  comEmail('e-mail: sem janela grava e não avisa', { janela: false, passos: [['tique', 0]], emails: ['ana@example.com'] }, comPerfilNoFarm()),
  comEmail('e-mail: o farm que não consegue gravar não derruba a vigia', { passos: [['tique', 0], ['tique', 0]], emails: ['ana@example.com'] }, { farm: { perfis: [{ id: 'profile_01', email: '' }], grava: true, falhaAoGravar: true } }),
  comEmail('e-mail: a página sem e-mail (null) não faz nada', { passos: [['tique', 0]], emails: [null] }),
  comEmail('e-mail: o texto vazio não faz nada', { passos: [['tique', 0]], emails: [''] }, comPerfilNoFarm()),
  comEmail('e-mail: só espaços não faz nada', { passos: [['tique', 0]], emails: ['   '] }, comPerfilNoFarm()),
  comEmail('e-mail: o valor que não é texto não faz nada', { passos: [['tique', 0]], emails: [42] }, comPerfilNoFarm()),
  comEmail('e-mail: a resposta sem result não faz nada', { passos: [['tique', 0]], emails: [{ semResultado: true }] }, comPerfilNoFarm()),
  comEmail('e-mail: o Runtime.evaluate que falha não derruba a vigia e o próximo tique funciona', { passos: [['tique', 0], ['tique', 0]], emails: [{ erro: 'aba fechou' }, 'ana@example.com'] }, comPerfilNoFarm()),
  comEmail('e-mail sem farm: grava direto no arquivo de perfis e avisa a janela', { passos: [['tique', 0]], emails: ['ana@example.com'] }, { perfis: [{ id: 'profile_01', name: 'Fixo', email: '' }] }),
  comEmail('e-mail sem farm: o mesmo e-mail de novo não grava de novo', { passos: [['tique', 0], ['tique', 0]], emails: ['ana@example.com'] }, { perfis: [{ id: 'profile_01', name: 'Fixo', email: '' }] }),
  comEmail('e-mail sem farm: o perfil que não está no arquivo não grava', { passos: [['tique', 0]], emails: ['ana@example.com'] }, { perfis: [{ id: 'profile_02', name: 'Outro', email: '' }] }),
  comEmail('e-mail sem farm: o arquivo que não é JSON é tratado como vazio', { passos: [['tique', 0]], emails: ['ana@example.com'] }, { arquivoBruto: '{ isto não é JSON' }),
  comEmail('e-mail sem farm: a janela destruída não recebe o aviso', { janela: 'destruida', passos: [['tique', 0]], emails: ['ana@example.com'] }, { perfis: [{ id: 'profile_01', name: 'Fixo', email: '' }] }),
  comEmail('e-mail: depois de parar, o tique limpa o intervalo e não consulta a página', { passos: [['parar', null], ['tique', 0]], emails: ['ana@example.com'] }, comPerfilNoFarm()),
  comEmail('e-mail: o tique depois da desconexão limpa o intervalo de novo', { passos: [['desconectar', null], ['tique', 0]], emails: ['ana@example.com'] }, comPerfilNoFarm()),

  abrir('desconexão: o Chrome que desconecta para o serviço', { passos: [['anexar', pagina('aba-1')], ['desconectar', null]] }),
  comPerfil('desconexão: parar limpa a vigia, fecha o cliente e esquece as sessões', { platform: 'windows', passos: [['anexar', pagina('aba-1')], ['parar', null]] }),
  abrir('desconexão: parar duas vezes só age na primeira', { passos: [['parar', null], ['parar', null]] }),
];
