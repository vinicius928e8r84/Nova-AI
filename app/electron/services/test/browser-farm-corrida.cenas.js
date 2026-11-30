'use strict';
const fs = require('fs');
const path = require('path');
const { inspect } = require('util');
const { tratadoresDeLogin } = require('./browser-farm-pagina.palco');

const PERFIL = { id: 'profile_01', name: 'Profile 01', platform: 'windows', browser: 'chrome', ua: 'UA-DE-TESTE', screenResolution: '800x600', windowMode: 'custom' };
const PERFIL_NA_JANELA = { ...PERFIL, browser: 'aloha' };
const perfilNumero = (numero, base = PERFIL) => ({ ...base, id: `profile_0${numero}`, name: `Profile 0${numero}` });
const OUTRO_PERFIL = perfilNumero(2);
const TERCEIRO_PERFIL = perfilNumero(3, PERFIL_NA_JANELA);

const ENDERECO = 'https://www.youtube.com/watch?v=abc';
const PEDIDO = { targetUrl: ENDERECO, action: 'like', batchSize: 1, launchDelay: 2, actionDelay: 3, commentText: undefined };

const EXECUTAVEIS = {
  getChromeExecutablePath: '/navegador/chrome',
  getBraveExecutablePath: '/navegador/brave',
  getVivaldiExecutablePath: '/navegador/vivaldi',
  getFirefoxExecutablePath: '/navegador/firefox',
};

const janelaPrincipal = ambiente => ({
  isDestroyed: () => ambiente.cena.janelaPrincipalDestruida === true,
  webContents: {
    send: (canal, dados) => {
      ambiente.anotar('mainWindow.send', canal, canal === 'farm:log' ? { ...dados, ts: '<hora>' } : dados);
      const falha = (ambiente.cena.envioFalha || {})[canal];
      if (falha) throw new Error(falha);
    },
  },
});

const preparar = ({ servico, ambiente }) => {
  const executaveis = { ...EXECUTAVEIS, ...ambiente.cena.executaveis };
  for (const [metodo, caminho] of Object.entries(executaveis)) servico[metodo] = () => caminho;
  servico.getStealthSpoofScript = perfil => {
    if (ambiente.cena.disfarceLanca) throw new Error(ambiente.cena.disfarceLanca);
    return `<disfarce ${perfil.id}>`;
  };
  if (!ambiente.cena.semJanelaPrincipal) servico.mainWindow = janelaPrincipal(ambiente);
  ambiente.corridas = [];
  const correr = servico.runFarm.bind(servico);
  servico.runFarm = (...argumentos) => {
    const corrida = correr(...argumentos);
    ambiente.corridas.push(corrida);
    return corrida;
  };
};

const listarAPasta = pasta => (fs.existsSync(pasta) ? fs.readdirSync(pasta).sort() : null);

const perfisGravados = ambiente => {
  const arquivo = path.join(ambiente.pastaDeDados, 'farm_profiles.json');
  if (!fs.existsSync(arquivo)) return null;
  return JSON.parse(fs.readFileSync(arquivo, 'utf8')).map(({ id, status, lastRun, email }) => ({ id, status, lastRun, email }));
};

const estadoDoServico = (servico, ambiente) => ({
  rodando: servico.isRunning,
  parar: servico.shouldStop,
  corrida: servico.currentRunId,
  contextos: [...servico.playwrightContexts.keys()],
  janelas: [...servico.profileWindows.keys()],
  emUso: [...servico.activeRunProfiles],
  abrindo: [...servico.launchingProfiles],
  pastas: Object.fromEntries(servico.profiles.map(perfil => [perfil.id, listarAPasta(path.join(ambiente.pastaDeDados, 'farm_profiles', perfil.id))])),
  gravados: perfisGravados(ambiente),
});

const esperarOutraVolta = () => new Promise(resolver => setImmediate(resolver));

const esperarAsVoltas = async voltas => {
  for (let volta = 0; volta < voltas; volta++) await esperarOutraVolta();
};

const VOLTAS_ATE_OS_PERFIS_SOLTOS_TERMINAREM = 80;

const resumoDaCorrida = resultado => (resultado.status === 'fulfilled' ? { cumprida: resultado.value } : { rejeitada: resultado.reason.message });

const roteiroDaCorrida = async contexto => {
  preparar(contexto);
  const { acao = correr() } = contexto.ambiente.cena;
  const retorno = await Promise.resolve(acao(contexto)).catch(erro => ({ erro: erro.message }));
  const corridas = (await Promise.allSettled(contexto.ambiente.corridas)).map(resumoDaCorrida);
  await esperarAsVoltas(VOLTAS_ATE_OS_PERFIS_SOLTOS_TERMINAREM);
  return { retorno, corridas, estado: estadoDoServico(contexto.servico, contexto.ambiente), tratadores: tratadoresDeLogin(contexto.ambiente) };
};

function correr(pedido = {}) {
  return ({ servico }) => servico.runFarm({ ...PEDIDO, ...pedido });
}

const preparando = funcao => async contexto => {
  await funcao(contexto);
};

const emSequencia = (...passos) => async contexto => {
  const resultados = [];
  for (const passo of passos) resultados.push(await passo(contexto));
  return resultados.filter(resultado => resultado !== undefined);
};

const registrarOsCanais = preparando(({ servico }) => servico.registerIPC());
const chamarOCanal = (canal, ...argumentos) => ({ ambiente }) => ambiente.canais[canal]({}, ...argumentos);
const esperarACorrida = preparando(async ({ ambiente }) => { await Promise.allSettled(ambiente.corridas); });

