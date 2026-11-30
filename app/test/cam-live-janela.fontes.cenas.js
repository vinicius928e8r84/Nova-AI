'use strict';

const { aguardar, avaliar, abrirPagina } = require('./cam-live-janela.palco');
const { auxiliaresDasFontes } = require('./cam-live-janela.fontes.pagina.cenas');

const FOTO = ['/fixtures/photo.png', 'photo.png', 'image/png'];
const TOM = ['/fixtures/tone.wav', 'tone.wav', 'audio/wav'];
const CHAVE_DO_ESTUDO = 'nova-camlive-studio';
const SEM_ARQUIVO = null;

const fontes = (ctx, expressao) => avaliar(ctx.cdp, `window.__fontes.${expressao}`);
const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');
const itensDe = (estado) => estado.P.scenes[0].items;
const idDoTipo = (estado, tipo) => itensDe(estado).find((item) => item.kind === tipo).id;
const idDoNome = (estado, nome) => itensDe(estado).find((item) => item.name === nome).id;

async function instalarAuxiliaresDasFontes(ctx) {
  await avaliar(ctx.cdp, `(${auxiliaresDasFontes.toString()})()`);
  await fontes(ctx, 'contarReproducoes()');
  await fontes(ctx, 'espiarMixer()');
}

async function abrirComFontes(ctx, deps, modoDaCaptura) {
  await abrirPagina(ctx.cdp, 'about:blank');
  await deps.abrirJanelaDaBancada(ctx);
  await instalarAuxiliaresDasFontes(ctx);
  if (modoDaCaptura) await fontes(ctx, `controlarCaptura(${argumentos(modoDaCaptura)})`);
  await deps.abrirPeloBotao(ctx);
}

async function lerSemImagem(ctx, deps) {
  const [estado, janela, capturas, aviso, chamadas, mixer, logs] = await Promise.all([
    deps.estadoDaJanela(ctx), deps.chamar(ctx, 'janela()'), fontes(ctx, 'lerCapturas()'), fontes(ctx, 'aviso()'),
    fontes(ctx, 'chamadasDoCanal()'), fontes(ctx, 'mixer()'), avaliar(ctx.cdp, 'window.__logs'),
  ]);
  return { ...estado, janela, capturas, aviso, chamadas, mixer, logs };
}

async function ver(ctx, deps, nome) {
  return { passo: nome, ...(await deps.estavel(() => lerSemImagem(ctx, deps), 'a janela não parou de mudar')) };
}

async function esperarCapturas(ctx, quantas) {
  await aguardar(async () => (await fontes(ctx, 'lerCapturas()')).length >= quantas, `a captura ${quantas} não foi pedida`);
}

async function esperarReproducoes(ctx, quantas) {
  await aguardar(async () => (await fontes(ctx, 'reproducoes()')) >= quantas, `a reprodução ${quantas} não começou`);
}

async function adicionarPeloMenu(ctx, deps, rotulo) {
  await deps.clicarEEsperar(ctx, '[data-m="add"]');
  await deps.clicarEEsperar(ctx, '.ctxm div', rotulo);
}

async function clicarNoItem(ctx, deps, acao, id) {
  await deps.clicarEEsperar(ctx, `[data-m="${acao}"][data-id="${id}"]`);
}

async function ocultarEMostrar(ctx, deps, id) {
  await clicarNoItem(ctx, deps, 'eye', id);
  await clicarNoItem(ctx, deps, 'eye', id);
}

async function definirNoItem(ctx, id, campo, valor) {
  await avaliar(ctx.cdp, `window.camLive.state().P.scenes[0].items.find((item) => item.id === ${JSON.stringify(id)})[${JSON.stringify(campo)}] = ${JSON.stringify(valor)}`);
}

