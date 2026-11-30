'use strict';

const { aguardar, avaliar } = require('./cam-live-janela.palco');
const { auxiliaresDosPaineis } = require('./cam-live-janela.paineis.pagina.cenas');
const { auxiliaresDasFontes } = require('./cam-live-janela.fontes.pagina.cenas');

const VIDEO = { fmt: 'phone', ratio: '16:9', q: 720, orient: 'port', fps: 30, w: 720, h: 1280 };
const STREAM = { target: 'iphone', url: 'rtmp://127.0.0.1:11935/live', key: 'cam', dyn: false, bitrate: 2500, keyint: 2, drop: 700, pdrop: 900, retryDelay: 2, maxRetries: 25 };
const SEM_QUADRO = null;

const quadro = (x, y, w, h) => ({ x, y, w, h });
const item = (id, kind, name, extras = {}) => ({
  id, kind, name, path: null, color: '#3366cc', deviceId: '', frame: quadro(10, 20, 300, 200), visible: true, locked: false, volume: 1, muted: false, monitor: false, loop: true, ...extras,
});
const estudo = (itens, { stream = {}, video = {} } = {}) => ({
  video: { ...VIDEO, ...video }, stream: { ...STREAM, ...stream }, scenes: [{ id: 'cena', name: 'Cena 1', items: itens }], active: 'cena',
});

const ITENS_DE_CADA_TIPO = [
  item('cor', 'color', 'Cor <azul>', { color: '#2266cc', locked: true }),
  item('foto', 'image', 'Foto "1" & cia', { path: 'logo.png' }),
  item('video', 'video', 'Vídeo', { path: 'clipe.mp4', muted: true, volume: 0.5, visible: false }),
  item('audio', 'audio', 'Áudio', { path: 'tom.wav', frame: SEM_QUADRO, monitor: true, volume: 0.37 }),
  item('camera', 'camera', 'Câmera', { deviceId: 'camera-b' }),
  item('tela', 'screen', 'Tela'),
  item('teste', 'test', 'Teste'),
];

const CASOS_DE_PREDEFINICAO = [
  ['o destino é o iPhone por USB', { target: 'iphone' }],
  ['o endereço e a chave do MediaMTX', { target: 'rtmp', url: 'rtmp://127.0.0.1:1935/obs', key: 'live' }],
  ['o endereço e a chave do servidor do Nova', { target: 'rtmp', url: 'rtmp://127.0.0.1:11935/live', key: 'cam' }],
  ['o endereço de outro servidor é personalizado', { target: 'rtmp', url: 'rtmp://example.com/app', key: 'k' }],
  ['o endereço do MediaMTX com outra chave é personalizado', { target: 'rtmp', url: 'rtmp://127.0.0.1:1935/obs', key: 'outra' }],
  ['aspas e sinais no endereço e na chave', { target: 'rtmp', url: 'rtmp://example.com/"a"&<b>', key: 'k\'1"' }],
  ['bitrate dinâmico e valores nos limites', { target: 'rtmp', dyn: true, bitrate: 20000, keyint: 10, drop: 5000, pdrop: 100, retryDelay: 60, maxRetries: 0 }],
];

const VALORES_FORA_DOS_LIMITES = [['#f-br', '50'], ['#f-ki', '99'], ['#f-dr', '99999'], ['#f-pd', 'abc'], ['#f-rd', '0'], ['#f-mr', '1000']];
const VALORES_ACIMA_DOS_LIMITES = [['#f-br', '99999'], ['#f-ki', '0'], ['#f-dr', '5'], ['#f-pd', '4000'], ['#f-rd', '600'], ['#f-mr', '-3']];

const argumentos = (...valores) => valores.map((valor) => JSON.stringify(valor)).join(', ');
const paineis = (ctx, nome, ...valores) => avaliar(ctx.cdp, `window.__paineis.${nome}(${argumentos(...valores)})`);
const idDaLinha = (id) => `[data-m="item"][data-id="${id}"]`;

async function ler(ctx, deps, passo) {
  const leitura = await deps.estavel(async () => ({
    estado: await deps.estadoDaJanela(ctx), janela: await deps.chamar(ctx, 'janela()'), campos: await paineis(ctx, 'campos'),
  }), 'a janela não parou de mudar');
  return { passo, ...leitura };
}

