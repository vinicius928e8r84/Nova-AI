'use strict';
const fs = require('fs');
const path = require('path');
const { inspect } = require('util');
const { tratadoresDeLogin } = require('./browser-farm-pagina.palco');

const PERFIL = { id: 'profile_01', name: 'Profile 01', platform: 'windows', browser: 'chrome', ua: 'UA-DE-TESTE', screenResolution: '800x600', windowMode: 'custom' };
const PERFIL_NA_JANELA = { ...PERFIL, browser: 'aloha' };
const OUTRO_PERFIL = { ...PERFIL, id: 'profile_02', name: 'Profile 02' };

const EXECUTAVEIS = {
  getChromeExecutablePath: '/navegador/chrome',
  getBraveExecutablePath: '/navegador/brave',
  getVivaldiExecutablePath: '/navegador/vivaldi',
  getFirefoxExecutablePath: '/navegador/firefox',
};

const janelaPrincipal = ambiente => ({
  isDestroyed: () => false,
  webContents: {
    send: (canal, dados) => ambiente.anotar('mainWindow.send', canal, canal === 'farm:log' ? { ...dados, ts: '<hora>' } : dados),
  },
});

const scriptDeDisfarce = ambiente => perfil => {
  if (ambiente.cena.disfarceLanca) throw new Error(ambiente.cena.disfarceLanca);
  return `<disfarce ${perfil.id}>`;
};

const preparar = ({ servico, ambiente }) => {
  const executaveis = { ...EXECUTAVEIS, ...ambiente.cena.executaveis };
  for (const [metodo, caminho] of Object.entries(executaveis)) servico[metodo] = () => caminho;
  servico.getStealthSpoofScript = scriptDeDisfarce(ambiente);
  servico.mainWindow = janelaPrincipal(ambiente);
};

const pastaDoPerfil = (ambiente, id = 'profile_01') => path.join(ambiente.pastaDeDados, 'farm_profiles', id);

const listarAPasta = pasta => (fs.existsSync(pasta) ? fs.readdirSync(pasta).sort() : null);

const estadoDoServico = (servico, ambiente) => ({
  contextos: [...servico.playwrightContexts.keys()],
  janelas: [...servico.profileWindows.keys()],
  emUso: [...servico.activeRunProfiles],
  abrindo: [...servico.launchingProfiles],
  pasta: listarAPasta(pastaDoPerfil(ambiente)),
});

const abrir = (id = 'profile_01', plataforma = 'youtube') => ({ servico }) => servico.openLoginBrowser(id, plataforma);

const preparando = funcao => async contexto => {
  await funcao(contexto);
};

const emSequencia = (...passos) => async contexto => {
  const resultados = [];
  for (const passo of passos) resultados.push(await passo(contexto));
  return resultados.filter(resultado => resultado !== undefined);
};

const esperarOutraVolta = () => new Promise(resolver => setImmediate(resolver));

const VOLTAS_ATE_O_LANCAMENTO_PARAR = 20;

const esperarOLancamentoParado = async ambiente => {
  for (let volta = 0; volta < VOLTAS_ATE_O_LANCAMENTO_PARAR && !ambiente.liberarOLancamento; volta++) await esperarOutraVolta();
};

const doisPedidosComOPrimeiroParado = (primeiro, segundo) => async contexto => {
  const emAndamento = primeiro(contexto);
  await esperarOLancamentoParado(contexto.ambiente);
  const repetido = await segundo(contexto);
  if (contexto.ambiente.liberarOLancamento) contexto.ambiente.liberarOLancamento();
  return [await emAndamento, repetido];
};

const passarOIntervalo = preparando(({ ambiente }) => ambiente.passarOIntervalo());
const fecharOContexto = preparando(({ servico }) => servico.playwrightContexts.get('profile_01').close());
const fecharAJanela = preparando(({ ambiente }) => ambiente.janelas[0].close());
const mudarOEmail = valor => preparando(({ ambiente }) => { ambiente.cena.email = valor; });
const esvaziarAsPaginas = preparando(({ ambiente }) => { ambiente.contextos[0].paginas.length = 0; });
const estarRodando = preparando(({ servico }) => { servico.isRunning = true; });
const dispararANavegacao = preparando(({ ambiente }) => ambiente.janelas[0].webContents.ouvintes['did-navigate'].forEach(funcao => funcao()));
const terminarACarga = preparando(({ ambiente }) => ambiente.janelas[0].webContents.ouvintes['did-finish-load'].forEach(funcao => funcao()));