const aoDizer = trecho => partes => partes[0] === 'console.log' && typeof partes[1] === 'string' && partes[1].includes(trecho);
const aoChamar = (nome, ...resto) => partes => partes[0] === nome && resto.every((valor, posicao) => partes[posicao + 1] === valor);
const aoEnviar = canal => aoChamar('mainWindow.send', canal);
const gatilho = (quando, fazer) => ({ quando, fazer });
const pararTudo = ({ servico }) => servico.stopFarm();
const levantarOAviso = ({ servico }) => { servico.shouldStop = true; };
const destruirAJanela = ambiente => { ambiente.janelas[0].destruida = true; };
const pararQuando = (quando, fazer = pararTudo) => [gatilho(quando, fazer)];

const cena = (nome, extras = {}) => ({ nome, perfis: [PERFIL], roteiro: roteiroDaCorrida, datasFalsas: true, ...extras });
const cenaNaJanela = (nome, extras = {}) => cena(nome, { perfis: [PERFIL_NA_JANELA], carregamento: 'termina', ...extras });
const cenaDeCorrida = (nome, pedido, extras = {}) => cena(nome, { acao: correr(pedido), ...extras });
const cenaDeCorridaNaJanela = (nome, pedido, extras = {}) => cenaNaJanela(nome, { acao: correr(pedido), ...extras });

const respostaDoGeo = (extras = {}) => ({ resposta: { status: 200, corpo: [JSON.stringify({ status: 'success', timezone: 'America/Sao_Paulo', lat: -23.5, lon: -46.6, countryCode: 'BR', ...extras })] } });

const cenasDoPedido = [
  cena('sem nenhum perfil na lista: recusa e não avisa o início', { perfis: [] }),
  cena('perfis escolhidos que não existem: recusa', { acao: correr({ profileIds: ['profile_99'] }) }),
  cena('sem perfil e sem endereço: só a primeira recusa fala', { perfis: [], acao: correr({ targetUrl: '' }) }),
  cena('endereço vazio: recusa', { acao: correr({ targetUrl: '' }) }),
  cena('endereço só de espaços: recusa', { acao: correr({ targetUrl: '   ' }) }),
  cena('endereço ausente: recusa', { acao: correr({ targetUrl: undefined }) }),
  cena('endereço nulo: recusa', { acao: correr({ targetUrl: null }) }),
  cena('ação ausente: o pedido quebra depois de contar os lotes', { acao: correr({ action: undefined }) }),
  cena('ação em minúsculas aparece em maiúsculas no aviso', { acao: correr({ action: 'subscribe' }) }),
  cena('um perfil, um lote, a corrida acaba com sucesso'),
  cena('sem lista de perfis escolhidos, todos correm', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ profileIds: undefined, batchSize: 2 }) }),
  cena('lista de perfis vazia: todos correm', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ profileIds: [], batchSize: 2 }) }),
  cena('só o perfil escolhido corre', { perfis: [PERFIL, OUTRO_PERFIL, TERCEIRO_PERFIL], acao: correr({ profileIds: ['profile_02'] }) }),
  cena('dois dos três perfis escolhidos, na ordem da lista', { perfis: [PERFIL, OUTRO_PERFIL, TERCEIRO_PERFIL], acao: correr({ profileIds: ['profile_03', 'profile_01'], batchSize: 2 }) }),
];

const TRES_PERFIS = [PERFIL, OUTRO_PERFIL, TERCEIRO_PERFIL];

const cenasDeLotes = [
  cena('três perfis em lotes de 2: dois lotes, espera entre eles e atraso do segundo', { perfis: TRES_PERFIS, acao: correr({ batchSize: 2, launchDelay: 2 }) }),
  cena('três perfis em lotes de 1: três lotes', { perfis: TRES_PERFIS, acao: correr({ batchSize: 1, launchDelay: 1 }) }),
  cena('três perfis em um lote só', { perfis: TRES_PERFIS, acao: correr({ batchSize: 3, launchDelay: 2 }) }),
  cena('lote maior do que o número de perfis', { perfis: TRES_PERFIS, acao: correr({ batchSize: 10, launchDelay: 1 }) }),
  cena('tamanho do lote escrito como texto', { perfis: TRES_PERFIS, acao: correr({ batchSize: '2', launchDelay: 1 }) }),
  cena('tamanho do lote ausente: nenhum lote roda e a corrida termina', { perfis: TRES_PERFIS, acao: correr({ batchSize: undefined }) }),
  cena('tamanho do lote negativo: nenhum lote roda', { perfis: TRES_PERFIS, acao: correr({ batchSize: -1 }) }),
  cena('tamanho do lote nulo: divisão por zero, lotes vazios sem fim até o aviso de parar', { acao: correr({ batchSize: null }), gatilhos: pararQuando(aoDizer('BATCH 1/Infinity')) }),
  cena('atraso de lançamento ausente', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2, launchDelay: undefined }) }),
  cena('atraso de lançamento zero', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2, launchDelay: 0 }) }),
  cena('atraso de lançamento com fração', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2, launchDelay: 1.5 }) }),
  cena('dois Chrome e um perfil sem navegador instalado, lotes de 2', { perfis: [PERFIL, OUTRO_PERFIL, TERCEIRO_PERFIL], acao: correr({ batchSize: 2, launchDelay: 1 }), carregamento: 'termina' }),
  cena('Chrome, Firefox, Brave e Vivaldi na mesma corrida', {
    perfis: [PERFIL, { ...OUTRO_PERFIL, browser: 'firefox' }, { ...perfilNumero(3), browser: 'brave' }, { ...perfilNumero(4), browser: 'vivaldi' }],
    acao: correr({ batchSize: 2, launchDelay: 1 }),
  }),
  cena('perfis na janela e no navegador no mesmo lote', { perfis: [PERFIL, perfilNumero(2, PERFIL_NA_JANELA)], carregamento: 'termina', acao: correr({ batchSize: 2, launchDelay: 1 }) }),
  cena('uma exceção no começo do lote: a corrida cai e conta', { envioFalha: { 'farm:batch-start': 'envio quebrou' } }),
  cena('uma exceção no aviso de início cai fora do bloco protegido', { envioFalha: { 'farm:started': 'envio quebrou' } }),
  cena('uma exceção ao avisar o fim: a corrida cai depois de terminar', { envioFalha: { 'farm:completed': 'envio quebrou' } }),
  cenaDeCorrida('sem janela principal a corrida roda do mesmo jeito', {}, { semJanelaPrincipal: true }),
  cenaDeCorrida('janela principal destruída: nada é enviado', {}, { janelaPrincipalDestruida: true }),
  cenaDeCorrida('sem janela principal e sem perfil', {}, { semJanelaPrincipal: true, perfis: [] }),
];