async function abrir(ctx, deps, documento, ambiente = {}) {
  await deps.abrirJanelaDaBancada(ctx);
  await avaliar(ctx.cdp, `(${auxiliaresDosPaineis.toString()})()`);
  await paineis(ctx, 'falsificar', ambiente);
  await deps.chamar(ctx, `trocarEstudo(${argumentos(documento, false)})`);
  await avaliar(ctx.cdp, 'window.camLive.open()');
  await deps.esperarEstado(ctx, ({ R }) => R.open && R.loaded, 'a janela não abriu');
}

const clicar = (ctx, deps, seletor, texto) => deps.clicarEEsperar(ctx, seletor, texto);
const digitar = (ctx, deps, seletor, valor) => deps.chamar(ctx, `digitar(${argumentos(seletor, valor)})`);
const teclar = (ctx, deps, seletor, tecla) => deps.chamar(ctx, `teclar(${argumentos(seletor, tecla)})`);
const duploClique = (ctx, deps, seletor) => deps.chamar(ctx, `duploClique(${argumentos(seletor)})`);
const selecionar = (ctx, deps, id) => clicar(ctx, deps, idDaLinha(id));
const abrirAsConfiguracoes = (ctx, deps) => clicar(ctx, deps, '[data-m="settings"]');
const fecharOModal = (ctx, deps) => clicar(ctx, deps, '[data-m="modal-close"]');
const aplicarOModal = (ctx, deps) => clicar(ctx, deps, '[data-m="modal-ok"]');

async function abrirAsPropriedades(ctx, deps, id) {
  await selecionar(ctx, deps, id);
  await clicar(ctx, deps, '[data-m="src-props"]');
}

async function configuracoesDoIphone(ctx, deps) {
  await abrir(ctx, deps, estudo([item('teste', 'test', 'Teste')]));
  const passos = [await ler(ctx, deps, 'a janela aberta com o destino iPhone')];
  await abrirAsConfiguracoes(ctx, deps);
  passos.push(await ler(ctx, deps, 'abriu as configurações do iPhone por USB'));
  await paineis(ctx, 'mudar', '#f-target', 'rtmp');
  passos.push(await ler(ctx, deps, 'trocou o destino para o servidor RTMP'));
  await paineis(ctx, 'mudar', '#f-target', 'iphone');
  passos.push(await ler(ctx, deps, 'voltou o destino para o iPhone'));
  await fecharOModal(ctx, deps);
  passos.push(await ler(ctx, deps, 'cancelou: nada mudou'));
  return passos;
}

async function verPredefinicao(ctx, deps, [rotulo, stream]) {
  await paineis(ctx, 'definir', 'P.stream', { ...STREAM, ...stream });
  await abrirAsConfiguracoes(ctx, deps);
  const passo = await ler(ctx, deps, rotulo);
  await fecharOModal(ctx, deps);
  return passo;
}

async function configuracoesDoRtmp(ctx, deps) {
  await abrir(ctx, deps, estudo([item('teste', 'test', 'Teste')]));
  const passos = [];
  for (const caso of CASOS_DE_PREDEFINICAO) passos.push(await verPredefinicao(ctx, deps, caso));
  return passos;
}

async function preencher(ctx, deps, campos) {
  for (const [seletor, valor] of campos) await digitar(ctx, deps, seletor, valor);
}

async function aplicarConfiguracoes(ctx, deps) {
  await abrir(ctx, deps, estudo([item('teste', 'test', 'Teste')]));
  const passos = [];
  await abrirAsConfiguracoes(ctx, deps);
  await preencher(ctx, deps, [['#f-url', '  rtmp://example.com/live  '], ['#f-key', 'chave'], ['#f-br', '3000'], ['#f-ki', '4'], ['#f-fps', '60'], ['#f-dr', '900'], ['#f-pd', '1100'], ['#f-rd', '5'], ['#f-mr', '7']]);
  await paineis(ctx, 'marcar', '#f-dyn', true);
  await aplicarOModal(ctx, deps);
  passos.push(await ler(ctx, deps, 'aplicou os valores dentro dos limites com o destino iPhone'));
  await abrirAsConfiguracoes(ctx, deps);
  await paineis(ctx, 'mudar', '#f-target', 'rtmp');
  await preencher(ctx, deps, VALORES_FORA_DOS_LIMITES);
  await aplicarOModal(ctx, deps);
  passos.push(await ler(ctx, deps, 'aplicou valores abaixo do limite, ou que não são número, com o destino RTMP'));
  await abrirAsConfiguracoes(ctx, deps);
  await preencher(ctx, deps, VALORES_ACIMA_DOS_LIMITES);
  await digitar(ctx, deps, '#f-fps', '');
  await aplicarOModal(ctx, deps);
  passos.push(await ler(ctx, deps, 'aplicou valores acima do limite e um FPS vazio'));
  return passos;
}