const criarNaPasta = (...itens) => preparando(({ ambiente }) => {
  for (const item of itens) {
    const destino = path.join(pastaDoPerfil(ambiente), item);
    if (item.endsWith('/')) fs.mkdirSync(destino, { recursive: true });
    else fs.mkdirSync(path.dirname(destino), { recursive: true });
    if (!item.endsWith('/')) fs.writeFileSync(destino, 'x');
  }
});

const contextoJaAberto = (paginas, falha) => preparando(({ servico, ambiente }) => {
  const pagina = {
    bringToFront: async () => {
      ambiente.anotar('pagina-antiga.bringToFront');
      if (falha) throw new Error(falha);
    },
  };
  servico.playwrightContexts.set('profile_01', { pages: () => (paginas ? [pagina] : []) });
});

const contextoMorto = preparando(({ servico }) => {
  servico.playwrightContexts.set('profile_01', { pages: () => { throw new Error('Target closed'); } });
});

const janelaJaAberta = destruida => preparando(({ servico, ambiente }) => {
  servico.profileWindows.set('profile_01', { isDestroyed: () => destruida, focus: () => ambiente.anotar('janela-antiga.focus') });
});

const emUsoPor = id => preparando(({ servico }) => { servico.activeRunProfiles.add(id); });

const respostaDoGeo = (extras = {}) => ({ resposta: { status: 200, corpo: [JSON.stringify({ status: 'success', timezone: 'America/Sao_Paulo', lat: -23.5, lon: -46.6, countryCode: 'BR', ...extras })] } });

const roteiroDoLogin = async contexto => {
  contexto.ambiente.cena = { ...contexto.ambiente.cena };
  preparar(contexto);
  const { acao = emSequencia(abrir()) } = contexto.ambiente.cena;
  const resultado = await acao(contexto).catch(erro => ({ erro: erro.message }));
  return { resultado, estado: estadoDoServico(contexto.servico, contexto.ambiente), tratadores: tratadoresDeLogin(contexto.ambiente) };
};

const cena = (nome, extras = {}) => ({ nome, perfis: [PERFIL], roteiro: roteiroDoLogin, ...extras });
const cenaNaJanela = (nome, extras = {}) => cena(nome, { perfis: [PERFIL_NA_JANELA], ...extras });

const cenasDeEntrada = [
  cena('perfil que não existe', { acao: emSequencia(abrir('profile_99')) }),
  cena('dois pedidos, o segundo enquanto o primeiro espera o navegador abrir: o segundo é ignorado', {
    segurarOLancamento: 1,
    acao: doisPedidosComOPrimeiroParado(abrir(), abrir()),
  }),
  cena('dois pedidos, o segundo enquanto o primeiro espera a segunda tentativa abrir: o segundo é ignorado', {
    segurarOLancamento: 2,
    falhasDeLancamento: ['primeira falhou'],
    acao: doisPedidosComOPrimeiroParado(abrir(), abrir()),
  }),
  cena('dois pedidos seguidos: o segundo traz o navegador aberto para a frente', { acao: emSequencia(abrir(), abrir()) }),
  cenaNaJanela('dois pedidos seguidos na janela: o segundo dá o foco', { acao: emSequencia(abrir(), abrir()) }),
  cena('contexto já aberto traz a primeira página para a frente', { acao: emSequencia(contextoJaAberto(true), abrir()) }),
  cena('contexto já aberto sem páginas: segue e abre outro', { acao: emSequencia(contextoJaAberto(false), abrir()) }),
  cena('contexto já morto é apagado e o login segue', { acao: emSequencia(contextoMorto, abrir()) }),
  cena('bringToFront que falha apaga o contexto e o login segue', { acao: emSequencia(contextoJaAberto(true, 'Target closed'), abrir()) }),
  cenaNaJanela('contexto já morto na janela: apaga e abre a janela', { acao: emSequencia(contextoMorto, abrir()) }),
  cena('janela já aberta ganha o foco, sem abrir o Chrome', { acao: emSequencia(janelaJaAberta(false), abrir()) }),
  cena('janela destruída é ignorada e o Chrome abre', { acao: emSequencia(janelaJaAberta(true), abrir()) }),
  cenaNaJanela('janela destruída é ignorada e outra abre', { acao: emSequencia(janelaJaAberta(true), abrir()) }),
  cena('contexto aberto vale mais do que a janela aberta', { acao: emSequencia(contextoJaAberto(true), janelaJaAberta(false), abrir()) }),
  cena('o login que quebra por fora limpa o pedido em andamento', { acao: emSequencia(preparando(({ servico }) => { servico.getChromeExecutablePath = () => { throw new Error('sem chrome'); }; }), abrir()) }),
  cenaNaJanela('a janela que não abre limpa o pedido em andamento', { janelaFalha: 'BrowserWindow quebrou', acao: emSequencia(abrir()) }),
];