async function cameraFalsa(ctx, deps) {
  await abrirComFontes(ctx, deps, 'real');
  const passos = [await ver(ctx, deps, 'abriu')];
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  await esperarReproducoes(ctx, 1);
  passos.push(await ver(ctx, deps, 'ligou a câmera'));
  const id = idDoTipo(await deps.estadoDaJanela(ctx), 'camera');
  await clicarNoItem(ctx, deps, 'eye', id);
  passos.push(await ver(ctx, deps, 'ocultou: a trilha parou'));
  await clicarNoItem(ctx, deps, 'eye', id);
  await esperarReproducoes(ctx, 2);
  passos.push(await ver(ctx, deps, 'mostrou: outra captura'));
  return passos;
}

async function telaECameraComRespostasControladas(ctx, deps) {
  await abrirComFontes(ctx, deps, 'falso');
  const passos = [];
  await adicionarPeloMenu(ctx, deps, 'Captura de Tela');
  passos.push(await ver(ctx, deps, 'tela sem fontes de captura'));
  await fontes(ctx, `responderCanal('screen-recorder:get-sources', ${JSON.stringify([{ id: 'window:5' }, { id: 'screen:2:0' }, { id: 'screen:1:0' }])})`);
  await adicionarPeloMenu(ctx, deps, 'Captura de Tela');
  await esperarReproducoes(ctx, 1);
  passos.push(await ver(ctx, deps, 'a primeira tela entre as fontes'));
  await fontes(ctx, `responderCanal('screen-recorder:get-sources', ${JSON.stringify([{ id: 'window:5' }])})`);
  await adicionarPeloMenu(ctx, deps, 'Captura de Tela');
  await esperarReproducoes(ctx, 2);
  passos.push(await ver(ctx, deps, 'sem tela, a primeira fonte'));
  const idDaTela = (await deps.estadoDaJanela(ctx)).R.sel;
  await definirNoItem(ctx, idDaTela, 'deviceId', 'tela-escolhida');
  await ocultarEMostrar(ctx, deps, idDaTela);
  await esperarReproducoes(ctx, 3);
  passos.push(await ver(ctx, deps, 'tela com o aparelho escolhido'));
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  await esperarReproducoes(ctx, 4);
  const idDaCamera = (await deps.estadoDaJanela(ctx)).R.sel;
  await definirNoItem(ctx, idDaCamera, 'deviceId', 'camera-escolhida');
  await ocultarEMostrar(ctx, deps, idDaCamera);
  await esperarReproducoes(ctx, 5);
  passos.push(await ver(ctx, deps, 'câmera com o aparelho escolhido'));
  return passos;
}

async function capturaRecusada(ctx, deps) {
  await abrirComFontes(ctx, deps, 'recusar');
  const passos = [];
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  passos.push(await ver(ctx, deps, 'a câmera foi recusada'));
  const id = (await deps.estadoDaJanela(ctx)).R.sel;
  await ocultarEMostrar(ctx, deps, id);
  passos.push(await ver(ctx, deps, 'ocultou e mostrou: sem nova tentativa'));
  await deps.clicarEEsperar(ctx, '[data-m="src-del"]');
  passos.push(await ver(ctx, deps, 'removeu o item com erro'));
  return passos;
}

async function capturaQueChegaTarde(ctx, deps) {
  await abrirComFontes(ctx, deps, 'segurar');
  const passos = [];
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  await esperarCapturas(ctx, 1);
  passos.push(await ver(ctx, deps, 'a câmera espera a permissão'));
  await deps.clicarEEsperar(ctx, '[data-m="src-del"]');
  await fontes(ctx, 'liberarCaptura(0)');
  passos.push(await ver(ctx, deps, 'removeu antes da permissão: a trilha parou'));
  await adicionarPeloMenu(ctx, deps, 'Câmera (só vídeo)');
  await esperarCapturas(ctx, 2);
  const id = (await deps.estadoDaJanela(ctx)).R.sel;
  await clicarNoItem(ctx, deps, 'eye', id);
  await clicarNoItem(ctx, deps, 'eye', id);
  await esperarCapturas(ctx, 3);
  passos.push(await ver(ctx, deps, 'ocultou e mostrou esperando a permissão'));
  await fontes(ctx, 'liberarCaptura(1)');
  await fontes(ctx, 'liberarCaptura(2)');
  await esperarReproducoes(ctx, 1);
  passos.push(await ver(ctx, deps, 'a permissão antiga parou e a nova ficou'));
  return passos;
}