async function trocarPredefinicao(ctx, deps, id) {
  await paineis(ctx, 'mudar', '#f-preset', id);
  return ler(ctx, deps, `escolheu a predefinição ${id}`);
}

async function escolherPredefinicoes(ctx, deps) {
  await abrir(ctx, deps, estudo([item('teste', 'test', 'Teste')], { stream: { target: 'rtmp', url: 'rtmp://example.com/app', key: 'k' } }));
  const passos = [];
  await abrirAsConfiguracoes(ctx, deps);
  for (const id of ['nova', 'mediamtx', 'iphone', 'custom', 'nova']) passos.push(await trocarPredefinicao(ctx, deps, id));
  await aplicarOModal(ctx, deps);
  passos.push(await ler(ctx, deps, 'aplicou com a predefinição do Nova'));
  return passos;
}

async function configuracoesNoAr(ctx, deps) {
  await abrir(ctx, deps, estudo([item('teste', 'test', 'Teste')], { stream: { target: 'rtmp' } }));
  await paineis(ctx, 'definir', 'R.streaming', true);
  await abrirAsConfiguracoes(ctx, deps);
  const passos = [await ler(ctx, deps, 'abriu as configurações com a transmissão no ar')];
  await paineis(ctx, 'mudar', '#f-target', 'iphone');
  await preencher(ctx, deps, [['#f-fps', '48'], ['#f-br', '1800'], ['#f-url', 'rtmp://example.com/outro']]);
  await aplicarOModal(ctx, deps);
  passos.push(await ler(ctx, deps, 'aplicou no ar: o destino e o FPS ficam, o resto muda'));
  await paineis(ctx, 'definir', 'R.streaming', false);
  return passos;
}

async function propriedadesDeUmItem(ctx, deps, id) {
  await abrirAsPropriedades(ctx, deps, id);
  const passo = await ler(ctx, deps, `propriedades de ${id}`);
  await fecharOModal(ctx, deps);
  return passo;
}

async function propriedadesDeCadaTipo(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  for (const { id } of ITENS_DE_CADA_TIPO) passos.push(await propriedadesDeUmItem(ctx, deps, id));
  return passos;
}

async function propriedadesComAmbienteRuim(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  for (const [rotulo, ambiente, id] of [
    ['a lista de câmeras falha', { dispositivosFalham: true }, 'camera'], ['não há câmeras', { semDispositivos: true }, 'camera'],
    ['a lista de telas falha', { telasFalham: true }, 'tela'], ['não há telas', { semTelas: true }, 'tela'],
  ]) {
    await paineis(ctx, 'falsificar', ambiente);
    await abrirAsPropriedades(ctx, deps, id);
    passos.push(await ler(ctx, deps, rotulo));
    await fecharOModal(ctx, deps);
  }
  return passos;
}

async function aplicarNaCor(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'cor');
  await digitar(ctx, deps, '#f-name', '  Cor nova  ');
  await digitar(ctx, deps, '#f-color', '#00ff00');
  await paineis(ctx, 'marcar', '#f-locked', false);
  await preencher(ctx, deps, [['#f-x', '40.4'], ['#f-y', '-7'], ['#f-pw', '0'], ['#f-ph', '99999999'], ['#f-rot', '400']]);
  await aplicarOModal(ctx, deps);
  return ler(ctx, deps, 'a cor: nome, cor, posição, tamanho e rotação fora do limite');
}

async function aplicarSoARotacao(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'foto');
  await digitar(ctx, deps, '#f-rot', '30');
  await aplicarOModal(ctx, deps);
  return ler(ctx, deps, 'a foto: só a rotação muda');
}