const NAVEGADORES_DA_TABELA = ['chrome', 'brave', 'vivaldi', 'firefox'];
const METODO_DO_NAVEGADOR = { chrome: 'getChromeExecutablePath', brave: 'getBraveExecutablePath', vivaldi: 'getVivaldiExecutablePath', firefox: 'getFirefoxExecutablePath' };
const NAVEGADORES_FORA_DA_TABELA = [undefined, null, '', 'aloha', 'edge', 'Chrome', 'FIREFOX', 'constructor', '__proto__', 'toString', 5, true, ['chrome']];

const cenasDoNavegadorDaTabela = NAVEGADORES_DA_TABELA.flatMap(navegador => [
  cena(`navegador ${navegador} achado`, { perfis: [{ ...PERFIL, browser: navegador }] }),
  cena(`navegador ${navegador} não achado (nulo)`, { perfis: [{ ...PERFIL, browser: navegador }], executaveis: { [METODO_DO_NAVEGADOR[navegador]]: null } }),
  cena(`navegador ${navegador} não achado (indefinido)`, { perfis: [{ ...PERFIL, browser: navegador }], executaveis: { [METODO_DO_NAVEGADOR[navegador]]: undefined } }),
]);

const cenasDoNavegadorForaDaTabela = NAVEGADORES_FORA_DA_TABELA.map(navegador => cena(`navegador ${inspect(navegador)} abre na janela do Electron`, { perfis: [{ ...PERFIL, browser: navegador }] }));

const cenasDeOutroPerfilAberto = [
  cena('outro perfil com o navegador aberto: o pedido é recusado', { perfis: [PERFIL, OUTRO_PERFIL], acao: emSequencia(emUsoPor('profile_02'), abrir('profile_01')) }),
  cena('o próprio perfil na lista de uso: o pedido segue', { acao: emSequencia(emUsoPor('profile_01'), abrir()) }),
  cenaNaJanela('na janela, outro perfil em uso não atrapalha', { perfis: [PERFIL_NA_JANELA, OUTRO_PERFIL], acao: emSequencia(emUsoPor('profile_02'), abrir('profile_01')) }),
  cena('depois de aberto o perfil fica na lista de uso', { acao: emSequencia(abrir()) }),
  cena('dois perfis: o segundo espera o primeiro fechar', {
    perfis: [PERFIL, OUTRO_PERFIL],
    acao: emSequencia(abrir('profile_01'), abrir('profile_02'), fecharOContexto, abrir('profile_02')),
  }),
  cena('três falhas tiram o perfil da lista de uso', { falhasDeLancamento: ['um', 'dois', 'três'], acao: emSequencia(emUsoPor('profile_01'), abrir()) }),
];