const cenasDeParada = [
  cena('parar logo depois do aviso de início: nenhum lote roda', { gatilhos: pararQuando(aoEnviar('farm:started')) }),
  cena('parar no começo do lote: nenhum perfil sai', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2 }), gatilhos: pararQuando(aoEnviar('farm:batch-start')) }),
  cena('parar sem fechar nada, só levantando o aviso, no começo do lote', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2 }), gatilhos: pararQuando(aoEnviar('farm:batch-start'), levantarOAviso) }),
  cena('parar durante a espera do segundo perfil do lote', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2, launchDelay: 2 }), gatilhos: pararQuando(aoChamar('setTimeout', 2000)) }),
  cena('parar quando o primeiro lote termina: não espera o próximo', { perfis: TRES_PERFIS, acao: correr({ batchSize: 2, launchDelay: 2 }), gatilhos: pararQuando(aoDizer('BATCH 1 COMPLETE')) }),
  cena('parar na espera entre os lotes', { perfis: TRES_PERFIS, acao: correr({ batchSize: 2, launchDelay: 2 }), gatilhos: pararQuando(aoDizer('Next batch in')) }),
  cena('parar no meio do primeiro lote, com o navegador aberto', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2, launchDelay: 1 }), gatilhos: pararQuando(aoChamar('pagina.goto', ENDERECO)) }),
  cena('parar levantando só o aviso, com o navegador aberto', { gatilhos: pararQuando(aoChamar('pagina.goto', ENDERECO), levantarOAviso) }),
  cena('uma segunda corrida passa por cima da primeira, com o navegador aberto', {
    gatilhos: [gatilho(aoDizer('Page loaded'), ({ servico }) => servico.runFarm({ ...PEDIDO, targetUrl: 'https://www.tiktok.com/@alguem/video/1' }))],
  }),
  cena('uma segunda corrida passa por cima da primeira, com a janela aberta', {
    perfis: [PERFIL_NA_JANELA],
    carregamento: 'termina',
    gatilhos: [gatilho(aoDizer('Page loaded'), ({ servico }) => servico.runFarm({ ...PEDIDO, targetUrl: 'https://www.tiktok.com/@alguem/video/1' }))],
  }),
  cena('uma segunda corrida começa no meio da espera entre os lotes', {
    perfis: TRES_PERFIS,
    carregamento: 'termina',
    acao: correr({ batchSize: 2, launchDelay: 2 }),
    gatilhos: [gatilho(aoDizer('Next batch in'), ({ servico }) => servico.runFarm({ ...PEDIDO, profileIds: ['profile_02'] }))],
  }),
  cena('duas corridas pelo canal, a segunda logo depois da primeira', {
    acao: emSequencia(registrarOsCanais, chamarOCanal('farm:run', PEDIDO), esperarOutraVolta, chamarOCanal('farm:run', { ...PEDIDO, action: 'share' }), esperarACorrida),
  }),
];

const cenasDeCanal = [
  cena('o canal farm:run devolve sucesso e a corrida segue sozinha', { acao: emSequencia(registrarOsCanais, chamarOCanal('farm:run', PEDIDO), esperarACorrida) }),
  cena('o canal farm:run com pedido que quebra devolve sucesso e registra o erro', { acao: emSequencia(registrarOsCanais, chamarOCanal('farm:run', { ...PEDIDO, action: undefined }), esperarACorrida) }),
  cena('o canal farm:run sem perfil devolve sucesso e registra a recusa', { perfis: [], acao: emSequencia(registrarOsCanais, chamarOCanal('farm:run', PEDIDO), esperarACorrida) }),
  cena('o canal farm:stop no meio da corrida', {
    acao: emSequencia(registrarOsCanais, chamarOCanal('farm:run', PEDIDO), esperarOutraVolta, chamarOCanal('farm:stop'), esperarACorrida),
  }),
  cena('o canal farm:stop sem corrida', { acao: emSequencia(registrarOsCanais, chamarOCanal('farm:stop')) }),
];

const ACOES = ['like', 'subscribe', 'comment', 'share', 'watch', 'dance'];
const ENDERECOS_DE_PLATAFORMA = [
  'https://www.youtube.com/watch?v=abc',
  'https://youtu.be/abc',
  'https://www.tiktok.com/@alguem/video/1',
  'https://www.instagram.com/p/xyz/',
  'https://twitter.com/alguem/status/1',
  'https://x.com/alguem/status/1',
  'https://example.com/pagina',
];

const CAMINHOS = [
  { nome: 'o navegador', fazer: cenaDeCorrida },
  { nome: 'a janela do Electron', fazer: cenaDeCorridaNaJanela },
];

const cenasDeAcao = CAMINHOS.flatMap(caminho => ACOES.map(acao => caminho.fazer(`${caminho.nome}: ação ${acao}`, { action: acao })));