async function aplicarSemMudar(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'teste');
  await digitar(ctx, deps, '#f-name', '   ');
  await aplicarOModal(ctx, deps);
  return ler(ctx, deps, 'o padrão de teste: nada muda e o nome em branco é ignorado');
}

async function aplicarNaCamera(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'camera');
  await digitar(ctx, deps, '#f-dev', 'camera-a');
  await aplicarOModal(ctx, deps);
  return ler(ctx, deps, 'a câmera: outro dispositivo, a captura recomeça');
}

async function aplicarNoVideo(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'video');
  await paineis(ctx, 'marcar', '#f-loop', false);
  await aplicarOModal(ctx, deps);
  return ler(ctx, deps, 'o vídeo: não repete');
}

async function aplicarNaTela(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'tela');
  await digitar(ctx, deps, '#f-dev', 'window:42:0');
  await aplicarOModal(ctx, deps);
  return ler(ctx, deps, 'a tela: outra janela');
}

async function aplicarNoItemQueSumiu(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'audio');
  await paineis(ctx, 'remover', 'Áudio');
  await aplicarOModal(ctx, deps);
  return ler(ctx, deps, 'o item sumiu com o modal aberto: aplicar só fecha');
}

async function repintarSemOItem(ctx, deps) {
  await abrirAsPropriedades(ctx, deps, 'video');
  await paineis(ctx, 'remover', 'Vídeo');
  await paineis(ctx, 'repintar');
  const passo = await ler(ctx, deps, 'o item sumiu e a janela repinta: o modal fica vazio');
  await teclar(ctx, deps, '#cv', 'Escape');
  return [passo, await ler(ctx, deps, 'Escape fecha o modal vazio')];
}

const fontes = (ctx, expressao) => avaliar(ctx.cdp, `window.__fontes.${expressao}`);
const capturasPedidas = async (ctx) => (await fontes(ctx, 'lerCapturas()')).length;

async function abrirComCapturaViva(ctx, deps, documento) {
  await deps.abrirJanelaDaBancada(ctx);
  await avaliar(ctx.cdp, `(${auxiliaresDasFontes.toString()})()`);
  await avaliar(ctx.cdp, `(${auxiliaresDosPaineis.toString()})()`);
  await paineis(ctx, 'falsificar', { aceitarCapturas: true });
  await fontes(ctx, `controlarCaptura(${argumentos('falso')})`);
  await deps.chamar(ctx, `trocarEstudo(${argumentos(documento, false)})`);
  await avaliar(ctx.cdp, 'window.camLive.open()');
  await deps.esperarEstado(ctx, ({ R }) => R.open && R.loaded, 'a janela não abriu');
  await aguardar(async () => (await capturasPedidas(ctx)) >= 1, 'a câmera não foi pedida');
}

async function trocarODispositivoDaCameraNoAr(ctx, deps) {
  await abrirComCapturaViva(ctx, deps, estudo([item('camera', 'camera', 'Câmera', { deviceId: 'camera-a' })]));
  const passos = [{ passo: 'a câmera aberta', capturas: await fontes(ctx, 'lerCapturas()') }];
  await abrirAsPropriedades(ctx, deps, 'camera');
  await digitar(ctx, deps, '#f-dev', 'camera-b');
  await aplicarOModal(ctx, deps);
  await aguardar(async () => (await capturasPedidas(ctx)) >= 2, 'a câmera nova não foi pedida');
  passos.push({ ...(await ler(ctx, deps, 'trocou de dispositivo: a captura antiga para e a nova começa')), capturas: await fontes(ctx, 'lerCapturas()') });
  return passos;
}

async function aplicarAsPropriedades(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  for (const acao of [aplicarNaCor, aplicarSoARotacao, aplicarSemMudar, aplicarNaCamera, aplicarNoVideo, aplicarNaTela]) passos.push(await acao(ctx, deps));
  passos.push(await aplicarNoItemQueSumiu(ctx, deps));
  passos.push(...(await repintarSemOItem(ctx, deps)));
  return passos;
}