const EXTENSOES_DE_IMAGEM = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'];
const EXTENSOES_DE_VIDEO = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv'];
const EXTENSOES_DE_AUDIO = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'flac'];
const semTipo = (extensao, prefixo) => [SEM_ARQUIVO, `${prefixo}.${extensao}`, ''];
const porExtensao = (extensoes, prefixo) => extensoes.map((extensao) => semTipo(extensao, prefixo));

const ARQUIVOS_POR_EXTENSAO = [
  ...porExtensao(EXTENSOES_DE_IMAGEM, 'imagem'), ...porExtensao(EXTENSOES_DE_VIDEO, 'video'), ...porExtensao(EXTENSOES_DE_AUDIO, 'audio'),
  semTipo('PNG', 'maiuscula'), semTipo('Mp3', 'mista'),
];

const ARQUIVOS_COM_TIPO = [
  [SEM_ARQUIVO, 'nome.mp3', 'image/png'], [SEM_ARQUIVO, 'nome.png', 'VIDEO/MP4'], [SEM_ARQUIVO, 'nome.mp4', 'Audio/Mpeg'],
  [SEM_ARQUIVO, 'nome.mp4', 'application/octet-stream'], [SEM_ARQUIVO, 'nome.mp3', 'application/octet-stream'],
];

const ARQUIVOS_IGNORADOS = [semTipo('xyz', 'estranho'), [SEM_ARQUIVO, 'relatorio.txt', 'text/plain'], [SEM_ARQUIVO, 'semextensao', '']];
const ARQUIVOS_COM_O_MESMO_NOME = [[SEM_ARQUIVO, 'repetido.png', ''], [SEM_ARQUIVO, 'repetido.jpg', ''], [SEM_ARQUIVO, '.png', ''], [SEM_ARQUIVO, 'repetido.bmp', '']];

const resumoDoItem = ({ name, kind, frame, path, visible }) => [name, kind, frame, path, visible];

async function verItens(ctx, deps, nome) {
  const [estado, aviso] = await Promise.all([deps.estavel(() => deps.estadoDaJanela(ctx), 'o estado não parou de mudar'), fontes(ctx, 'aviso()')]);
  const { sel, missing, srcErr, needGesture } = estado.R;
  return { passo: nome, itens: itensDe(estado).map(resumoDoItem), R: { sel, missing, srcErr, needGesture }, aviso };
}

const ADICOES_POR_TIPO = [
  { nome: 'cada extensão sem o tipo', lista: ARQUIVOS_POR_EXTENSAO },
  { nome: 'o tipo vale mais que o nome', lista: ARQUIVOS_COM_TIPO },
  { nome: 'arquivos ignorados', lista: ARQUIVOS_IGNORADOS },
  { nome: 'a dica serve só quando nada diz o tipo', lista: [...ARQUIVOS_IGNORADOS, [SEM_ARQUIVO, 'foto.png', 'image/png']], dica: 'audio' },
  { nome: 'nomes repetidos', lista: ARQUIVOS_COM_O_MESMO_NOME },
];

async function adicionarEVer(ctx, deps, { nome, lista, dica }) {
  const retorno = await fontes(ctx, `adicionar(${argumentos(lista, dica)})`);
  await aguardar(async () => (await deps.estadoDaJanela(ctx)).R.needGesture, 'a mídia sem conteúdo não falhou ao tocar');
  return { retorno, ...(await verItens(ctx, deps, nome)) };
}

async function arquivosPorExtensao(ctx, deps) {
  await abrirComFontes(ctx, deps);
  const passos = [];
  for (const caso of ADICOES_POR_TIPO) passos.push(await adicionarEVer(ctx, deps, caso));
  passos.push(await ver(ctx, deps, 'a janela com todos os itens'));
  return passos;
}

async function escolherPeloMenu(ctx, deps, { rotulo, indice, lista }) {
  await adicionarPeloMenu(ctx, deps, rotulo);
  await fontes(ctx, `escolher(${argumentos(indice, lista)})`);
}

