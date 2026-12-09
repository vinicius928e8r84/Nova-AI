const TIPOS = {
  foto: { rotulo: 'Foto', arquivo: 'logo.png' },
  video: { rotulo: 'Vídeo', arquivo: 'abertura.mp4', som: true },
  audio: { rotulo: 'Áudio', arquivo: 'trilha.mp3', som: true },
  tela: { rotulo: 'Captura de Tela' },
  camera: { rotulo: 'Câmera' },
  cor: { rotulo: 'Cor' },
  teste: { rotulo: 'Padrão de teste' },
};
const PROPORCOES = {
  pc: [['16:9', 16 / 9, '16:9'], ['16:10', 16 / 10, '16:10'], ['4:3', 4 / 3, '4:3']],
  celular: [['16:9', 16 / 9, '16:9 (celular comum)'], ['19.5:9', 19.5 / 9, '19.5:9 (iPhone/Android atuais)'], ['4:5', 5 / 4, '4:5 (feed)'], ['1:1', 1, '1:1']],
};
const ICONES = {
  olho: '<path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8z"/><circle cx="8" cy="8" r="2"/>',
  olhoFechado: '<path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8z"/><path d="M2.5 2.5l11 11"/>',
  cadeado: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/>',
  cadeadoAberto: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 5.7-1.2"/>',
  som: '<path d="M2 6h2.5L8 3v10L4.5 10H2z"/><path d="M10.5 5.5a3.5 3.5 0 0 1 0 5"/>',
  semSom: '<path d="M2 6h2.5L8 3v10L4.5 10H2z"/><path d="M10.5 6l3.5 4M14 6l-3.5 4"/>',
  fone: '<path d="M2.5 11V8a5.5 5.5 0 0 1 11 0v3"/><rect x="2" y="9.5" width="3" height="4.5" rx="1"/><rect x="11" y="9.5" width="3" height="4.5" rx="1"/>',
};
const CAIXA_CHEIA = [0, 0, 100, 100];
const CAIXAS = { foto: [6, 4, 24, 13.5], video: [0, 24, 100, 31.6], tela: [8, 34, 84, 26.6], camera: CAIXA_CHEIA, cor: CAIXA_CHEIA, teste: CAIXA_CHEIA };
const ASPECTOS = { foto: 1, video: 16 / 9, tela: 16 / 9 };
const SEM_SOM = 'Adicione um vídeo ou áudio na cena. O CAM LIVE nunca usa o microfone nem o áudio do computador.';
const FPS_MAXIMO_PELO_USB = 30;
const KBPS_NO_AR = 2480;
const UM_SEGUNDO = 1000;
const CEM = 100;

const estudio = {
  tela: 'celular', proporcao: '16:9', qualidade: 720, orientacao: 'pe', fps: 30, destino: 'iphone',
  selecionada: 'abertura', noAr: false, segundos: 0, relogio: 0, proxima: 1,
  camadas: [
    { id: 'logo', tipo: 'foto', nome: 'Logo do canal', visivel: true, travada: false, caixa: [...CAIXAS.foto] },
    { id: 'abertura', tipo: 'video', nome: 'Vídeo de abertura', visivel: true, travada: false, volume: 80, mudo: false, fone: true, caixa: [...CAIXAS.video] },
    { id: 'trilha', tipo: 'audio', nome: 'Trilha de fundo', visivel: true, travada: false, volume: 45, mudo: false, fone: false, caixa: null },
    { id: 'camera', tipo: 'camera', nome: 'Câmera', visivel: true, travada: true, caixa: [...CAIXA_CHEIA] },
    { id: 'teste', tipo: 'teste', nome: 'Padrão de teste', visivel: false, travada: false, caixa: [...CAIXA_CHEIA] },
  ],
};