async function botoesDeEnquadramento(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  await abrirAsPropriedades(ctx, deps, 'foto');
  const passos = [await ler(ctx, deps, 'propriedades da foto')];
  for (const acao of ['modal-rot90', 'modal-rot90', 'modal-rot90', 'modal-rot0', 'modal-cover', 'modal-stretch', 'modal-fit']) {
    await clicar(ctx, deps, `[data-m="${acao}"]`);
    passos.push(await ler(ctx, deps, acao));
  }
  return passos;
}

async function modalDeErro(ctx, deps) {
  await abrir(ctx, deps, estudo([item('teste', 'test', 'Teste')]));
  await paineis(ctx, 'definir', 'R.modal', { type: 'error', text: 'Falhou <tudo> & "mais"' });
  await paineis(ctx, 'repintar');
  const passos = [await ler(ctx, deps, 'o modal de erro')];
  await clicar(ctx, deps, '[data-m="modal-close"]');
  passos.push(await ler(ctx, deps, 'fechou o modal de erro'));
  await paineis(ctx, 'definir', 'R.modal', { type: 'outro' });
  await paineis(ctx, 'repintar');
  passos.push(await ler(ctx, deps, 'um tipo de modal desconhecido pinta o fundo vazio'));
  return passos;
}

async function tecladoNosModais(ctx, deps) {
  await abrir(ctx, deps, estudo([item('foto', 'image', 'Foto')]));
  const passos = [];
  await abrirAsConfiguracoes(ctx, deps);
  await digitar(ctx, deps, '#f-br', '3300');
  await teclar(ctx, deps, '#f-dyn', 'Enter');
  passos.push(await ler(ctx, deps, 'Enter na caixa de marcar não aplica'));
  await teclar(ctx, deps, '#f-br', 'Enter');
  passos.push(await ler(ctx, deps, 'Enter num campo aplica e fecha'));
  await abrirAsConfiguracoes(ctx, deps);
  await digitar(ctx, deps, '#f-br', '1200');
  await teclar(ctx, deps, '#f-br', 'Escape');
  passos.push(await ler(ctx, deps, 'Escape fecha sem aplicar'));
  return passos;
}

async function docasComItensDeCadaTipo(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [await ler(ctx, deps, 'nenhum item selecionado')];
  for (const id of ['foto', 'audio', 'camera', 'tela', 'cor']) {
    await selecionar(ctx, deps, id);
    passos.push(await ler(ctx, deps, `selecionou ${id}`));
  }
  return passos;
}

async function acoesDasLinhas(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  for (const [acao, id] of [['mute', 'video'], ['mute', 'video'], ['monitor', 'audio'], ['eye', 'cor'], ['eye', 'cor'], ['lock', 'foto'], ['lock', 'cor']]) {
    await clicar(ctx, deps, `[data-m="${acao}"][data-id="${id}"]`);
    passos.push(await ler(ctx, deps, `${acao} em ${id}`));
  }
  await paineis(ctx, 'entrada', '[data-vol="audio"]', '55');
  passos.push(await ler(ctx, deps, 'o volume do áudio em 55'));
  await paineis(ctx, 'entrada', '[data-vol="video"]', '0');
  passos.push(await ler(ctx, deps, 'o volume do vídeo em 0'));
  return passos;
}

async function docasSemItensENoSomDeFora(ctx, deps) {
  await abrir(ctx, deps, estudo([]));
  const passos = [await ler(ctx, deps, 'a cena vazia')];
  await paineis(ctx, 'definir', 'P.scenes.0.items', [item('cor', 'color', 'Cor')]);
  await paineis(ctx, 'repintar');
  passos.push(await ler(ctx, deps, 'só uma cor: a lista de áudio está vazia'));
  await avaliar(ctx.cdp, 'window.CamLiveAudio = null');
  await paineis(ctx, 'repintar');
  passos.push(await ler(ctx, deps, 'sem o módulo de áudio'));
  await paineis(ctx, 'definir', 'P.scenes.0.items', [item('video', 'video', 'Vídeo', { path: 'a.mp4' })]);
  await paineis(ctx, 'repintar');
  passos.push(await ler(ctx, deps, 'sem o módulo de áudio e com um vídeo'));
  return passos;
}