const cenasDeComentario = CAMINHOS.flatMap(caminho => [undefined, '', 'Muito bom!', 'com "aspas" e `crase`', 'emoji 🎉'].map(texto => caminho.fazer(`${caminho.nome}: comentário ${inspect(texto)}`, { action: 'comment', commentText: texto })));

const cenasDePlataforma = CAMINHOS.flatMap(caminho => ENDERECOS_DE_PLATAFORMA.map(endereco => caminho.fazer(`${caminho.nome}: plataforma de ${endereco}`, { targetUrl: endereco })));

const cenasDeAcaoQueFalha = CAMINHOS.flatMap(caminho => [
  caminho.fazer(`${caminho.nome}: a ação devolve falha`, {}, { acaoDevolve: { success: false, error: 'botão não achado' } }),
  caminho.fazer(`${caminho.nome}: a ação devolve nulo e conta como sucesso`, {}, { acaoDevolve: null }),
  caminho.fazer(`${caminho.nome}: a ação devolve vazio e conta como sucesso`, {}, { acaoDevolve: undefined }),
  caminho.fazer(`${caminho.nome}: a ação lança`, {}, { acaoLanca: 'Execution context was destroyed' }),
  caminho.fazer(`${caminho.nome}: assistir espera 45 s`, { action: 'watch' }),
]);

const ATRASOS = [0, 1, 3, 5, 5.5, 6, 10, '7', undefined, null, -2];

const cenasDeAtraso = CAMINHOS.flatMap(caminho => ATRASOS.map(atraso => caminho.fazer(`${caminho.nome}: atraso humano ${inspect(atraso)}`, { actionDelay: atraso })));

const MODOS_DE_JANELA = [
  ['padrão sem modo', { windowMode: undefined, screenResolution: undefined }],
  ['personalizada 1024x768', { screenResolution: '1024x768' }],
  ['personalizada sem resolução no Android', { platform: 'android', screenResolution: undefined }],
  ['personalizada sem resolução no Mac', { platform: 'mac', screenResolution: undefined }],
  ['maximizada no Windows', { windowMode: 'maximized' }],
  ['maximizada no Android', { windowMode: 'maximized', platform: 'android' }],
  ['maximizada no iOS', { windowMode: 'maximized', platform: 'ios' }],
  ['maximizada no Linux', { windowMode: 'maximized', platform: 'linux' }],
];

const TELA = { tela: { bounds: { width: 1920, height: 1080 } } };

const cenasDeJanelaDoPerfil = MODOS_DE_JANELA.flatMap(([nome, mudanca]) => [
  cenaDeCorrida(`navegador, janela ${nome}`, {}, { perfis: [{ ...PERFIL, ...mudanca }], ...TELA }),
  cenaDeCorridaNaJanela(`janela do Electron, janela ${nome}`, {}, { perfis: [{ ...PERFIL_NA_JANELA, ...mudanca }], ...TELA }),
]);

const cenasDeTela = ['erro', {}, { bounds: { width: 0, height: 0 } }].flatMap((tela, posicao) => [
  cenaDeCorrida(`navegador maximizado com a tela ${posicao}`, {}, { perfis: [{ ...PERFIL, windowMode: 'maximized' }], tela }),
  cenaDeCorridaNaJanela(`janela do Electron maximizada com a tela ${posicao}`, {}, { perfis: [{ ...PERFIL_NA_JANELA, windowMode: 'maximized' }], tela }),
]);

const CAMPOS = [
  ['aceleração desligada', { hardwareAcceleration: 'disable' }],
  ['TLS aberto', { disableTlsFeatures: 'open' }],
  ['aceleração desligada e TLS aberto', { hardwareAcceleration: 'disable', disableTlsFeatures: 'open' }],
  ['sem agente de usuário', { ua: undefined }],
  ['proxy comum', { proxy: 'proxy.test:8080' }],
  ['proxy com senha', { proxy: 'usuario:senha@proxy.test:8080' }],
  ['proxy só de espaços', { proxy: '   ' }],
  ['fuso e idioma escritos', { timezone: 'America/Recife', locale: 'pt-BR' }],
  ['fuso e idioma vazios', { timezone: '', locale: '' }],
  ['latitude e longitude', { latitude: -8.05, longitude: -34.9 }],
  ['latitude e longitude nulas', { latitude: null, longitude: null }],
  ['latitude e longitude zero', { latitude: 0, longitude: 0 }],
];

const cenasDeCampos = CAMPOS.flatMap(([nome, mudanca]) => [
  cenaDeCorrida(`Chrome com ${nome}`, {}, { perfis: [{ ...PERFIL, ...mudanca }] }),
  cenaDeCorrida(`Firefox com ${nome}`, {}, { perfis: [{ ...PERFIL, browser: 'firefox', ...mudanca }] }),
  cenaDeCorridaNaJanela(`janela do Electron com ${nome}`, {}, { perfis: [{ ...PERFIL_NA_JANELA, ...mudanca }] }),
]);

const NAVEGADORES = ['chrome', 'brave', 'vivaldi', 'firefox'];
const METODO_DO_NAVEGADOR = { chrome: 'getChromeExecutablePath', brave: 'getBraveExecutablePath', vivaldi: 'getVivaldiExecutablePath', firefox: 'getFirefoxExecutablePath' };
const FORA_DA_TABELA = [undefined, null, '', 'aloha', 'edge', 'Chrome', 'constructor', '__proto__', 5, ['chrome']];

