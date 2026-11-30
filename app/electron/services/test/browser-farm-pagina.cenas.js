'use strict';
const { rodarUmPerfilDaCorrida } = require('./browser-farm-pagina.palco');

const PERFIL_NO_PLAYWRIGHT = { id: 'profile_01', name: 'Profile 01', platform: 'windows', browser: 'chrome', ua: 'UA-DE-TESTE', screenResolution: '800x600', windowMode: 'custom' };
const PERFIL_NA_JANELA = { ...PERFIL_NO_PLAYWRIGHT, browser: 'aloha' };

const ACOES = ['like', 'subscribe', 'comment', 'share', 'watch', 'dance'];
const ENDERECOS = [
  'https://www.youtube.com/watch?v=abc',
  'https://www.tiktok.com/@alguem/video/1',
  'https://www.instagram.com/p/xyz/',
  'https://twitter.com/alguem/status/1',
  'https://example.com/pagina',
  '',
];

const CAMINHOS = [
  { nome: 'Playwright', perfil: PERFIL_NO_PLAYWRIGHT, carregamento: undefined },
  { nome: 'janela do Electron', perfil: PERFIL_NA_JANELA, carregamento: 'termina' },
];

const preparar = servico => {
  servico.currentRunId = 'corrida-1';
  servico.getChromeExecutablePath = () => '/navegador/chrome';
  servico.getStealthSpoofScript = perfil => `<disfarce ${perfil.id}>`;
};

const correr = ({ endereco = ENDERECOS[0], acao = 'like', atraso = 3, comentario }) => async ({ servico }) => {
  preparar(servico);
  return rodarUmPerfilDaCorrida(servico, servico.profiles[0], { endereco, acao, atraso, comentario }, 'corrida-1');
};

const cenaDaCorrida = (caminho, { nome, argumentos = {}, mudancaDoPerfil = {}, ...extras }) => ({
  nome: `corrida pela ${caminho.nome}: ${nome}`,
  perfis: [{ ...caminho.perfil, ...mudancaDoPerfil }],
  carregamento: caminho.carregamento,
  roteiro: correr(argumentos),
  ...extras,
});

const cenasDeCadaAcao = CAMINHOS.flatMap(caminho => ACOES.map((acao, i) => cenaDaCorrida(caminho, {
  nome: `ação ${acao} na página ${ENDERECOS[i] || '(sem endereço)'}`,
  argumentos: { acao, endereco: ENDERECOS[i] },
})));

const ACOES_COM_NOME_ESTRANHO = ['constructor', '__proto__', null];

const cenasDeAcaoComNomeEstranho = CAMINHOS.flatMap(caminho => ACOES_COM_NOME_ESTRANHO.map(acao => cenaDaCorrida(caminho, {
  nome: `ação ${acao} não existe`,
  argumentos: { acao },
})));

const cenasDeAcaoQueNaoETexto = CAMINHOS.map(caminho => cenaDaCorrida(caminho, {
  nome: 'ação ["like"], que não é texto, não existe',
  argumentos: { acao: ['like'] },
}));

const COMENTARIOS = [
  ['sem texto usa o texto padrão', undefined],
  ['com texto vazio usa o texto padrão', ''],
  ['só com espaços é usado como veio', '   '],
  ['com aspas, barra, emoji e quebra de linha', 'Olá "mundo" 🔥 \\ fim\nlinha 2'],
  ['com texto de mais de trinta caracteres', 'um comentário bem comprido, que passa dos trinta caracteres do aviso'],
];

const cenasDeComentario = CAMINHOS.flatMap(caminho => COMENTARIOS.map(([nome, comentario]) => cenaDaCorrida(caminho, {
  nome: `comentário ${nome}`,
  argumentos: { acao: 'comment', comentario },
})));