const ESTADOS_DOS_CONTROLES = [
  ['iPhone parado', { target: 'iphone' }, {}],
  ['iPhone com 60 quadros por segundo: o USB limita a 30', { target: 'iphone', fps: 60 }, {}],
  ['iPhone com 24 quadros por segundo', { target: 'iphone', fps: 24 }, {}],
  ['RTMP parado com bitrate fixo', { target: 'rtmp', url: 'rtmp://example.com/a&b', bitrate: 1800 }, {}],
  ['RTMP parado com bitrate dinâmico', { target: 'rtmp', dyn: true }, {}],
  ['destino desconhecido', { target: 'outro' }, {}],
  ['preparando pelo RTMP', { target: 'rtmp' }, { starting: true }],
  ['no ar pelo RTMP', { target: 'rtmp' }, { starting: false, streaming: true }],
  ['no ar pelo iPhone', { target: 'iphone' }, { streaming: true }],
  ['preparando e no ar ao mesmo tempo', { target: 'iphone' }, { starting: true, streaming: true }],
];

async function verOsControles(ctx, deps, [rotulo, stream, estados]) {
  await paineis(ctx, 'definir', 'P.stream', { ...STREAM, ...stream });
  await paineis(ctx, 'definir', 'P.video.fps', stream.fps || 30);
  for (const [campo, valor] of Object.entries({ starting: false, streaming: false, ...estados })) await paineis(ctx, 'definir', `R.${campo}`, valor);
  await paineis(ctx, 'repintar');
  return ler(ctx, deps, rotulo);
}

async function controlesPorDestino(ctx, deps) {
  await abrir(ctx, deps, estudo([item('teste', 'test', 'Teste')]));
  const passos = [];
  for (const caso of ESTADOS_DOS_CONTROLES) passos.push(await verOsControles(ctx, deps, caso));
  await paineis(ctx, 'definir', 'R.streaming', false);
  return passos;
}

async function editarONome(ctx, deps, id, texto) {
  await duploClique(ctx, deps, `${idDaLinha(id)} .nm`);
  await digitar(ctx, deps, '[data-edit]', texto);
}

async function lerEdicao(ctx, deps, passo) {
  return { ...(await ler(ctx, deps, passo)), edicao: await paineis(ctx, 'edicao') };
}

async function renomearComEnter(ctx, deps) {
  const passos = [];
  await duploClique(ctx, deps, `${idDaLinha('foto')} .nm`);
  passos.push(await lerEdicao(ctx, deps, 'duplo clique no nome: o campo abre com o texto selecionado'));
  await digitar(ctx, deps, '[data-edit]', 'Foto da cena');
  await teclar(ctx, deps, '[data-edit]', 'Enter');
  passos.push(await lerEdicao(ctx, deps, 'Enter grava o nome novo'));
  return passos;
}

async function renomearSemEfeito(ctx, deps) {
  const passos = [];
  await editarONome(ctx, deps, 'cor', '   ');
  await teclar(ctx, deps, '[data-edit]', 'Enter');
  passos.push(await lerEdicao(ctx, deps, 'nome em branco: o nome antigo fica'));
  await editarONome(ctx, deps, 'cor', 'Cor <azul>');
  await teclar(ctx, deps, '[data-edit]', 'Enter');
  passos.push(await lerEdicao(ctx, deps, 'o mesmo nome: nada muda'));
  await editarONome(ctx, deps, 'cor', 'Outro nome');
  await teclar(ctx, deps, '[data-edit]', 'Escape');
  passos.push(await lerEdicao(ctx, deps, 'Escape desfaz'));
  return passos;
}

async function renomearRepintando(ctx, deps) {
  const passos = [];
  await editarONome(ctx, deps, 'cor', 'Texto no meio');
  await clicar(ctx, deps, '[data-m="eye"][data-id="foto"]');
  passos.push(await lerEdicao(ctx, deps, 'repintar com o campo aberto guarda o texto e o foco'));
  await paineis(ctx, 'sairDoCampo', '[data-edit]');
  passos.push(await lerEdicao(ctx, deps, 'perder o foco grava o nome'));
  await selecionar(ctx, deps, 'foto');
  await clicar(ctx, deps, '[data-m="src-rename"]');
  passos.push(await lerEdicao(ctx, deps, 'o botão Renomear abre o campo'));
  await teclar(ctx, deps, '[data-edit]', 'Escape');
  passos.push(await lerEdicao(ctx, deps, 'Escape fecha o campo'));
  return passos;
}