const cenasDeTentativas = [
  cena('abre na primeira tentativa', { pastaNoLancamento: true }),
  cena('as travas Singleton saem e o resto da pasta fica', { pastaNoLancamento: true, acao: emSequencia(criarNaPasta('SingletonLock', 'SingletonCookie', 'SingletonSocket', 'Cookies', 'Default/Preferences'), abrir()) }),
  cena('uma pasta Singleton que não se apaga como arquivo não impede o login', { pastaNoLancamento: true, acao: emSequencia(criarNaPasta('SingletonDir/', 'Cookies'), abrir()) }),
  cena('falha na primeira e abre na segunda: a pasta é apagada e espera 3 s', {
    pastaNoLancamento: true,
    falhasDeLancamento: ['Failed to launch'],
    acao: emSequencia(criarNaPasta('SingletonLock', 'Default/Cookies'), abrir()),
  }),
  cena('falha na primeira e na segunda e abre na terceira: espera 3,5 s', {
    pastaNoLancamento: true,
    falhasDeLancamento: ['Failed to launch', 'Profile locked'],
    acao: emSequencia(criarNaPasta('Default/Cookies'), abrir()),
  }),
  cena('as três falham: a mensagem final traz o erro da última', {
    pastaNoLancamento: true,
    falhasDeLancamento: ['erro um', 'erro dois', 'erro três'],
    acao: emSequencia(criarNaPasta('Default/Cookies'), abrir()),
  }),
  cena('as três falham e o perfil pode tentar de novo', { falhasDeLancamento: ['um', 'dois', 'três'], acao: emSequencia(abrir(), abrir()) }),
  cenaNaJanela('na janela não há tentativas nem pasta apagada', { acao: emSequencia(criarNaPasta('SingletonLock', 'Default/Cookies'), abrir()) }),
  cena('o script de disfarce que quebra faz tentar de novo, três vezes', { disfarceLanca: 'disfarce quebrou' }),
  cena('a nova página que falha faz tentar de novo e deixa o contexto guardado', { semPaginas: true, novaPaginaFalha: 'newPage quebrou' }),
  cena('sem páginas abertas, o login abre a nova página', { semPaginas: true }),
  cena('o script de início que falha é engolido', { initScriptFalha: 'init quebrou' }),
  cena('a página que demora é engolida e o login segue', { paginaDemora: true }),
];

const MODOS_DE_JANELA = [
  ['padrão, sem modo', { windowMode: undefined, screenResolution: undefined }],
  ['padrão, com resolução', { windowMode: undefined }],
  ['personalizada 1024x768', { screenResolution: '1024x768' }],
  ['personalizada sem resolução', { screenResolution: undefined }],
  ['personalizada com resolução que não lê', { screenResolution: 'abcxdef' }],
  ['personalizada sem resolução no Android', { platform: 'android', screenResolution: undefined }],
  ['personalizada sem resolução no iOS', { platform: 'ios', screenResolution: undefined }],
  ['personalizada sem resolução no Mac', { platform: 'mac', screenResolution: undefined }],
  ['personalizada sem resolução no Linux', { platform: 'linux', screenResolution: undefined }],
  ['personalizada sem plataforma', { platform: undefined }],
  ['maximizada no Windows', { windowMode: 'maximized' }],
  ['maximizada no Mac', { windowMode: 'maximized', platform: 'mac' }],
  ['maximizada no Android', { windowMode: 'maximized', platform: 'android' }],
  ['maximizada no iOS', { windowMode: 'maximized', platform: 'ios' }],
];

const TELAS = [
  ['tela de 1920x1080', { tela: { bounds: { width: 1920, height: 1080 } } }],
  ['tela de 2560x1440', { tela: { bounds: { width: 2560, height: 1440 } } }],
  ['tela sem medida', { tela: { bounds: { width: 0, height: 0 } } }],
  ['tela sem bounds', { tela: {} }],
  ['leitura da tela que falha', { tela: 'erro' }],
];

const cenasDeJanela = MODOS_DE_JANELA.flatMap(([nome, mudanca]) => [
  cena(`Chrome, janela ${nome}`, { perfis: [{ ...PERFIL, ...mudanca }], tela: { bounds: { width: 1920, height: 1080 } } }),
  cenaNaJanela(`janela do Electron, janela ${nome}`, { perfis: [{ ...PERFIL_NA_JANELA, ...mudanca }], tela: { bounds: { width: 1920, height: 1080 } } }),
]);

const cenasDeTela = TELAS.flatMap(([nome, extras]) => [
  cena(`Chrome maximizado com ${nome}`, { perfis: [{ ...PERFIL, windowMode: 'maximized' }], ...extras }),
  cenaNaJanela(`janela do Electron maximizada com ${nome}`, { perfis: [{ ...PERFIL_NA_JANELA, windowMode: 'maximized' }], ...extras }),
]);

const cenasDeViewport = [
  cena('celular com tamanho maximizado mantém a viewport', {
    perfis: [{ ...PERFIL, platform: 'android' }],
    acao: emSequencia(preparando(({ servico }) => { servico._getProfileWindowSize = () => ({ width: 412, height: 915, maximized: true }); }), abrir()),
  }),
  cena('desktop com tamanho maximizado fica sem viewport', {
    acao: emSequencia(preparando(({ servico }) => { servico._getProfileWindowSize = () => ({ width: 1920, height: 1080, maximized: true }); }), abrir()),
  }),
];