async function arquivosDeVerdadePeloMenu(ctx, deps) {
  await abrirComFontes(ctx, deps);
  await fontes(ctx, 'interceptarEscolha()');
  const passos = [];
  await escolherPeloMenu(ctx, deps, { rotulo: 'Foto…', indice: 0, lista: [FOTO] });
  await deps.esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((i) => i.name === 'photo' && i.fitMode === 'fit'), 'a foto não entrou');
  passos.push(await ver(ctx, deps, 'foto pelo menu'));
  await escolherPeloMenu(ctx, deps, { rotulo: 'Áudio…', indice: 1, lista: [TOM] });
  await deps.esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((i) => i.name === 'tone'), 'o tom não entrou');
  passos.push(await ver(ctx, deps, 'áudio pelo menu'));
  await escolherPeloMenu(ctx, deps, { rotulo: 'Vídeo…', indice: 2, lista: [] });
  passos.push(await ver(ctx, deps, 'vídeo pelo menu, sem escolher nada'));
  const video = await fontes(ctx, 'adicionarVideoGravado("clipe.webm")');
  await deps.esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((i) => i.name === 'clipe' && i.fitMode === 'fit'), 'o vídeo não entrou');
  passos.push({ retorno: video, pedidos: await fontes(ctx, 'pedidosDeEscolha()'), ...(await ver(ctx, deps, 'vídeo de verdade')) });
  return passos;
}

async function selecionarEClicar(ctx, deps, nome, acao) {
  const id = idDoNome(await deps.estadoDaJanela(ctx), nome);
  await clicarNoItem(ctx, deps, 'item', id);
  await deps.clicarEEsperar(ctx, `[data-m="${acao}"]`);
}

async function prepararItens(ctx, deps) {
  await abrirComFontes(ctx, deps);
  await adicionarPeloMenu(ctx, deps, 'Cor');
  await adicionarPeloMenu(ctx, deps, 'Cor');
  await fontes(ctx, `adicionar(${argumentos([FOTO, TOM])})`);
  await deps.esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((i) => i.name === 'photo' && i.fitMode === 'fit'), 'a foto não entrou');
  await esperarReproducoes(ctx, 1);
}

const MOVIMENTOS = [
  ['Padrão de teste', 'src-down', 'desceu o primeiro'], ['Padrão de teste', 'src-down', 'desceu o segundo'], ['photo', 'src-up', 'subiu o do topo'],
  ['Cor', 'src-up', 'subiu a cor'], ['Cor', 'src-up', 'subiu de novo'], ['Cor 2', 'src-down', 'desceu até o fundo'], ['Cor 2', 'src-down', 'desceu no fundo'],
];

async function ordemEOlhoECadeado(ctx, deps) {
  await prepararItens(ctx, deps);
  const passos = [await ver(ctx, deps, 'itens preparados')];
  for (const [nome, acao, rotulo] of MOVIMENTOS) {
    await selecionarEClicar(ctx, deps, nome, acao);
    passos.push(await ver(ctx, deps, rotulo));
  }
  const estado = await deps.estadoDaJanela(ctx);
  await clicarNoItem(ctx, deps, 'eye', idDoNome(estado, 'tone'));
  passos.push(await ver(ctx, deps, 'ocultou o áudio'));
  await clicarNoItem(ctx, deps, 'eye', idDoNome(estado, 'tone'));
  passos.push(await ver(ctx, deps, 'mostrou o áudio'));
  await clicarNoItem(ctx, deps, 'lock', idDoNome(estado, 'Cor'));
  passos.push(await ver(ctx, deps, 'travou a cor'));
  await clicarNoItem(ctx, deps, 'lock', idDoNome(estado, 'Cor'));
  passos.push(await ver(ctx, deps, 'destravou a cor'));
  return passos;
}