async function renomearUmItem(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  for (const parte of [renomearComEnter, renomearSemEfeito, renomearRepintando]) passos.push(...(await parte(ctx, deps)));
  return passos;
}

const FORMATOS = [
  ['#fbar [data-m="fmt"][data-v="pc"]', 'Computador'], ['#fbar [data-m="q"][data-v="1080"]', 'Full HD'], ['#fbar [data-m="orient"][data-v="port"]', 'em pé'],
  ['#fbar [data-m="orient"][data-v="land"]', 'deitado'], ['#fbar [data-m="q"][data-v="720"]', 'HD'], ['#fbar [data-m="fmt"][data-v="phone"]', 'Celular'],
];

async function barraDeFormato(ctx, deps) {
  await abrir(ctx, deps, estudo([item('cor', 'color', 'Cor')]));
  const passos = [await ler(ctx, deps, 'celular em pé, HD, 16:9')];
  for (const [seletor, rotulo] of FORMATOS) {
    await clicar(ctx, deps, seletor);
    passos.push(await ler(ctx, deps, rotulo));
  }
  for (const proporcao of ['19.5:9', '4:5', '1:1']) {
    await paineis(ctx, 'mudar', '#f-ratio', proporcao);
    passos.push(await ler(ctx, deps, `proporção ${proporcao}`));
  }
  return passos;
}

async function barraDeFormatoTravada(ctx, deps) {
  await abrir(ctx, deps, estudo([item('cor', 'color', 'Cor')]));
  await paineis(ctx, 'definir', 'R.streaming', true);
  await paineis(ctx, 'repintar');
  const passos = [await ler(ctx, deps, 'no ar: a barra trava')];
  await clicar(ctx, deps, '#fbar [data-m="fmt"][data-v="pc"]');
  passos.push(await ler(ctx, deps, 'no ar: o clique não muda o formato'));
  await paineis(ctx, 'definir', 'R.streaming', false);
  await paineis(ctx, 'repintar');
  passos.push(await ler(ctx, deps, 'parou: a barra destrava'));
  return passos;
}

const ESTADOS_DA_BARRA = [
  ['pronto, sem transmitir', {}],
  ['conectando', { streaming: true, status: 'Conectando…' }],
  ['ao vivo sem estatísticas', { streaming: true, status: 'AO VIVO', liveSince: -3725000 }],
  ['ao vivo com estatísticas', { streaming: true, status: 'AO VIVO', liveSince: -65000, stats: { fps: 0, kbps: 2400, dropped: 3, cong: 0.254, lagged: 0, bitrate: 2200 } }],
  ['congestão acima de 100%', { streaming: true, status: 'AO VIVO', liveSince: -1000, stats: { fps: 0, kbps: 10, dropped: 0, cong: 3, lagged: 0, bitrate: 0 } }],
  ['reconectando com o tempo parado', { streaming: true, status: 'Reconectando…', liveSince: -9000 }],
  ['parado com status de erro', { streaming: false, status: 'Erro', liveSince: -9000 }],
];

async function aplicarEstadoDaBarra(ctx, estado, agora) {
  const { liveSince, stats, ...resto } = estado;
  for (const [campo, valor] of Object.entries({ streaming: false, status: 'Pronto', ...resto })) await paineis(ctx, 'definir', `R.${campo}`, valor);
  await paineis(ctx, 'definir', 'R.liveSince', liveSince === undefined ? 0 : agora + liveSince);
  await paineis(ctx, 'definir', 'R.stats', stats || { fps: 0, kbps: 0, dropped: 0, cong: 0, lagged: 0, bitrate: 0 });
  await paineis(ctx, 'repintar');
}

async function barraDeStatus(ctx, deps) {
  await abrir(ctx, deps, estudo([item('cor', 'color', 'Cor')]));
  const agora = await paineis(ctx, 'fixarORelogio');
  const passos = [];
  for (const [rotulo, estado] of ESTADOS_DA_BARRA) {
    await aplicarEstadoDaBarra(ctx, estado, agora);
    passos.push({ ...(await ler(ctx, deps, rotulo)), barra: await paineis(ctx, 'barraDeStatus') });
  }
  await paineis(ctx, 'definir', 'R.streaming', false);
  return passos;
}