const cenasDeNavegador = [
  ...NAVEGADORES.flatMap(navegador => [
    cenaDeCorrida(`navegador ${navegador} achado`, {}, { perfis: [{ ...PERFIL, browser: navegador }] }),
    cenaDeCorridaNaJanela(`navegador ${navegador} não achado (nulo): abre a janela`, {}, { perfis: [{ ...PERFIL, browser: navegador }], executaveis: { [METODO_DO_NAVEGADOR[navegador]]: null } }),
    cenaDeCorridaNaJanela(`navegador ${navegador} não achado (indefinido): abre a janela`, {}, { perfis: [{ ...PERFIL, browser: navegador }], executaveis: { [METODO_DO_NAVEGADOR[navegador]]: undefined } }),
  ]),
  ...FORA_DA_TABELA.map(navegador => cenaDeCorridaNaJanela(`navegador ${inspect(navegador)} abre a janela do Electron`, {}, { perfis: [{ ...PERFIL, browser: navegador }] })),
  cenaDeCorrida('perfil sem navegador escolhido corre pelo Chrome', {}, { perfis: [{ ...PERFIL, browser: undefined }] }),
  cenaDeCorrida('a busca do executável que quebra cai no erro da corrida', {}, { acao: emSequencia(preparando(({ servico }) => { servico.getChromeExecutablePath = () => { throw new Error('sem chrome'); }; }), correr()) }),
];

const cenasDeTentativas = [
  cenaDeCorrida('abre na primeira tentativa, com a pasta olhada no lançamento', {}, { pastaNoLancamento: true }),
  cenaDeCorrida('travas Singleton saem e o resto da pasta fica', {}, { pastaNoLancamento: true, antes: ['SingletonLock', 'SingletonCookie', 'SingletonSocket', 'Cookies', 'Default/Preferences'] }),
  cenaDeCorrida('uma pasta Singleton que não se apaga como arquivo não atrapalha', {}, { pastaNoLancamento: true, antes: ['SingletonDir/', 'Cookies'] }),
  cenaDeCorrida('falha na primeira e abre na segunda: apaga a pasta e espera 3 s', {}, { pastaNoLancamento: true, falhasDeLancamento: ['Failed to launch'], antes: ['SingletonLock', 'Default/Cookies'] }),
  cenaDeCorrida('falha na primeira e na segunda e abre na terceira: espera 3,5 s', {}, { pastaNoLancamento: true, falhasDeLancamento: ['Failed to launch', 'Profile locked'], antes: ['Default/Cookies'] }),
  cenaDeCorrida('as três falham: erro do perfil e fim', {}, { pastaNoLancamento: true, falhasDeLancamento: ['erro um', 'erro dois', 'erro três'], antes: ['Default/Cookies'] }),
  cenaDeCorrida('as três falham com Firefox', {}, { perfis: [{ ...PERFIL, browser: 'firefox' }], falhasDeLancamento: ['erro um', 'erro dois', 'erro três'] }),
  cenaDeCorrida('o erro sem mensagem na última tentativa', {}, { falhasDeLancamento: ['erro um', 'erro dois', ' '] }),
  cenaDeCorrida('o disfarce que quebra cai no erro da corrida e fecha o contexto', {}, { disfarceLanca: 'disfarce quebrou' }),
  cenaDeCorrida('o script de início que falha é engolido', {}, { initScriptFalha: 'init quebrou' }),
  cenaDeCorrida('sem páginas abertas a corrida abre a nova página', {}, { semPaginas: true }),
  cenaDeCorrida('a nova página que falha cai no erro da corrida', {}, { semPaginas: true, novaPaginaFalha: 'newPage quebrou' }),
  cenaDeCorrida('a página que demora é engolida e a corrida segue', {}, { paginaDemora: true }),
  cenaDeCorrida('o contexto que não fecha é engolido', {}, { fecharContextoFalha: 'close quebrou' }),
  cenaDeCorrida('o contexto que não fecha é engolido também no erro', {}, { fecharContextoFalha: 'close quebrou', disfarceLanca: 'disfarce quebrou' }),
  cenaDeCorrida('os avisos da página que falham são engolidos', {}, { avisosLancam: 'avisos quebraram' }),
  cenaDeCorrida('a rolagem que falha é engolida', {}, { rolagemLanca: 'rolagem quebrou' }),
  cenaDeCorrida('a leitura do e-mail que falha é engolida', { actionDelay: 3 }, { emailLanca: 'leitura quebrou' }),
];

const cenasDeNavegadorComEmail = [
  ['e-mail novo: grava no perfil, avisa e volta a rodar', 'conta@exemplo.com'],
  ['e-mail aparado', '  conta@exemplo.com \n'],
  ['e-mail só de espaços é ignorado', '   '],
  ['e-mail vazio é ignorado', ''],
  ['valor que não é texto é ignorado', 42],
  ['página sem e-mail', null],
].flatMap(([nome, email]) => [
  cenaDeCorrida(`navegador: ${nome}`, {}, { email }),
  cenaDeCorridaNaJanela(`janela do Electron: ${nome}`, {}, { email }),
]);

const cenasDoEmailDoPerfil = [
  cenaDeCorrida('navegador: o mesmo e-mail do perfil não muda nada', {}, { perfis: [{ ...PERFIL, email: 'conta@exemplo.com' }], email: 'conta@exemplo.com' }),
  cenaDeCorridaNaJanela('janela do Electron: o mesmo e-mail do perfil não muda nada', {}, { perfis: [{ ...PERFIL_NA_JANELA, email: 'conta@exemplo.com' }], email: 'conta@exemplo.com' }),
  cenaDeCorrida('navegador: outro e-mail no perfil é trocado', {}, { perfis: [{ ...PERFIL, email: 'velho@exemplo.com' }], email: 'novo@exemplo.com' }),
  cenaDeCorridaNaJanela('janela do Electron: outro e-mail no perfil é trocado', {}, { perfis: [{ ...PERFIL_NA_JANELA, email: 'velho@exemplo.com' }], email: 'novo@exemplo.com' }),
  cenaDeCorrida('navegador: a gravação do e-mail some com o perfil da lista', {}, { email: 'conta@exemplo.com', gatilhos: [gatilho(aoDizer('Page loaded'), ({ servico }) => { servico.profiles.length = 0; })] }),
  cenaDeCorridaNaJanela('janela do Electron: a gravação do e-mail some com o perfil da lista', {}, { email: 'conta@exemplo.com', gatilhos: [gatilho(aoDizer('Page loaded'), ({ servico }) => { servico.profiles.length = 0; })] }),
  cenaDeCorrida('navegador: o e-mail com a corrida parada pelo botão antes da leitura', {}, { email: 'conta@exemplo.com', gatilhos: pararQuando(aoChamar('setTimeout', 3000)) }),
];