const CAMPOS_DO_LANCAMENTO = [
  ['aceleração desligada', { hardwareAcceleration: 'disable' }],
  ['aceleração ligada', { hardwareAcceleration: 'enable' }],
  ['aceleração em maiúsculas', { hardwareAcceleration: 'DISABLE' }],
  ['TLS aberto', { disableTlsFeatures: 'open' }],
  ['TLS fechado', { disableTlsFeatures: 'close' }],
  ['aceleração desligada e TLS aberto', { hardwareAcceleration: 'disable', disableTlsFeatures: 'open' }],
  ['sem agente de usuário', { ua: undefined }],
  ['com proxy comum', { proxy: 'proxy.test:8080' }],
  ['com proxy e senha', { proxy: 'usuario:senha@proxy.test:8080' }],
  ['com proxy só de espaços', { proxy: '   ' }],
  ['com proxy que não é texto', { proxy: 8080 }],
];

const cenasDeCampos = CAMPOS_DO_LANCAMENTO.flatMap(([nome, mudanca]) => [
  cena(`Chrome com ${nome}`, { perfis: [{ ...PERFIL, ...mudanca }] }),
  cena(`Firefox com ${nome}`, { perfis: [{ ...PERFIL, browser: 'firefox', ...mudanca }] }),
]);

const FUSOS = [
  ['fuso e idioma escritos no perfil', { timezone: 'America/Recife', locale: 'pt-BR' }],
  ['fuso e idioma vazios', { timezone: '', locale: '' }],
  ['fuso e idioma ausentes', {}],
  ['latitude e longitude no perfil', { latitude: -8.05, longitude: -34.9 }],
  ['latitude e longitude zero', { latitude: 0, longitude: 0 }],
  ['latitude e longitude nulas', { latitude: null, longitude: null }],
  ['latitude e longitude vazias', { latitude: '', longitude: '' }],
  ['só a latitude', { latitude: 10 }],
];

const cenasDeFuso = FUSOS.map(([nome, mudanca]) => cena(`Chrome: ${nome}`, { perfis: [{ ...PERFIL, ...mudanca }] }));

const COM_PROXY = { proxy: 'usuario:senha@proxy.test:80' };

const cenasDeGeo = [
  cena('geo otimizada em fuso e idioma, com resposta', { perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'optimal', latitude: 1, longitude: 2 }], conexao: [respostaDoGeo({ countryCode: 'DE' })] }),
  cena('geo otimizada só no fuso, com resposta', { perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'pt-BR' }], conexao: [respostaDoGeo({ countryCode: 'DE' })] }),
  cena('geo otimizada só no idioma, com resposta', { perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'America/Recife', locale: 'optimal' }], conexao: [respostaDoGeo({ countryCode: 'DE' })] }),
  cena('geo otimizada só no fuso, sem resposta', { perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'pt-BR' }], conexao: [] }),
  cena('geo otimizada em fuso e idioma, sem resposta', { perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'optimal', latitude: 1, longitude: 2 }], conexao: [] }),
  cena('geo otimizada sem proxy, com resposta', { perfis: [{ ...PERFIL, timezone: 'optimal', locale: 'optimal' }], conexao: [respostaDoGeo()] }),
  cena('geo otimizada com resposta sem coordenadas', { perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'optimal', latitude: 1, longitude: 2 }], conexao: [respostaDoGeo({ lat: 0, lon: 0, countryCode: '' })] }),
  cena('geo otimizada com a resposta fora do ar', { perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'optimal' }], conexao: [{ erro: 'net::ERR_CONNECTION_RESET' }] }),
  cena('geo otimizada que lança faz tentar de novo', {
    perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'optimal' }],
    acao: emSequencia(preparando(({ servico }) => { servico.getOptimalGeoDetails = async () => { throw new Error('geo quebrou'); }; }), abrir()),
  }),
  cena('geo otimizada sem resposta na segunda tentativa', {
    perfis: [{ ...PERFIL, ...COM_PROXY, timezone: 'optimal', locale: 'optimal' }],
    falhasDeLancamento: ['primeira falhou'],
    conexao: [respostaDoGeo({ countryCode: 'JP' })],
  }),
];