async function menuDoMais(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  await clicar(ctx, deps, '[data-m="add"]');
  passos.push(await ler(ctx, deps, 'abriu o menu do mais'));
  await paineis(ctx, 'apertarFora');
  passos.push(await ler(ctx, deps, 'um clique fora fecha o menu'));
  await clicar(ctx, deps, '[data-m="add"]');
  await clicar(ctx, deps, '.ctxm div', 'Padrão de teste');
  passos.push(await ler(ctx, deps, 'escolheu Padrão de teste: o menu fecha e o item entra'));
  return passos;
}

async function menuDoItem(ctx, deps, id) {
  await paineis(ctx, 'clicarComOBotaoDireito', `${idDaLinha(id)} .nm`);
  const passo = await ler(ctx, deps, `o menu de ${id}`);
  await paineis(ctx, 'apertarFora');
  return passo;
}

async function menusDeCadaItem(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  for (const { id } of ITENS_DE_CADA_TIPO) passos.push(await menuDoItem(ctx, deps, id));
  return passos;
}

async function escolherNoMenuDoItem(ctx, deps) {
  await abrir(ctx, deps, estudo(ITENS_DE_CADA_TIPO));
  const passos = [];
  await paineis(ctx, 'clicarComOBotaoDireito', `${idDaLinha('foto')} .nm`);
  await clicar(ctx, deps, '.ctxm div', 'Renomear');
  passos.push(await lerEdicao(ctx, deps, 'Renomear no menu abre o campo'));
  await teclar(ctx, deps, '[data-edit]', 'Escape');
  await paineis(ctx, 'clicarComOBotaoDireito', `${idDaLinha('foto')} .nm`);
  await clicar(ctx, deps, '.ctxm div', 'Propriedades…');
  passos.push(await ler(ctx, deps, 'Propriedades no menu abre o modal'));
  await fecharOModal(ctx, deps);
  await paineis(ctx, 'clicarComOBotaoDireito', `${idDaLinha('foto')} .nm`);
  await clicar(ctx, deps, '.ctxm div', 'Remover');
  passos.push(await ler(ctx, deps, 'Remover no menu tira o item'));
  return passos;
}

function cenasDosPaineis(deps) {
  const rotear = (funcao) => (ctx) => funcao(ctx, deps);
  return [
    ['painéis: as configurações do iPhone por USB', configuracoesDoIphone],
    ['painéis: as configurações do RTMP com cada predefinição', configuracoesDoRtmp],
    ['painéis: aplicar as configurações e os limites dos campos', aplicarConfiguracoes],
    ['painéis: escolher a predefinição muda o endereço e a chave', escolherPredefinicoes],
    ['painéis: as configurações com a transmissão no ar', configuracoesNoAr],
    ['painéis: as propriedades de cada tipo de item', propriedadesDeCadaTipo],
    ['painéis: as propriedades com câmeras e telas que faltam', propriedadesComAmbienteRuim],
    ['painéis: aplicar as propriedades', aplicarAsPropriedades],
    ['painéis: os botões de enquadramento das propriedades', botoesDeEnquadramento],
    ['painéis: o modal de erro e o modal desconhecido', modalDeErro],
    ['painéis: o teclado nos modais', tecladoNosModais],
    ['painéis: as docas com itens de cada tipo', docasComItensDeCadaTipo],
    ['painéis: as ações das linhas e o volume', acoesDasLinhas],
    ['painéis: as docas sem itens e sem o módulo de áudio', docasSemItensENoSomDeFora],
    ['painéis: os controles por destino e estado', controlesPorDestino],
    ['painéis: renomear um item', renomearUmItem],
    ['painéis: a barra de formato', barraDeFormato],
    ['painéis: a barra de formato travada no ar', barraDeFormatoTravada],
    ['painéis: a barra de status', barraDeStatus],
    ['painéis: o menu do mais', menuDoMais],
    ['painéis: o menu de cada item', menusDeCadaItem],
    ['painéis: escolher no menu do item', escolherNoMenuDoItem],
    ['painéis: trocar o dispositivo da câmera solta a captura antiga', trocarODispositivoDaCameraNoAr],
  ].map(([nome, funcao]) => ({ nome, compactar: true, roteiro: rotear(funcao) }));
}

module.exports = { cenasDosPaineis, item, estudo, quadro };