const cenasDeGeo = [
  ['fuso e idioma ótimos, com resposta', { timezone: 'optimal', locale: 'optimal', latitude: 1, longitude: 2 }, [respostaDoGeo({ countryCode: 'DE' })]],
  ['só o fuso ótimo, com resposta', { timezone: 'optimal', locale: 'pt-BR' }, [respostaDoGeo({ countryCode: 'DE' })]],
  ['só o idioma ótimo, com resposta', { timezone: 'America/Recife', locale: 'optimal' }, [respostaDoGeo({ countryCode: 'DE' })]],
  ['só o fuso ótimo, sem resposta', { timezone: 'optimal', locale: 'pt-BR' }, []],
  ['fuso e idioma ótimos, sem resposta', { timezone: 'optimal', locale: 'optimal', latitude: 1, longitude: 2 }, []],
  ['fuso e idioma ótimos, com resposta sem coordenadas', { timezone: 'optimal', locale: 'optimal', latitude: 1, longitude: 2 }, [respostaDoGeo({ lat: 0, lon: 0, countryCode: '' })]],
  ['fuso e idioma ótimos, com a rede fora do ar', { timezone: 'optimal', locale: 'optimal' }, [{ erro: 'net::ERR_CONNECTION_RESET' }]],
].flatMap(([nome, mudanca, conexao]) => [
  cenaDeCorrida(`Chrome: ${nome}`, {}, { perfis: [{ ...PERFIL, proxy: 'usuario:senha@proxy.test:80', ...mudanca }], conexao }),
  cenaDeCorrida(`Chrome sem proxy: ${nome}`, {}, { perfis: [{ ...PERFIL, ...mudanca }], conexao }),
]);

const cenasDeGeoQueLanca = [
  cenaDeCorrida('a consulta ótima que lança faz tentar de novo', {}, {
    perfis: [{ ...PERFIL, timezone: 'optimal', locale: 'optimal' }],
    acao: emSequencia(preparando(({ servico }) => { servico.getOptimalGeoDetails = async () => { throw new Error('geo quebrou'); }; }), correr()),
  }),
  cenaDeCorrida('a consulta ótima só responde na segunda tentativa', {}, {
    perfis: [{ ...PERFIL, proxy: 'usuario:senha@proxy.test:80', timezone: 'optimal', locale: 'optimal' }],
    falhasDeLancamento: ['primeira falhou'],
    conexao: [respostaDoGeo({ countryCode: 'JP' })],
  }),
];

const cenasDeProxyNaJanela = [
  cenaDeCorridaNaJanela('janela: proxy sem usuário', {}, { perfis: [{ ...PERFIL_NA_JANELA, proxy: 'proxy.test:8080' }] }),
  cenaDeCorridaNaJanela('janela: proxy com usuário registra o tratador de login', {}, { perfis: [{ ...PERFIL_NA_JANELA, proxy: 'usuario:senha@proxy.test:8080' }] }),
  cenaDeCorridaNaJanela('janela: proxy só com espaços', {}, { perfis: [{ ...PERFIL_NA_JANELA, proxy: '   ' }] }),
  cenaDeCorridaNaJanela('janela: a configuração do proxy que falha é registrada e a corrida segue', {}, { perfis: [{ ...PERFIL_NA_JANELA, proxy: 'usuario:senha@proxy.test:8080' }], setProxyFalha: 'proxy recusado' }),
  cena('janela: dois perfis com proxy, cada um com a sua sessão', {
    perfis: [{ ...PERFIL_NA_JANELA, proxy: 'a:b@proxy.test:1' }, { ...perfilNumero(2, PERFIL_NA_JANELA), proxy: 'c:d@proxy.test:2' }],
    carregamento: 'termina',
    acao: correr({ batchSize: 2, launchDelay: 1 }),
  }),
  cena('janela: o mesmo perfil corre duas vezes e a sessão tem um tratador só', {
    perfis: [{ ...PERFIL_NA_JANELA, proxy: 'a:b@proxy.test:1' }],
    carregamento: 'termina',
    acao: emSequencia(correr(), correr()),
  }),
];