const PLATAFORMAS = ['youtube', 'tiktok', 'instagram', 'twitter', 'outra', undefined];

const cenasDePlataforma = PLATAFORMAS.flatMap(plataforma => [
  cena(`Chrome na plataforma ${inspect(plataforma)}`, { acao: emSequencia(abrir('profile_01', plataforma)) }),
  cena(`Chrome com e-mail no perfil na plataforma ${inspect(plataforma)}`, { perfis: [{ ...PERFIL, email: 'conta@exemplo.com' }], acao: emSequencia(abrir('profile_01', plataforma)) }),
]);

const cenasDaVigiaNoNavegador = [
  cena('e-mail novo aos 2 s: grava no perfil, avisa e volta ao repouso', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), passarOIntervalo) }),
  cena('e-mail novo com o farm rodando: o status é running', { email: 'conta@exemplo.com', acao: emSequencia(estarRodando, abrir(), passarOIntervalo) }),
  cena('e-mail aparado antes de gravar', { email: '  conta@exemplo.com \n', acao: emSequencia(abrir(), passarOIntervalo) }),
  cena('o mesmo e-mail do perfil não muda nada', { perfis: [{ ...PERFIL, email: 'conta@exemplo.com' }], email: 'conta@exemplo.com', acao: emSequencia(abrir(), passarOIntervalo) }),
  cena('o mesmo e-mail na segunda passada não grava de novo', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), passarOIntervalo, passarOIntervalo) }),
  cena('outro e-mail na segunda passada troca o do perfil', { email: 'a@exemplo.com', acao: emSequencia(abrir(), passarOIntervalo, mudarOEmail('b@exemplo.com'), passarOIntervalo) }),
  cena('e-mail só de espaços é ignorado', { email: '   ', acao: emSequencia(abrir(), passarOIntervalo) }),
  cena('e-mail vazio é ignorado', { email: '', acao: emSequencia(abrir(), passarOIntervalo) }),
  cena('valor que não é texto é ignorado', { email: 42, acao: emSequencia(abrir(), passarOIntervalo) }),
  cena('página sem e-mail', { email: null, acao: emSequencia(abrir(), passarOIntervalo) }),
  cena('a página fecha: a vigia para e não volta', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), esvaziarAsPaginas, passarOIntervalo, mudarOEmail('b@exemplo.com'), passarOIntervalo) }),
  cena('a leitura que lança para a vigia', { emailLanca: 'Execution context was destroyed', acao: emSequencia(abrir(), passarOIntervalo, passarOIntervalo) }),
  cena('fechar o contexto: para a vigia, limpa o farm e grava o repouso', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), fecharOContexto, passarOIntervalo) }),
  cena('fechar o contexto com o farm rodando volta ao repouso mesmo assim', { acao: emSequencia(estarRodando, abrir(), fecharOContexto) }),
  cena('fechar e abrir de novo', { acao: emSequencia(abrir(), fecharOContexto, abrir(), fecharOContexto) }),
  cena('o perfil some da lista antes da vigia passar', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), preparando(({ servico }) => { servico.profiles.length = 0; }), passarOIntervalo) }),
];

