(function () {
  'use strict';
  const { KINDS, PRESETS } = window.CamLiveDados;
  const { idbPut } = window.CamLiveModelo;

  const PASSO_DO_QUADRANTE = 90;
  const MEIA_VOLTA = 180;
  const VOLTA_INTEIRA = 360;
  const FOLGA_DO_MENU_PX = 2;
  const ESPERA_DO_DESTAQUE_MS = 160;
  const AVISO_DO_ITEM_BLOQUEADO = 'Item bloqueado: desbloqueie para girar.';
  const MODOS_DE_ENQUADRAMENTO = [['fit', 'Ajustar'], ['cover', 'Preencher tela'], ['stretch', 'Esticar']];
  const TROCAS_DE_FORMATO = new Map([['fmt', (valor) => ({ fmt: valor })], ['q', (valor) => ({ q: +valor })], ['orient', (valor) => ({ orient: valor })]]);

  const proximoQuadrante = (graus) => ((Math.round(graus / PASSO_DO_QUADRANTE) * PASSO_DO_QUADRANTE + PASSO_DO_QUADRANTE + MEIA_VOLTA) % VOLTA_INTEIRA) - MEIA_VOLTA;
  const temAtributo = (alvo, nome) => (alvo && alvo.hasAttribute ? alvo.hasAttribute(nome) : false);
  const eCampoDeTexto = (alvo) => alvo.tagName === 'INPUT' && alvo.type !== 'checkbox';
  const temArquivos = (evento) => Boolean(evento.dataTransfer && [...(evento.dataTransfer.types || [])].includes('Files'));
  const volumeDoCampo = (alvo) => alvo.dataset && alvo.dataset.vol;

  function fecharOModal(contexto) {
    contexto.R.modal = null;
    contexto.paintModal();
  }

  function alternarMinimizada(contexto) {
    contexto.R.min = !contexto.R.min;
    if (!contexto.R.min) contexto.syncPhoneControlPosition();
    contexto.renderPanel();
  }

  function criarAcoesDoModal(contexto) {
    const { R, findItem, save } = contexto;

    const sobreOCampoDeRotacao = (novoValor) => () => {
      const campo = contexto.q('#f-rot');
      if (campo) campo.value = novoValor(parseFloat(campo.value) || 0);
    };

    const enquadrarNoModal = (modo) => () => {
      const modal = R.modal, item = findItem(modal.id);
      if (!item) return;
      contexto.fitItem(item, modo);
      R.modal = { ...modal };
      save();
      contexto.paintModal();
    };

    function arquivoEscolhido(modal, item, arquivo) {
      item.path = arquivo.name;
      delete R.missing[item.id];
      idbPut(item.id, arquivo);
      contexto.mountFile(item, arquivo, true);
      R.modal = { ...modal };
      save();
      contexto.paint();
    }

    function reabrirOArquivo() {
      const modal = R.modal, item = findItem(modal.id);
      if (item) contexto.pickFiles(item.kind, false, (arquivos) => arquivoEscolhido(modal, item, arquivos[0]));
    }

    return [
      ['settings', () => { R.modal = { type: 'settings' }; contexto.paintModal(); }], ['modal-close', () => fecharOModal(contexto)], ['modal-ok', () => contexto.modalOk()],
      ['modal-rot90', sobreOCampoDeRotacao(proximoQuadrante)], ['modal-rot0', sobreOCampoDeRotacao(() => 0)],
      ['modal-fit', enquadrarNoModal('fit')], ['modal-cover', enquadrarNoModal('cover')], ['modal-stretch', enquadrarNoModal('stretch')],
      ['modal-reopen', reabrirOArquivo],
    ];
  }

  function criarAcoesDasLinhas(contexto) {
    const { R, findItem, save } = contexto;

    const sobreOItem = (fazer) => (elemento) => {
      const item = findItem(elemento.dataset.id);
      if (item) fazer(item);
    };

    const alternarOSom = (campo) => sobreOItem((item) => {
      item[campo] = !item[campo];
      contexto.applyAudio(item);
      save();
      contexto.paintDocks();
    });

    function escolherALinha(elemento) {
      const id = elemento.closest('[data-m="item"]').dataset.id;
      if (R.sel === id) return;
      R.sel = id;
      contexto.paintDocks();
    }

    const sobreASelecao = (fazer) => () => fazer(R.sel);
    const seHouverSelecao = (fazer) => () => R.sel && fazer(R.sel);

    return [
      ['item', escolherALinha], ['name', escolherALinha],
      ['eye', sobreOItem((item) => contexto.toggleVisible(item))], ['lock', sobreOItem((item) => contexto.toggleLock(item))],
      ['mute', alternarOSom('muted')], ['monitor', alternarOSom('monitor')],
      ['src-del', seHouverSelecao((id) => contexto.removeItem(id))], ['src-up', sobreASelecao((id) => contexto.moveItem(id, true))], ['src-down', sobreASelecao((id) => contexto.moveItem(id, false))],
      ['src-rename', seHouverSelecao((id) => contexto.startEdit(id))], ['src-props', sobreASelecao((id) => contexto.openProps(id))],
    ];
  }

  function criarAcoesDoPainel(contexto) {
    const { R } = contexto;
    const trocarOFormato = (modo) => (elemento) => contexto.setFormat(TROCAS_DE_FORMATO.get(modo)(elemento.dataset.v));

    function abrirOMenuDoMais(elemento) {
      const caixa = elemento.getBoundingClientRect();
      contexto.addMenu(caixa.left, caixa.bottom + FOLGA_DO_MENU_PX);
    }

    function alternarATransmissao() {
      if (R.streaming) contexto.stopStreaming();
      else contexto.startStreaming();
    }

    return new Map([
      ['fmt', trocarOFormato('fmt')], ['q', trocarOFormato('q')], ['orient', trocarOFormato('orient')],
      ['add', abrirOMenuDoMais], ['stream', alternarATransmissao],
      ...criarAcoesDasLinhas(contexto), ...criarAcoesDoModal(contexto),
    ]);
  }

  function criarMenuDoItem(contexto) {
    const { R, findItem, save } = contexto;

    const enquadrar = (item, [modo, rotulo]) => ({ icon: 'fit', label: rotulo, fn: () => { contexto.fitItem(item, modo); save(); } });

    const trocarARotacao = (item, graus) => {
      item.rot = graus;
      item.fitMode = 'free';
      contexto.captureRel(item);
      save();
    };

    function girarOItem(item) {
      if (item.locked) contexto.toast(AVISO_DO_ITEM_BLOQUEADO);
      else trocarARotacao(item, proximoQuadrante(item.rot || 0));
    }

    const entradasDeQuadro = (item) => [
      '-', ...MODOS_DE_ENQUADRAMENTO.map((modo) => enquadrar(item, modo)),
      { icon: 'rotate', label: 'Girar 90°', fn: () => girarOItem(item) }, { icon: 'rotate', label: 'Zerar rotação', fn: () => trocarARotacao(item, 0) },
    ];

    const entradaAlternavel = (ativo, [iconeAtivo, rotuloAtivo], [iconeInativo, rotuloInativo], fn) => (
      { icon: ativo ? iconeAtivo : iconeInativo, label: ativo ? rotuloAtivo : rotuloInativo, fn }
    );
    const entradaDoBloqueio = (item) => entradaAlternavel(item.locked, ['unlock', 'Desbloquear posição'], ['lock', 'Bloquear posição'], () => contexto.toggleLock(item));
    const entradaDaVisibilidade = (item) => entradaAlternavel(item.visible, ['eyeOff', 'Ocultar na saída'], ['eye', 'Mostrar na saída'], () => contexto.toggleVisible(item));

    function entradasDoMenuDoItem(item) {
      const comQuadro = !KINDS[item.kind].noFrame;
      return [
        { icon: 'edit', label: 'Renomear', fn: () => contexto.startEdit(item.id) }, { icon: 'sliders', label: 'Propriedades…', fn: () => contexto.openProps(item.id) },
        ...(comQuadro ? entradasDeQuadro(item) : []),
        '-', entradaDoBloqueio(item), entradaDaVisibilidade(item),
        '-', { icon: 'trash', label: 'Remover', danger: true, fn: () => contexto.removeItem(item.id) },
      ];
    }

    return function itemMenu(evento, id) {
      const item = findItem(id);
      if (!item) return;
      R.sel = id;
      contexto.paintDocks();
      contexto.ctx(evento.clientX, evento.clientY, entradasDoMenuDoItem(item));
    };
  }

  function criarEventosDoNome(contexto) {
    const { R } = contexto;

    function teclaNoCampoDeNome(evento) {
      if (evento.key === 'Enter') { evento.preventDefault(); contexto.commitEdit(); } else if (evento.key === 'Escape') { evento.preventDefault(); contexto.cancelEdit(); }
    }

    function aoDarDuploClique(evento) {
      if (evento.target.closest('.oic, [data-edit]')) return;
      const linha = evento.target.closest('[data-m="item"]');
      if (linha) contexto.startEdit(linha.dataset.id);
    }

    function aoPerderOFoco(evento) {
      if (R.painting) return;
      if (R.editing && temAtributo(evento.target, 'data-edit')) contexto.commitEdit();
    }

    return { teclaNoCampoDeNome, aoDarDuploClique, aoPerderOFoco };
  }

  function criarEventosDoTeclado(contexto, nome) {
    const { R } = contexto;

    function teclaNoModal(evento) {
      if (evento.key === 'Enter' && eCampoDeTexto(evento.target)) contexto.modalOk();
      if (evento.key === 'Escape') fecharOModal(contexto);
    }

    function aoTeclar(evento) {
      if (temAtributo(evento.target, 'data-edit')) { evento.stopPropagation(); nome.teclaNoCampoDeNome(evento); return; }
      if (!R.modal) return;
      evento.stopPropagation();
      teclaNoModal(evento);
    }

    return { aoTeclar };
  }

  function criarEventosDosCampos(contexto) {
    const { findItem, save } = contexto;
    const q = (seletor) => contexto.q(seletor);

    const exibir = (seletor, visivel) => { q(seletor).style.display = visivel ? '' : 'none'; };

    function mudouODestino(alvo) {
      const usb = alvo.value === 'iphone';
      exibir('#f-rtmp', !usb);
      exibir('#f-usb-note', usb);
    }

    function mudouAPredefinicao(alvo) {
      const predefinicao = PRESETS.find((candidata) => candidata.id === alvo.value);
      if (predefinicao && predefinicao.url) { q('#f-url').value = predefinicao.url; q('#f-key').value = predefinicao.key; }
      exibir('#f-rtmp-settings', alvo.value !== 'iphone');
      exibir('#f-usb-info', alvo.value === 'iphone');
    }

    const MUDANCAS_DE_CAMPO = new Map([['f-target', mudouODestino], ['f-preset', mudouAPredefinicao], ['f-ratio', (alvo) => contexto.setFormat({ ratio: alvo.value })]]);

    function aoMudar(evento) {
      const mudanca = MUDANCAS_DE_CAMPO.get(evento.target.id);
      if (mudanca) mudanca(evento.target);
      if (volumeDoCampo(evento.target)) save();
    }

    function aoMexerNoVolume(evento) {
      const id = volumeDoCampo(evento.target);
      if (!id) return;
      const item = findItem(id);
      if (!item) return;
      item.volume = Math.max(0, Math.min(1, +evento.target.value / 100));
      contexto.applyAudio(item);
      const rotulo = q(`[data-volv="${id}"]`);
      if (rotulo) rotulo.textContent = Math.round(item.volume * 100) + '%';
      save();
    }

    return { aoMudar, aoMexerNoVolume };
  }

  function criarEventosDeArquivos(contexto) {
    const { R } = contexto;
    let temporizadorDoDestaque = 0;

    const aceitaArquivos = (evento) => !R.min && temArquivos(evento);

    function aoArrastarSobre(evento) {
      if (!aceitaArquivos(evento)) return;
      evento.preventDefault();
      try { evento.dataTransfer.dropEffect = 'copy'; } catch (_) {}
      contexto.panel.classList.add('dropping');
      clearTimeout(temporizadorDoDestaque);
      temporizadorDoDestaque = setTimeout(() => contexto.panel.classList.remove('dropping'), ESPERA_DO_DESTAQUE_MS);
    }

    function aoSoltar(evento) {
      if (!aceitaArquivos(evento)) return;
      evento.preventDefault();
      clearTimeout(temporizadorDoDestaque);
      contexto.panel.classList.remove('dropping');
      const arquivos = [...evento.dataTransfer.files];
      if (arquivos.length) contexto.addFiles(arquivos);
    }

    return { aoArrastarSobre, aoSoltar };
  }

  window.CamLiveEventos = function (contexto) {
    const { R } = contexto;
    const acoesDoPainel = criarAcoesDoPainel(contexto);
    const acoesDaJanela = new Map([['close', () => contexto.closeWindow()], ['min', () => alternarMinimizada(contexto)]]);
    const itemMenu = criarMenuDoItem(contexto);
    const nome = criarEventosDoNome(contexto);
    const teclado = criarEventosDoTeclado(contexto, nome);
    const campos = criarEventosDosCampos(contexto);
    const arquivos = criarEventosDeArquivos(contexto);

    function retomarOAudio() {
      try { const audio = contexto.audio(); if (audio) audio.resume(); } catch (_) {}
    }

    function aoClicar(evento) {
      retomarOAudio();
      if (R.needGesture) contexto.playAll();
      if (evento.target.closest('[data-edit]')) return;
      const daJanela = evento.target.closest('[data-act]');
      if (daJanela) {
        const acaoDaJanela = acoesDaJanela.get(daJanela.dataset.act);
        if (acaoDaJanela) acaoDaJanela();
        return;
      }
      const elemento = evento.target.closest('[data-m]');
      if (!elemento || elemento.classList.contains('dis')) return;
      const acao = acoesDoPainel.get(elemento.dataset.m);
      if (acao) acao(elemento);
    }

    function aoPedirOMenu(evento) {
      const linha = evento.composedPath().find((no) => no.dataset && no.dataset.m === 'item');
      if (!linha) return;
      evento.preventDefault();
      itemMenu(evento, linha.dataset.id);
    }

    const OUVINTES = [
      ['click', aoClicar], ['dblclick', nome.aoDarDuploClique], ['keydown', teclado.aoTeclar], ['contextmenu', aoPedirOMenu],
      ['change', campos.aoMudar], ['input', campos.aoMexerNoVolume], ['focusout', nome.aoPerderOFoco], ['dragover', arquivos.aoArrastarSobre], ['drop', arquivos.aoSoltar],
    ];

    function ligarEventos(raiz) {
      OUVINTES.forEach(([tipo, ouvinte]) => raiz.addEventListener(tipo, ouvinte));
    }

    return { ligarEventos };
  };
})();