const RESPOSTAS = [
  ['nulo vira sucesso', { acaoDevolve: null }],
  ['indefinido vira sucesso', { acaoDevolve: undefined }],
  ['sucesso explícito', { acaoDevolve: { success: true } }],
  ['falha devolvida pela página vira erro', { acaoDevolve: { success: false, error: 'Like button not found — try scrolling or logging in' } }],
  ['exceção da página vira erro', { acaoLanca: 'Execution context was destroyed' }],
];

const cenasDeResposta = CAMINHOS.flatMap(caminho => RESPOSTAS.map(([nome, extras]) => cenaDaCorrida(caminho, {
  nome: `resposta da ação: ${nome}`,
  argumentos: { acao: 'like' },
  ...extras,
})));

const EMAILS = [
  ['e-mail novo é aparado e gravado no perfil', { email: '  novo@exemplo.com  ' }, {}],
  ['e-mail igual ao do perfil não muda nada', { email: 'novo@exemplo.com' }, { email: 'novo@exemplo.com' }],
  ['só espaços é ignorado', { email: '   ' }, {}],
  ['valor que não é texto é ignorado', { email: 42 }, {}],
  ['página sem e-mail', { email: null }, {}],
];

const cenasDeEmail = CAMINHOS.flatMap(caminho => EMAILS.map(([nome, extras, mudancaDoPerfil]) => cenaDaCorrida(caminho, {
  nome: `detecção: ${nome}`,
  argumentos: { acao: 'share' },
  mudancaDoPerfil,
  ...extras,
})));

const cenasDeAtraso = CAMINHOS.flatMap(caminho => [0, 5, 10].map(atraso => cenaDaCorrida(caminho, {
  nome: `atraso humano de ${atraso}s`,
  argumentos: { acao: 'subscribe', atraso },
})));

const cenasDeCarregamento = [
  cenaDaCorrida(CAMINHOS[0], { nome: 'a página demora e a corrida segue', argumentos: { acao: 'like' }, paginaDemora: true }),
  cenaDaCorrida(CAMINHOS[1], { nome: 'a página não termina de carregar em 12 s', argumentos: { acao: 'like' }, carregamento: undefined }),
  cenaDaCorrida(CAMINHOS[1], { nome: 'o carregamento da janela falha', argumentos: { acao: 'like' }, carregamento: 'falha' }),
];

const abrirOLogin = async ({ servico }) => {
  preparar(servico);
  return servico.openLoginBrowser('profile_01', 'youtube');
};

const cenasDeLogin = [
  {
    nome: 'login pelo Playwright: scripts de início, vigia do e-mail e fechamento',
    perfis: [PERFIL_NO_PLAYWRIGHT],
    email: 'conta@exemplo.com',
    roteiro: async contexto => {
      const aberto = await abrirOLogin(contexto);
      await contexto.ambiente.passarOIntervalo();
      await contexto.servico.playwrightContexts.get('profile_01').close();
      return aberto;
    },
  },
  {
    nome: 'login pela janela do Electron: scripts de navegação, vigia do e-mail e fechamento',
    perfis: [PERFIL_NA_JANELA],
    email: 'conta@exemplo.com',
    roteiro: async contexto => {
      const aberto = await abrirOLogin(contexto);
      const [janela] = contexto.ambiente.janelas;
      janela.webContents.ouvintes['did-navigate'].forEach(funcao => funcao());
      janela.webContents.ouvintes['did-finish-load'].forEach(funcao => funcao());
      await contexto.ambiente.passarOIntervalo();
      janela.close();
      return aberto;
    },
  },
];

const CENAS = [
  ...cenasDeCadaAcao,
  ...cenasDeAcaoComNomeEstranho,
  ...cenasDeAcaoQueNaoETexto,
  ...cenasDeComentario,
  ...cenasDeResposta,
  ...cenasDeEmail,
  ...cenasDeAtraso,
  ...cenasDeCarregamento,
  ...cenasDeLogin,
];

module.exports = { CENAS };