const cenasDeCarregamentoDaJanela = [
  cenaDeCorridaNaJanela('janela: a página nunca termina de carregar e o limite de 12 s para a carga', {}, { carregamento: undefined }),
  cenaDeCorridaNaJanela('janela: parar a carga que falha é engolido', {}, { carregamento: undefined, pararCargaFalha: 'stop quebrou' }),
  cenaDeCorridaNaJanela('janela: o carregamento que falha termina a espera', {}, { carregamento: 'falha' }),
  cenaDeCorridaNaJanela('janela: o carregamento que termina libera a espera', {}, { carregamento: 'termina' }),
  cenaDeCorridaNaJanela('janela: o script furtivo volta a cada navegação e a cada carga', {}, {
    gatilhos: [gatilho(aoChamar('janela.loadURL', ENDERECO), ambiente => {
      const ouvintes = ambiente.janelas[0].webContents.ouvintes;
      (ouvintes['did-navigate'] || []).forEach(funcao => funcao());
      (ouvintes['did-finish-load'] || []).forEach(funcao => funcao());
    })],
  }),
  cenaDeCorridaNaJanela('janela: a janela que não abre cai no erro da corrida', {}, { janelaFalha: 'BrowserWindow quebrou' }),
  cena('janela: a janela que não abre no segundo perfil não derruba o primeiro', {
    perfis: [PERFIL_NA_JANELA, perfilNumero(2, PERFIL_NA_JANELA)],
    carregamento: 'termina',
    acao: correr({ batchSize: 2, launchDelay: 1 }),
    gatilhos: [gatilho(aoChamar('BrowserWindow'), ambiente => { ambiente.cena = { ...ambiente.cena, janelaFalha: 'BrowserWindow quebrou' }; })],
  }),
  cenaDeCorridaNaJanela('janela: a janela já destruída na hora de fechar não é fechada de novo', {}, { gatilhos: [gatilho(aoChamar('setTimeout', 3000), destruirAJanela)] }),
];

const cenasDeJanelaDestruida = [
  ['no meio da espera dos avisos', aoChamar('setTimeout', 2000)],
  ['no meio da espera antes da rolagem', aoChamar('setTimeout', 1500)],
  ['no meio da espera do atraso humano', aoChamar('setTimeout', 3000)],
  ['logo depois de carregar', aoDizer('Page loaded')],
].map(([nome, quando]) => cenaDeCorridaNaJanela(`janela: destruída ${nome}, o acesso lança`, {}, { conteudoDaJanelaDestruidaLanca: true, gatilhos: [gatilho(quando, destruirAJanela)] }));

const cenasDeParadaNoNavegador = [
  ['antes de abrir, no começo da primeira tentativa', { falhasDeLancamento: ['x'] }, aoDizer('Attempt 1/3 failed')],
  ['depois da espera da segunda tentativa', { falhasDeLancamento: ['x'] }, aoChamar('setTimeout', 3000)],
  ['depois da espera da terceira tentativa', { falhasDeLancamento: ['x', 'y'] }, aoChamar('setTimeout', 3500)],
  ['durante a consulta do fuso ótimo', { perfis: [{ ...PERFIL, proxy: 'usuario:senha@proxy.test:80', timezone: 'optimal', locale: 'optimal' }], conexao: [respostaDoGeo()] }, aoDizer('Fetching optimal geo-sync')],
  ['durante a consulta do fuso ótimo sem resposta', { perfis: [{ ...PERFIL, timezone: 'optimal', locale: 'optimal' }], conexao: [] }, aoDizer('Fetching optimal geo-sync')],
  ['durante o lançamento', {}, aoChamar('chromium.launchPersistentContext')],
  ['depois dos scripts de início', {}, aoChamar('contexto.addInitScript')],
  ['durante a navegação', {}, aoChamar('pagina.goto')],
  ['durante a primeira limpeza de avisos', {}, aoChamar('pagina.evaluate', 'fechar-avisos')],
  ['durante a espera dos avisos', {}, aoChamar('setTimeout', 2000)],
  ['durante a leitura do e-mail', { email: 'conta@exemplo.com' }, aoChamar('pagina.evaluate', 'detectar-email')],
  ['durante a espera antes da rolagem', {}, aoChamar('setTimeout', 1500)],
  ['durante a espera do atraso humano', {}, aoChamar('setTimeout', 3000)],
  ['durante a ação', {}, aoChamar('pagina.evaluate', 'acao')],
  ['depois da ação, na espera de fechar', {}, aoDizer('LIKE done')],
].flatMap(([nome, extras, quando]) => [
  cenaDeCorrida(`parar no navegador ${nome}`, {}, { ...extras, gatilhos: pararQuando(quando) }),
  cenaDeCorrida(`só levantar o aviso de parar no navegador ${nome}`, {}, { ...extras, gatilhos: pararQuando(quando, levantarOAviso) }),
]);

const cenasDeParadaNaJanela = [
  ['depois de criar a janela', {}, aoChamar('BrowserWindow')],
  ['durante a carga', {}, aoChamar('janela.loadURL', ENDERECO)],
  ['durante a carga que nunca termina', { carregamento: undefined }, aoChamar('setTimeout', 12000)],
  ['durante a primeira limpeza de avisos', {}, aoChamar('webContents.executeJavaScript', 'fechar-avisos')],
  ['durante a espera dos avisos', {}, aoChamar('setTimeout', 2000)],
  ['durante a leitura do e-mail', { email: 'conta@exemplo.com' }, aoChamar('webContents.executeJavaScript', 'detectar-email')],
  ['durante a espera antes da rolagem', {}, aoChamar('setTimeout', 1500)],
  ['durante a espera do atraso humano', {}, aoChamar('setTimeout', 3000)],
  ['durante a ação', {}, aoChamar('webContents.executeJavaScript', 'acao')],
  ['depois da ação, na espera de fechar', {}, aoDizer('LIKE done')],
].flatMap(([nome, extras, quando]) => [
  cenaDeCorridaNaJanela(`parar na janela ${nome}`, {}, { ...extras, gatilhos: pararQuando(quando) }),
  cenaDeCorridaNaJanela(`só levantar o aviso de parar na janela ${nome}`, {}, { ...extras, gatilhos: pararQuando(quando, levantarOAviso) }),
]);

const abrirOLoginDurante = (id, plataforma = 'youtube') => ambiente => { ambiente.corridas.push(ambiente.servico.openLoginBrowser(id, plataforma)); };