async function removerOSelecionado(ctx, deps) {
  await prepararItens(ctx, deps);
  const passos = [];
  await deps.clicarEEsperar(ctx, '[data-m="src-del"]');
  passos.push(await ver(ctx, deps, 'removeu o selecionado, o áudio'));
  await deps.clicarEEsperar(ctx, '[data-m="src-del"]');
  passos.push(await ver(ctx, deps, 'sem seleção, nada sai'));
  const id = idDoNome(await deps.estadoDaJanela(ctx), 'photo');
  await deps.chamar(ctx, `duploClique('[data-m="item"][data-id="${id}"] .nm')`);
  await clicarNoItem(ctx, deps, 'item', id);
  await deps.clicarEEsperar(ctx, '[data-m="src-del"]');
  passos.push(await ver(ctx, deps, 'removeu a foto enquanto o nome era editado'));
  return passos;
}

async function abrirDeNovoSemLimpar(ctx, deps) {
  await abrirPagina(ctx.cdp, `${ctx.url}/`);
  await deps.instalarAuxiliares(ctx);
  await deps.chamar(ctx, 'registrarLogs()');
  await instalarAuxiliaresDasFontes(ctx);
  await deps.abrirPeloBotao(ctx);
}

async function esperarOEstudoGuardado(ctx, quantos) {
  await aguardar(async () => {
    const guardado = await avaliar(ctx.cdp, `localStorage.getItem(${JSON.stringify(CHAVE_DO_ESTUDO)})`);
    return guardado && JSON.parse(guardado).scenes[0].items.length >= quantos;
  }, 'o estudo não foi guardado');
  await aguardar(async () => (await fontes(ctx, 'guardados()')).length >= quantos - 1, 'os arquivos não foram guardados');
}

async function restaurarDoNavegador(ctx, deps) {
  await abrirComFontes(ctx, deps);
  await fontes(ctx, `adicionar(${argumentos([FOTO, TOM, ['/fixtures/photo.png', 'foto-apagada.png', 'image/png']])})`);
  await deps.esperarEstado(ctx, ({ P }) => P.scenes[0].items.some((i) => i.name === 'foto-apagada' && i.fitMode === 'fit'), 'as fotos não entraram');
  await esperarOEstudoGuardado(ctx, 4);
  const passos = [await ver(ctx, deps, 'antes de reabrir')];
  const id = idDoNome(await deps.estadoDaJanela(ctx), 'foto-apagada');
  await fontes(ctx, `esquecerEstudo(${argumentos(id)})`);
  await abrirDeNovoSemLimpar(ctx, deps);
  passos.push(await ver(ctx, deps, 'reabriu: dois arquivos voltaram e um está ausente'));
  return passos;
}

const cenasDasFontes = (deps) => [
  { nome: 'fontes: a câmera falsa liga, para ao ocultar e liga de novo', compactar: true, roteiro: (ctx) => cameraFalsa(ctx, deps) },
  { nome: 'fontes: a tela e a câmera pedem o que o estudo manda', compactar: true, roteiro: (ctx) => telaECameraComRespostasControladas(ctx, deps) },
  { nome: 'fontes: a captura recusada não é tentada de novo', compactar: true, roteiro: (ctx) => capturaRecusada(ctx, deps) },
  { nome: 'fontes: a permissão que chega depois de o item sair', compactar: true, roteiro: (ctx) => capturaQueChegaTarde(ctx, deps) },
  { nome: 'fontes: o tipo de cada arquivo, pelo tipo ou pela extensão', compactar: true, roteiro: (ctx) => arquivosPorExtensao(ctx, deps) },
  { nome: 'fontes: foto, áudio e vídeo escolhidos pelo menu', compactar: true, roteiro: (ctx) => arquivosDeVerdadePeloMenu(ctx, deps) },
  { nome: 'fontes: subir, descer, olho e cadeado', compactar: true, roteiro: (ctx) => ordemEOlhoECadeado(ctx, deps) },
  { nome: 'fontes: remover o item selecionado', compactar: true, roteiro: (ctx) => removerOSelecionado(ctx, deps) },
  { nome: 'fontes: os arquivos voltam do navegador e o que falta fica ausente', compactar: true, roteiro: (ctx) => restaurarDoNavegador(ctx, deps) },
];

module.exports = { cenasDasFontes };