const um = (seletor) => document.querySelector(seletor);
const todos = (seletor) => document.querySelectorAll(seletor);
const achar = (id) => estudio.camadas.find((camada) => camada.id === id);
const atual = () => achar(estudio.selecionada);
const icone = (nome) => `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONES[nome]}</svg>`;
const par = (numero) => Math.round(numero / 2) * 2;
const doisDigitos = (numero) => String(numero).padStart(2, '0');
const limpo = (texto) => texto.replace(/[&<>"]/g, (letra) => `&#${letra.charCodeAt(0)};`);
const estiloDaCaixa = ([x, y, largura, altura]) => `left:${x}%;top:${y}%;width:${largura}%;height:${altura}%`;
const tempoNoAr = () => [Math.floor(estudio.segundos / 3600), Math.floor(estudio.segundos / 60) % 60, estudio.segundos % 60].map(doisDigitos).join(':');
const fpsDaSaida = () => (estudio.destino === 'iphone' ? Math.min(FPS_MAXIMO_PELO_USB, estudio.fps) : estudio.fps);

function medidas() {
  const lista = PROPORCOES[estudio.tela];
  const razao = (lista.find((proporcao) => proporcao[0] === estudio.proporcao) || lista[0])[1];
  const longo = par(estudio.qualidade * razao);
  return estudio.orientacao === 'pe' ? [estudio.qualidade, longo] : [longo, estudio.qualidade];
}

function acertarCaixas() {
  const [largura, altura] = medidas();
  estudio.camadas.filter((camada) => camada.caixa && ASPECTOS[camada.tipo]).forEach(({ tipo, caixa }) => {
    caixa[3] = Math.min(CEM, (caixa[2] * largura) / altura / ASPECTOS[tipo]);
    caixa[1] = Math.max(0, Math.min(caixa[1], CEM - caixa[3]));
  });
}

function ajustarMoldura() {
  const [largura, altura] = medidas();
  const previa = um('#previa'), estilo = getComputedStyle(previa);
  const cabeNaLargura = previa.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
  const cabeNaAltura = previa.clientHeight - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom);
  const escala = Math.min(cabeNaLargura / largura, cabeNaAltura / altura);
  um('#moldura').style.width = `${Math.floor(largura * escala)}px`;
  um('#moldura').style.height = `${Math.floor(altura * escala)}px`;
}

function pintarFormato() {
  const [largura, altura] = medidas();
  todos('[data-formato]').forEach((botao) => {
    const [chave, valor] = botao.dataset.formato.split(':');
    botao.setAttribute('aria-pressed', String(String(estudio[chave]) === valor));
  });
  um('#proporcao').innerHTML = PROPORCOES[estudio.tela].map((p) => `<option value="${p[0]}"${p[0] === estudio.proporcao ? ' selected' : ''}>${p[2]}</option>`).join('');
  um('#formato').classList.toggle('travado', estudio.noAr);
  todos('[data-medidas]').forEach((e) => { e.textContent = `${largura}×${altura}`; });
  ajustarMoldura();
}

function pintarPrevia() {
  const visiveis = estudio.camadas.filter((camada) => camada.visivel && camada.caixa).reverse();
  um('#quadro').innerHTML = visiveis.map((camada) => `<div class="cq cq-${camada.tipo}" data-camada="${camada.id}" style="${estiloDaCaixa(camada.caixa)}"></div>`).join('');
  const camada = atual();
  const aparece = Boolean(camada) && camada.visivel && Boolean(camada.caixa);
  um('#guia').innerHTML = aparece ? `<div class="selecao${camada.travada ? ' travada' : ''}" style="${estiloDaCaixa(camada.caixa)}"><span class="etq">${limpo(camada.nome)}</span><b></b>${'<i></i>'.repeat(8)}</div>` : '';
}

function botaoDaLinha(acao, camada, ligado, titulo, desenho) {
  return `<button type="button" class="ic${ligado ? ' ligado' : ''}" data-acao="${acao}" data-id="${camada.id}" title="${titulo}" aria-label="${titulo}">${icone(desenho)}</button>`;
}

function linhaDaCamada(camada) {
  const olho = camada.visivel ? botaoDaLinha('olho', camada, true, 'Ocultar na saída', 'olho') : botaoDaLinha('olho', camada, false, 'Mostrar na saída', 'olhoFechado');
  const cadeado = camada.travada ? botaoDaLinha('cadeado', camada, true, 'Desbloquear (permite mover)', 'cadeado') : botaoDaLinha('cadeado', camada, false, 'Bloquear posição', 'cadeadoAberto');
  return `<li class="camada${camada.visivel ? '' : ' oculta'}" aria-current="${camada.id === estudio.selecionada}" data-acao="selecionar" data-id="${camada.id}">${olho}${cadeado}<span class="nm" title="Duplo clique para renomear">${limpo(camada.nome)}</span><span class="tipo">${TIPOS[camada.tipo].rotulo}</span></li>`;
}

function pintarCamadas() {
  um('#camadas').innerHTML = estudio.camadas.map(linhaDaCamada).join('');
  um('#conta').textContent = `${estudio.camadas.length} ${estudio.camadas.length === 1 ? 'camada' : 'camadas'}`;
  todos('[data-precisa-de-selecao]').forEach((botao) => { botao.disabled = !atual(); });
}

function linhaDoCanal(camada) {
  const calado = camada.mudo || !camada.visivel;
  const mudo = botaoDaLinha('mudo', camada, camada.mudo, camada.mudo ? 'Ativar som' : 'Mudo', camada.mudo ? 'semSom' : 'som');
  const fone = botaoDaLinha('fone', camada, camada.fone, camada.fone ? 'Parar de ouvir (fone)' : 'Ouvir no fone (monitorar)', 'fone');
  const primeira = `<div class="linha"><span class="nm">${limpo(camada.nome)}${camada.visivel ? '' : ' (oculto)'}</span>${mudo}${fone}</div>`;
  const segunda = `<div class="linha"><span class="nivel"><i></i></span><input type="range" min="0" max="100" value="${camada.volume}" data-volume="${camada.id}" aria-label="Volume"><span class="dado" data-leitura="${camada.id}">${camada.volume}%</span></div>`;
  return `<div class="canal${calado ? ' calado' : ''}" style="--v:${camada.volume}%">${primeira}${segunda}</div>`;
}

function pintarMixer() {
  const canais = estudio.camadas.filter((camada) => TIPOS[camada.tipo].som);
  const soando = canais.some((camada) => !camada.mudo && camada.visivel && camada.volume > 0);
  um('#mixer').innerHTML = canais.length ? canais.map(linhaDoCanal).join('') : `<p class="faz">${SEM_SOM}</p>`;
  um('#saida').classList.toggle('calado', !soando);
  um('#saida-db').textContent = soando ? '−12 dB' : '−∞ dB';
}

function escrever(chave, texto) {
  todos(`[data-st="${chave}"]`).forEach((e) => { e.textContent = texto; });
}

function pintarEstado() {
  const [largura, altura] = medidas(), noAr = estudio.noAr, pelaRede = estudio.destino === 'rtmp';
  um('#estado-topo').textContent = noAr ? `Ao vivo · ${tempoNoAr()}` : 'Desconectado';
  todos('#estado-topo, [data-st="status"]').forEach((e) => { e.classList.toggle('vivo', noAr); });
  um('#transmitir').classList.toggle('no-ar', noAr);
  um('#transmitir span').textContent = noAr ? 'Parar transmissão' : (pelaRede ? 'Iniciar transmissão' : 'Transmitir para o iPhone');
  escrever('status', noAr ? 'Ao vivo' : 'Pronto');
  escrever('fps', `${noAr ? fpsDaSaida() : 0} fps`);
  escrever('kbps', `${noAr ? KBPS_NO_AR : 0} kb/s`);
  escrever('destino', pelaRede ? 'Servidor RTMP' : 'iPhone por USB');
  escrever('rede', pelaRede ? 'Endereço e chave' : 'Automática');
  escrever('saida', `${largura}×${altura} @ ${fpsDaSaida()} fps`);
}

function pintar() {
  pintarFormato();
  pintarCamadas();
  pintarPrevia();
  pintarMixer();
  pintarEstado();
}

function moverNaPilha(passo) {
  const de = estudio.camadas.indexOf(atual()), para = de + passo;
  if (de < 0 || para < 0 || para >= estudio.camadas.length) return;
  estudio.camadas.splice(para, 0, estudio.camadas.splice(de, 1)[0]);
}

function remover() {
  const posicao = estudio.camadas.indexOf(atual());
  if (posicao < 0) return;
  estudio.camadas.splice(posicao, 1);
  const vizinha = estudio.camadas[Math.min(posicao, estudio.camadas.length - 1)];
  estudio.selecionada = vizinha ? vizinha.id : null;
}

function criarCamada(tipo) {
  const info = TIPOS[tipo];
  const camada = { id: `nova-${estudio.proxima}`, tipo, nome: info.rotulo, visivel: true, travada: false, volume: CEM, mudo: false, fone: false, caixa: CAIXAS[tipo] ? [...CAIXAS[tipo]] : null };
  estudio.proxima += 1;
  estudio.camadas.unshift(camada);
  estudio.selecionada = camada.id;
  acertarCaixas();
  um('#menu').hidden = true;
  window.dizer(info.arquivo ? `no app, aqui abre a escolha do arquivo de ${info.rotulo.toLowerCase()}` : `${info.rotulo} entrou como camada nova`);
}

function abrirMenu(botao) {
  const menu = um('#menu'), base = um('.palco-aberto').getBoundingClientRect(), ponto = botao.getBoundingClientRect();
  menu.hidden = !menu.hidden;
  menu.style.left = `${ponto.left - base.left}px`;
  menu.style.bottom = `${base.bottom - ponto.top + 8}px`;
}

function editarNome() {
  const campo = um(`.camada[data-id="${estudio.selecionada}"] .nm`);
  if (!campo) return;
  campo.contentEditable = 'plaintext-only';
  campo.focus();
  getSelection().selectAllChildren(campo);
}

function guardarNome(evento) {
  const campo = evento.target;
  if (!campo.matches || !campo.matches('.camada .nm[contenteditable="plaintext-only"]')) return;
  const camada = achar(campo.closest('.camada').dataset.id);
  camada.nome = campo.textContent.trim() || camada.nome;
  campo.contentEditable = 'false';
  campo.textContent = camada.nome;
  pintarPrevia();
  pintarMixer();
}

function fecharFolhas() {
  todos('.folha-fundo').forEach((folha) => { folha.hidden = true; });
}

function abrirFolha(nome) {
  fecharFolhas();
  um(`#folha-${nome}`).hidden = false;
}

function abrirPropriedades() {
  const camada = atual();
  if (!camada) return;
  const info = TIPOS[camada.tipo], [largura, altura] = medidas(), [x, y, l, a] = camada.caixa || CAIXA_CHEIA;
  um('#p-nome').value = camada.nome;
  um('#p-tipo').textContent = info.rotulo;
  um('#p-travada').checked = camada.travada;
  um('#p-arquivo').hidden = !info.arquivo;
  um('#p-arquivo .dado').textContent = info.arquivo || '';
  um('#p-repetir').hidden = !info.som;
  todos('[data-so-com-quadro]').forEach((e) => { e.hidden = !camada.caixa; });
  [['#p-x', x * largura], ['#p-y', y * altura], ['#p-l', l * largura], ['#p-a', a * altura]].forEach(([campo, valor]) => { um(campo).value = Math.round(valor / CEM); });
  abrirFolha('propriedades');
}

function aplicarPropriedades() {
  const camada = atual(), [largura, altura] = medidas();
  const ler = (campo, base) => (Number(um(campo).value) || 0) / base * CEM;
  camada.nome = um('#p-nome').value.trim() || camada.nome;
  camada.travada = um('#p-travada').checked;
  if (camada.caixa) camada.caixa = [ler('#p-x', largura), ler('#p-y', altura), Math.max(1, ler('#p-l', largura)), Math.max(1, ler('#p-a', altura))];
  fecharFolhas();
}

function aplicarConfiguracoes() {
  estudio.destino = um('[data-troca="destino:rtmp"]').getAttribute('aria-pressed') === 'true' ? 'rtmp' : 'iphone';
  estudio.fps = Number(um('#c-fps').value) || estudio.fps;
  fecharFolhas();
  window.dizer('configurações aplicadas; valem na próxima transmissão');
}

function alternarTransmissao() {
  estudio.noAr = !estudio.noAr;
  estudio.segundos = 0;
  clearInterval(estudio.relogio);
  if (estudio.noAr) estudio.relogio = setInterval(() => { estudio.segundos += 1; pintarEstado(); }, UM_SEGUNDO);
}

function mudarFormato(escolha) {
  const [chave, valor] = escolha.split(':');
  estudio[chave] = chave === 'qualidade' ? Number(valor) : valor;
  if (!PROPORCOES[estudio.tela].some((p) => p[0] === estudio.proporcao)) estudio.proporcao = PROPORCOES[estudio.tela][0][0];
  acertarCaixas();
}

function alternar(id, chave) {
  const camada = achar(id);
  camada[chave] = !camada[chave];
}

const ACOES = {
  selecionar: ({ id }) => { estudio.selecionada = id; },
  olho: ({ id }) => alternar(id, 'visivel'),
  cadeado: ({ id }) => alternar(id, 'travada'),
  mudo: ({ id }) => alternar(id, 'mudo'),
  fone: ({ id }) => alternar(id, 'fone'),
  adicionar: (dados, botao) => abrirMenu(botao),
  nova: ({ tipo }) => criarCamada(tipo),
  remover,
  subir: () => moverNaPilha(-1),
  descer: () => moverNaPilha(1),
  renomear: () => editarNome,
  propriedades: abrirPropriedades,
  configuracoes: () => abrirFolha('configuracoes'),
  fechar: fecharFolhas,
  'aplicar-propriedades': aplicarPropriedades,
  'aplicar-configuracoes': aplicarConfiguracoes,
  transmitir: alternarTransmissao,
  formato: (dados) => mudarFormato(dados.formato),
};

function aoClicarNoEstudio(evento) {
  const alvo = evento.target.closest('[data-acao]');
  if (!evento.target.closest('#menu, [data-acao="adicionar"]')) um('#menu').hidden = true;
  if (!alvo || evento.target.isContentEditable) return;
  if (alvo.dataset.acao === 'selecionar' && alvo.dataset.id === estudio.selecionada) return;
  const depois = ACOES[alvo.dataset.acao](alvo.dataset, alvo);
  pintar();
  if (typeof depois === 'function') depois();
}

function aoMexerNoEstudio(evento) {
  const campo = evento.target;
  if (campo.id === 'proporcao') { estudio.proporcao = campo.value; acertarCaixas(); pintar(); return; }
  const camada = achar(campo.dataset.volume);
  if (!camada) return;
  camada.volume = Number(campo.value);
  campo.closest('.canal').style.setProperty('--v', `${camada.volume}%`);
  um(`[data-leitura="${camada.id}"]`).textContent = `${camada.volume}%`;
}

function comecarArraste(evento) {
  const alvo = evento.target.closest('[data-camada]');
  if (!alvo) return;
  estudio.selecionada = alvo.dataset.camada;
  pintar();
  const camada = atual(), moldura = um('#moldura').getBoundingClientRect();
  if (camada.travada) { window.dizer('camada bloqueada: desbloqueie para mover'); return; }
  const origem = { x: evento.clientX, y: evento.clientY, caixa: [...camada.caixa] };
  const arrastar = (movimento) => {
    camada.caixa[0] = origem.caixa[0] + ((movimento.clientX - origem.x) / moldura.width) * CEM;
    camada.caixa[1] = origem.caixa[1] + ((movimento.clientY - origem.y) / moldura.height) * CEM;
    pintarPrevia();
  };
  const soltar = () => { removeEventListener('pointermove', arrastar); removeEventListener('pointerup', soltar); };
  addEventListener('pointermove', arrastar);
  addEventListener('pointerup', soltar);
}

function aoTeclarNoEstudio(evento) {
  const editando = evento.target.isContentEditable;
  if (editando && (evento.key === 'Enter' || evento.key === 'Escape')) { evento.preventDefault(); evento.stopPropagation(); evento.target.blur(); return; }
  const aberto = [...todos('.folha-fundo, #menu')].some((e) => !e.hidden);
  if (evento.key !== 'Escape' || !aberto) return;
  evento.stopPropagation();
  fecharFolhas();
  um('#menu').hidden = true;
}

function abrirPeloEndereco() {
  if (location.hash === '#configuracoes') abrirFolha('configuracoes');
  if (location.hash === '#propriedades') abrirPropriedades();
}

document.addEventListener('click', aoClicarNoEstudio);
document.addEventListener('input', aoMexerNoEstudio);
document.addEventListener('focusout', guardarNome);
document.addEventListener('keydown', aoTeclarNoEstudio, true);
document.addEventListener('dblclick', (evento) => { if (evento.target.closest('.camada .nm')) editarNome(); });
um('#quadro').addEventListener('pointerdown', comecarArraste);
addEventListener('resize', ajustarMoldura);
document.fonts.ready.then(ajustarMoldura);
pintar();
abrirPeloEndereco();