const cenasDaJanelaDoElectron = [
  cenaNaJanela('a janela abre com a sessão do perfil e a página do login'),
  cenaNaJanela('a janela do perfil com e-mail vai para a conta Google', { perfis: [{ ...PERFIL_NA_JANELA, email: 'conta@exemplo.com' }] }),
  cenaNaJanela('a janela com nome diferente leva o nome no título', { perfis: [{ ...PERFIL_NA_JANELA, name: 'Perfil do João' }] }),
  cenaNaJanela('a janela sem agente de usuário', { perfis: [{ ...PERFIL_NA_JANELA, ua: undefined }] }),
  cenaNaJanela('o script furtivo volta a cada navegação e a cada carga', { acao: emSequencia(abrir(), dispararANavegacao, terminarACarga) }),
  cenaNaJanela('e-mail novo aos 2 s na janela', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), passarOIntervalo) }),
  cenaNaJanela('e-mail novo na janela com o farm rodando', { email: 'conta@exemplo.com', acao: emSequencia(estarRodando, abrir(), passarOIntervalo) }),
  cenaNaJanela('e-mail aparado na janela', { email: '  conta@exemplo.com ', acao: emSequencia(abrir(), passarOIntervalo) }),
  cenaNaJanela('o mesmo e-mail na janela não grava', { perfis: [{ ...PERFIL_NA_JANELA, email: 'conta@exemplo.com' }], email: 'conta@exemplo.com', acao: emSequencia(abrir(), passarOIntervalo) }),
  cenaNaJanela('valor que não é texto na janela é ignorado', { email: 42, acao: emSequencia(abrir(), passarOIntervalo) }),
  cenaNaJanela('e-mail só de espaços na janela é ignorado', { email: '  ', acao: emSequencia(abrir(), passarOIntervalo) }),
  cenaNaJanela('outro e-mail na segunda passada troca o do perfil na janela', { email: 'a@exemplo.com', acao: emSequencia(abrir(), passarOIntervalo, mudarOEmail('b@exemplo.com'), passarOIntervalo) }),
  cenaNaJanela('a leitura que lança na janela não para a vigia', { emailLanca: 'Script failed', acao: emSequencia(abrir(), passarOIntervalo, passarOIntervalo) }),
  cenaNaJanela('janela destruída para a vigia', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), preparando(({ ambiente }) => { ambiente.janelas[0].destruida = true; }), passarOIntervalo, passarOIntervalo) }),
  cenaNaJanela('fechar a janela: para a vigia, limpa o farm e grava o repouso', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), fecharAJanela, passarOIntervalo) }),
  cenaNaJanela('fechar a janela com o farm rodando volta ao repouso', { acao: emSequencia(estarRodando, abrir(), fecharAJanela) }),
  cenaNaJanela('fechar e abrir de novo na janela', { acao: emSequencia(abrir(), fecharAJanela, abrir(), preparando(({ ambiente }) => ambiente.janelas[1].close())) }),
  cenaNaJanela('o perfil some da lista antes da vigia passar na janela', { email: 'conta@exemplo.com', acao: emSequencia(abrir(), preparando(({ servico }) => { servico.profiles.length = 0; }), passarOIntervalo) }),
  cenaNaJanela('proxy com usuário, duas vezes: um tratador só', { perfis: [{ ...PERFIL_NA_JANELA, ...COM_PROXY }], acao: emSequencia(abrir(), fecharAJanela, abrir()) }),
  cenaNaJanela('a configuração do proxy que falha na janela é registrada e o login segue', { perfis: [{ ...PERFIL_NA_JANELA, ...COM_PROXY }], setProxyFalha: 'proxy recusado' }),
  cenaNaJanela('proxy sem usuário na janela', { perfis: [{ ...PERFIL_NA_JANELA, proxy: 'proxy.test:8080' }] }),
];

const canaisDoFarm = ({ ambiente }) => Object.keys(ambiente.canais);
const chamarOCanal = (canal, ...argumentos) => ({ ambiente }) => ambiente.canais[canal]({}, ...argumentos);

const cenasDoCanal = [
  cena('o canal farm:open-login-browser abre o login do perfil', {
    acao: emSequencia(preparando(({ servico }) => servico.registerIPC()), canaisDoFarm, chamarOCanal('farm:open-login-browser', { profileId: 'profile_01', platform: 'tiktok' })),
  }),
  cena('o canal farm:open-login-browser com perfil que não existe', {
    acao: emSequencia(preparando(({ servico }) => servico.registerIPC()), chamarOCanal('farm:open-login-browser', { profileId: 'profile_99', platform: 'youtube' })),
  }),
  cenaNaJanela('o canal farm:open-login-browser abre a janela do perfil sem navegador', {
    acao: emSequencia(preparando(({ servico }) => servico.registerIPC()), chamarOCanal('farm:open-login-browser', { profileId: 'profile_01' })),
  }),
];

const CENAS = [
  ...cenasDeEntrada,
  ...cenasDoNavegadorDaTabela,
  ...cenasDoNavegadorForaDaTabela,
  ...cenasDeOutroPerfilAberto,
  ...cenasDeTentativas,
  ...cenasDeJanela,
  ...cenasDeTela,
  ...cenasDeViewport,
  ...cenasDeCampos,
  ...cenasDeFuso,
  ...cenasDeGeo,
  ...cenasDePlataforma,
  ...cenasDaVigiaNoNavegador,
  ...cenasDaJanelaDoElectron,
  ...cenasDoCanal,
];

module.exports = { CENAS };