const cenasDoLoginDuranteACorrida = [
  cena('navegador: o login de outro perfil durante a corrida é recusado', {
    perfis: [PERFIL, OUTRO_PERFIL],
    gatilhos: [gatilho(aoDizer('Page loaded'), abrirOLoginDurante('profile_02'))],
  }),
  cena('navegador: o login de outro perfil enquanto o navegador abre é recusado', {
    perfis: [PERFIL, OUTRO_PERFIL],
    gatilhos: [gatilho(aoDizer('Launching CHROME via'), abrirOLoginDurante('profile_02'))],
  }),
  cena('navegador: o login do mesmo perfil durante a corrida traz o navegador para a frente', {
    gatilhos: [gatilho(aoDizer('Page loaded'), abrirOLoginDurante('profile_01'))],
  }),
  cena('navegador: o login de outro perfil depois da corrida acabar abre normalmente', {
    perfis: [PERFIL, OUTRO_PERFIL],
    acao: emSequencia(correr(), ({ servico }) => servico.openLoginBrowser('profile_02', 'youtube')),
  }),
  cena('navegador: o login de outro perfil depois de uma corrida que falhou abre normalmente', {
    perfis: [PERFIL, OUTRO_PERFIL],
    falhasDeLancamento: ['um', 'dois', 'três'],
    acao: emSequencia(correr(), ({ servico }) => servico.openLoginBrowser('profile_02', 'youtube')),
  }),
  cena('navegador: o login de outro perfil depois de uma corrida que quebrou abre normalmente', {
    perfis: [PERFIL, OUTRO_PERFIL],
    disfarceLanca: 'disfarce quebrou',
    acao: emSequencia(correr(), ({ servico }) => servico.openLoginBrowser('profile_02', 'youtube')),
  }),
  cenaNaJanela('janela: o login de outro perfil durante a corrida não é recusado', {
    perfis: [PERFIL_NA_JANELA, perfilNumero(2, PERFIL_NA_JANELA)],
    gatilhos: [gatilho(aoDizer('Page loaded'), abrirOLoginDurante('profile_02'))],
  }),
  cenaNaJanela('janela: o login do mesmo perfil durante a corrida dá foco à janela', {
    gatilhos: [gatilho(aoDizer('Page loaded'), abrirOLoginDurante('profile_01'))],
  }),
];

const cenasDoStatus = ['success', 'error', 'running', 'idle'].flatMap(status => [
  cena(`_updateStatus ${status} com data falsa e janela principal`, { acao: emSequencia(preparando(({ servico }) => servico._updateStatus('profile_01', status))) }),
  cena(`_updateStatus ${status} sem janela principal`, { semJanelaPrincipal: true, acao: emSequencia(preparando(({ servico }) => servico._updateStatus('profile_01', status))) }),
  cena(`_updateStatus ${status} com janela principal destruída`, { janelaPrincipalDestruida: true, acao: emSequencia(preparando(({ servico }) => servico._updateStatus('profile_01', status))) }),
  cena(`_updateStatus ${status} de perfil que não existe`, { acao: emSequencia(preparando(({ servico }) => servico._updateStatus('profile_99', status))) }),
  cena(`_updateStatus ${status} de perfil com e-mail`, { perfis: [{ ...PERFIL, email: 'conta@exemplo.com' }], acao: emSequencia(preparando(({ servico }) => servico._updateStatus('profile_01', status))) }),
]);

const cenasDoStatusNaCorrida = [
  cenaDeCorrida('a corrida com datas falsas grava o último estado e a data de cada fim', {}, {}),
  cenaDeCorridaNaJanela('a corrida na janela com datas falsas grava o último estado e a data de cada fim', {}, {}),
  cenaDeCorrida('a corrida que falha com datas falsas', {}, { falhasDeLancamento: ['um', 'dois', 'três'] }),
  cena('dois perfis com datas falsas', { perfis: [PERFIL, OUTRO_PERFIL], acao: correr({ batchSize: 2, launchDelay: 1 }) }),
  cena('o status que muda para running quando acha o e-mail, com datas falsas', { email: 'conta@exemplo.com' }),
];

const preparoDaPasta = cenas => cenas.map(item => {
  if (!item.antes) return item;
  const { antes, ...resto } = item;
  const criar = preparando(({ ambiente }) => {
    for (const nome of antes) {
      const destino = path.join(ambiente.pastaDeDados, 'farm_profiles', 'profile_01', nome);
      if (nome.endsWith('/')) fs.mkdirSync(destino, { recursive: true });
      else {
        fs.mkdirSync(path.dirname(destino), { recursive: true });
        fs.writeFileSync(destino, 'x');
      }
    }
  });
  return { ...resto, acao: emSequencia(criar, resto.acao || correr()) };
});

const CENAS = preparoDaPasta([
  ...cenasDoPedido,
  ...cenasDeLotes,
  ...cenasDeParada,
  ...cenasDeCanal,
  ...cenasDeAcao,
  ...cenasDeComentario,
  ...cenasDePlataforma,
  ...cenasDeAcaoQueFalha,
  ...cenasDeAtraso,
  ...cenasDeJanelaDoPerfil,
  ...cenasDeTela,
  ...cenasDeCampos,
  ...cenasDeNavegador,
  ...cenasDeTentativas,
  ...cenasDeNavegadorComEmail,
  ...cenasDoEmailDoPerfil,
  ...cenasDeGeo,
  ...cenasDeGeoQueLanca,
  ...cenasDeProxyNaJanela,
  ...cenasDeCarregamentoDaJanela,
  ...cenasDeJanelaDestruida,
  ...cenasDeParadaNoNavegador,
  ...cenasDeParadaNaJanela,
  ...cenasDoLoginDuranteACorrida,
  ...cenasDoStatus,
  ...cenasDoStatusNaCorrida,
]);

module.exports = { CENAS, PEDIDO, PERFIL, PERFIL_NA_JANELA };
