(function () {
  'use strict';
  const { KINDS, PRESETS } = window.CamLiveDados;

  const SEPARADOR_DO_MODAL = '\n      ';
  const OPCOES_DE_FPS = [24, 25, 30, 48, 50, 60];
  const LIMITES = {
    bitrate: [200, 20000], keyint: [1, 10], drop: [100, 5000], pdrop: [100, 5000], retryDelay: [1, 60], maxRetries: [0, 100],
    x: [-99999, 99999], y: [-99999, 99999], w: [1, 99999], h: [1, 99999], rot: [-360, 360],
  };
  const TOLERANCIA_DO_QUADRO = 0.5;
  const TAMANHO_MINIMO_DO_QUADRO = 16;
  const SELETORES_DE_DISPOSITIVO = new Map([['camera', ['Dispositivo', 'Padrão do sistema']], ['screen', ['Tela / janela', 'Tela principal']]]);
  const botoesDoModal = (rotulo) => `<div class="sheet-bt"><button class="obtn" data-m="modal-close">${rotulo}</button><button class="obtn blue" data-m="modal-ok">Aplicar</button></div>`;

  const field = (rotulo, conteudo) => `<div class="frow"><label>${rotulo}</label><div>${conteudo}</div></div>`;
  const marcado = (condicao, palavra) => (condicao ? palavra : '');

  window.CamLiveModais = function (contexto) {
    const { R, rt, findItem, save, ic, esc } = contexto;
    const q = (seletor) => contexto.q(seletor);
    const $v = (id) => { const e = q('#' + id); return e ? e.value : ''; };
    const num = (id, padrao, minimo, maximo) => { const n = parseFloat($v(id)); return isNaN(n) ? padrao : Math.min(maximo, Math.max(minimo, n)); };
    const numeroDo = (id, padrao, campo) => num(id, padrao, ...LIMITES[campo]);

    function predefinicaoAtual(stream) {
      if (stream.target !== 'rtmp') return 'iphone';
      return (PRESETS.find((p) => p.url === stream.url && p.key === stream.key) || PRESETS.find((p) => p.id === 'custom')).id;
    }

    function campoDoDestino(stream) {
      const bloqueio = marcado(R.streaming, 'disabled');
      return field('Enviar para', `<select id="f-target" ${bloqueio}><option value="iphone" ${marcado(stream.target === 'iphone', 'selected')}>iPhone por USB — automático</option><option value="rtmp" ${marcado(stream.target === 'rtmp', 'selected')}>Servidor RTMP — avançado</option></select>`);
    }

    const notaDoUsb = (stream) => `<p id="f-usb-note" style="font-size:12px;line-height:1.6;color:#9db6c6;${marcado(stream.target === 'rtmp', 'display:none')}">Conecte seu iPhone em PHONE CONTROL. O Nova prepara a conexão pelo cabo; não precisa preencher endereço, porta ou chave. O áudio vem apenas dos arquivos adicionados às cenas. Use até 30 fps.</p>`;
    const abrirORtmp = (stream) => `<div id="f-rtmp" ${stream.target !== 'rtmp' ? 'style="display:none"' : ''}><div class="sec">Transmissão RTMP</div>`;
    const campoDaPredefinicao = (atual) => field('Predefinição', `<select id="f-preset">${PRESETS.map((p) => `<option value="${p.id}" ${marcado(p.id === atual, 'selected')}>${esc(p.label)}</option>`).join('')}</select>`);

    function campoDoServidor(stream, atual) {
      const iphone = atual === 'iphone';
      const aviso = `<p id="f-usb-info" style="font-size:12px;line-height:1.6;${iphone ? '' : 'display:none'}">O Nova prepara o envio de imagem e áudio pelo cabo. Conecte o iPhone em PHONE CONTROL antes de transmitir. Sem OBS, servidor externo ou configuração de rede.</p>`;
      const abertura = `<div id="f-rtmp-settings" style="${iphone ? 'display:none' : ''}">`;
      const url = field('Servidor (rtmp://host:porta/app)', `<input class="input" id="f-url" value="${esc(stream.url)}">`);
      const chave = field('Chave da stream', `<input class="input" id="f-key" type="password" value="${esc(stream.key)}">`);
      return `${aviso}${abertura}${url}${chave}`;
    }

    const campoDoBitrateDinamico = (stream) => field('Bitrate dinâmico', `<label class="chk"><input type="checkbox" id="f-dyn" ${marcado(stream.dyn, 'checked')}> reduz o bitrate em vez de descartar frames</label>`);

    function camposDaSaida(stream) {
      const bitrate = field('Bitrate (kbps)', `<input class="input" id="f-br" type="number" min="200" max="20000" step="100" value="${stream.bitrate}">`);
      const keyframe = field('Keyframe a cada (s)', `<input class="input" id="f-ki" type="number" min="1" max="10" value="${stream.keyint}">`);
      return `<div class="sec">Saída</div>${bitrate}${keyframe}`;
    }

    const campoDaResolucao = (video) => field('Resolução', `<span style="font-family:'JetBrains Mono',monospace;color:#ffb020">${video.w}×${video.h}</span> <span style="color:#8b90a6;font-size:11px">(definida pelo formato, na barra acima do preview)</span>`);
    const campoDeFps = (video) => field('FPS', `<select id="f-fps">${OPCOES_DE_FPS.map((n) => `<option ${marcado(n === video.fps, 'selected')}>${n}</option>`).join('')}</select>`);

    function camposDoAvancado(stream) {
      const descarte = field('Limiar de descarte (ms)', `<input class="input" id="f-dr" type="number" min="100" max="5000" step="100" value="${stream.drop}">`);
      const pframes = field('Limiar de P-frames (ms)', `<input class="input" id="f-pd" type="number" min="100" max="5000" step="100" value="${stream.pdrop}">`);
      return `<details><summary style="cursor:pointer;margin-top:12px">Avançado — RTMP</summary><div class="sec">RTMP</div>${descarte}${pframes}`;
    }

    const campoDeReconexao = (stream) => field('Reconexão', `<div style="display:flex;gap:6px;align-items:center">a cada <input class="input" id="f-rd" type="number" min="1" max="60" value="${stream.retryDelay}" style="width:64px"> s, até <input class="input" id="f-mr" type="number" min="0" max="100" value="${stream.maxRetries}" style="width:70px"> vezes</div>`);
    const avisoDoAr = () => (R.streaming ? '<p style="font-size:11px;color:#ffb020;margin-top:8px">Mudanças de FPS e bitrate valem na próxima transmissão.</p>' : '');

    function corpoDasConfiguracoes() {
      const { stream, video } = contexto.P, atual = predefinicaoAtual(stream);
      return [
        '<h3>Configurações</h3><div class="sec">Destino</div>',
        campoDoDestino(stream),
        notaDoUsb(stream),
        abrirORtmp(stream),
        campoDaPredefinicao(atual),
        campoDoServidor(stream, atual),
        campoDoBitrateDinamico(stream),
        camposDaSaida(stream),
        `</div></div><div class="sec">Vídeo</div>${campoDaResolucao(video)}`,
        campoDeFps(video),
        camposDoAvancado(stream),
        campoDeReconexao(stream),
        `</details>${avisoDoAr()}`,
        botoesDoModal('Cancelar'),
      ].join(SEPARADOR_DO_MODAL);
    }

    const corpoDoErro = (modal) => `<h3>Erro</h3><p style="font-size:13px;line-height:1.5">${esc(modal.text)}</p><div class="sheet-bt"><button class="obtn blue" data-m="modal-close">OK</button></div>`;

    function campoDoDispositivo(item, modal) {
      const seletor = SELETORES_DE_DISPOSITIVO.get(item.kind);
      if (!seletor) return '';
      const opcoes = (modal.devices || []).map((d) => `<option value="${esc(d.id)}" ${marcado(d.id === item.deviceId, 'selected')}>${esc(d.name)}</option>`).join('');
      return field(seletor[0], `<select id="f-dev"><option value="">${seletor[1]}</option>${opcoes}</select>`);
    }

    const campoDaCor = (item) => (item.kind === 'color' ? field('Cor', `<input type="color" id="f-color" value="${item.color}" style="width:60px;height:28px;padding:0">`) : '');

    function campoDoArquivo(item) {
      if (!KINDS[item.kind].file) return '';
      const ausente = R.missing[item.id] ? ' <b style="color:#ffb020">(ausente)</b>' : '';
      return field('Arquivo', `<div style="display:flex;gap:6px;align-items:center"><span style="flex:1;word-break:break-all">${esc(item.path || '(nenhum)')}${ausente}</span><button class="obtn" data-m="modal-reopen">Escolher…</button></div>`);
    }

    const campoDaReproducao = (item) => (KINDS[item.kind].av ? field('Reprodução', `<label class="chk"><input type="checkbox" id="f-loop" ${marcado(item.loop !== false, 'checked')}> Repetir</label>`) : '');
    const campoDaPosicao = (item) => (KINDS[item.kind].noFrame ? '' : field('Posição', `<label class="chk"><input type="checkbox" id="f-locked" ${marcado(item.locked, 'checked')}> Bloqueado (não move nem redimensiona na prévia)</label>`));
    const doisCampos = (primeiro, segundo, valor1, valor2) => `<div style="display:flex;gap:6px"><input class="input" id="${primeiro}" type="number" value="${valor1}"><input class="input" id="${segundo}" type="number" value="${valor2}"></div>`;

    function botoesDeEnquadramento() {
      return `<div style="display:flex;gap:6px;margin:6px 0;flex-wrap:wrap"><button class="obtn" data-m="modal-fit">${ic('fit', 13)} Ajustar</button><button class="obtn" data-m="modal-cover">${ic('fit', 13)} Preencher tela</button><button class="obtn" data-m="modal-stretch">${ic('fit', 13)} Esticar</button></div>`;
    }

    function camposDaTransformacao(item) {
      if (KINDS[item.kind].noFrame) return '';
      const f = item.frame || { x: 0, y: 0, w: 0, h: 0 }, video = contexto.P.video;
      const rotacao = `<div style="display:flex;gap:6px"><input class="input" id="f-rot" type="number" step="1" value="${Math.round(item.rot || 0)}"><button class="obtn" data-m="modal-rot90">Girar 90°</button><button class="obtn" data-m="modal-rot0">Zerar</button></div>`;
      return [
        `<div class="sec">Transformação (área de edição ${video.w}×${video.h})</div>`,
        field('X / Y', doisCampos('f-x', 'f-y', Math.round(f.x), Math.round(f.y))),
        field('Largura / Altura', doisCampos('f-pw', 'f-ph', Math.round(f.w), Math.round(f.h))),
        field('Rotação (graus)', rotacao),
        botoesDeEnquadramento(),
      ].join(SEPARADOR_DO_MODAL);
    }

    function corpoDasPropriedades(modal) {
      const item = findItem(modal.id); if (!item) return null;
      return [
        `<h3>Propriedades</h3>${field('Nome', `<input class="input" id="f-name" value="${esc(item.name)}">`)}${field('Tipo', `<span>${KINDS[item.kind].label}</span>`)}`,
        `${campoDoDispositivo(item, modal)}${campoDaCor(item)}`,
        campoDoArquivo(item),
        campoDaReproducao(item),
        campoDaPosicao(item),
        camposDaTransformacao(item),
        botoesDoModal('Fechar'),
      ].join(SEPARADOR_DO_MODAL);
    }

    const CORPOS_DO_MODAL = new Map([['error', corpoDoErro], ['settings', corpoDasConfiguracoes], ['props', corpoDasPropriedades]]);

    function modalHTML() {
      const modal = R.modal; if (!modal) return '';
      const montar = CORPOS_DO_MODAL.get(modal.type);
      const corpo = montar ? montar(modal) : '';
      return corpo === null ? '' : `<div class="sheet-back"><div class="sheet">${corpo}</div></div>`;
    }

    function paintModal() {
      const e = q('#modal'); if (!e) return;
      e.innerHTML = modalHTML();
      const campo = e.querySelector('input[autofocus]');
      if (campo) { campo.focus(); campo.select(); }
    }

    async function listarCameras() {
      const dispositivos = await navigator.mediaDevices.enumerateDevices();
      return dispositivos.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, name: d.label || 'Câmera ' + (i + 1) }));
    }

    async function listarTelas() {
      if (!contexto.hasIpc) return null;
      const fontes = await contexto.bridge.invoke('screen-recorder:get-sources');
      return (fontes || []).map((s) => ({ id: s.id, name: (/^screen:/.test(s.id) ? 'Tela: ' : 'Janela: ') + s.name }));
    }

    const LISTADORES_DE_DISPOSITIVO = new Map([['camera', listarCameras], ['screen', listarTelas]]);

    async function openProps(id) {
      R.modal = { type: 'props', id, devices: [] }; paintModal();
      try {
        const listar = LISTADORES_DE_DISPOSITIVO.get(findItem(id).kind);
        const dispositivos = listar ? await listar() : null;
        if (dispositivos) R.modal.devices = dispositivos;
        if (R.modal && R.modal.id === id) paintModal();
      } catch (_) {}
    }

    function aplicarAsConfiguracoes() {
      const { stream, video } = contexto.P;
      if (!R.streaming) stream.target = $v('f-target') === 'rtmp' ? 'rtmp' : 'iphone';
      stream.url = $v('f-url').trim(); stream.key = $v('f-key'); stream.dyn = q('#f-dyn').checked;
      stream.bitrate = numeroDo('f-br', stream.bitrate, 'bitrate'); stream.keyint = numeroDo('f-ki', stream.keyint, 'keyint');
      if (!R.streaming) video.fps = +$v('f-fps') || video.fps;
      stream.drop = numeroDo('f-dr', stream.drop, 'drop'); stream.pdrop = numeroDo('f-pd', stream.pdrop, 'pdrop');
      stream.retryDelay = numeroDo('f-rd', stream.retryDelay, 'retryDelay'); stream.maxRetries = numeroDo('f-mr', stream.maxRetries, 'maxRetries');
    }

    function aplicarODispositivo(item) {
      const dispositivo = q('#f-dev');
      if (!dispositivo || dispositivo.value === item.deviceId) return;
      item.deviceId = dispositivo.value; contexto.unmount(item.id); delete R.srcErr[item.id];
    }

    function aplicarARepeticao(item) {
      const repeticao = q('#f-loop'); if (!repeticao) return;
      item.loop = repeticao.checked;
      const fonte = rt.get(item.id);
      if (fonte && fonte.media) fonte.media.loop = item.loop;
    }

    const lerOQuadro = () => ({ x: numeroDo('f-x', 0, 'x'), y: numeroDo('f-y', 0, 'y'), w: numeroDo('f-pw', TAMANHO_MINIMO_DO_QUADRO, 'w'), h: numeroDo('f-ph', TAMANHO_MINIMO_DO_QUADRO, 'h') });
    const quadroMudou = (novo, antigo) => ['x', 'y', 'w', 'h'].some((k) => Math.abs((novo[k] || 0) - Math.round(antigo[k] || 0)) > TOLERANCIA_DO_QUADRO);

    function aplicarOQuadro(item) {
      const novo = lerOQuadro(), antigo = item.frame || {};
      const rotacao = numeroDo('f-rot', 0, 'rot'), girou = Math.abs(rotacao - Math.round(item.rot || 0)) > TOLERANCIA_DO_QUADRO;
      if (girou) item.rot = rotacao;
      if (girou || quadroMudou(novo, antigo)) { item.frame = novo; item.fitMode = 'free'; contexto.captureRel(item); }
    }

    function aplicarAsPropriedades(modal) {
      const item = findItem(modal.id); if (!item) return;
      if ($v('f-name').trim()) item.name = $v('f-name').trim();
      if (item.kind === 'color') item.color = $v('f-color');
      aplicarODispositivo(item);
      aplicarARepeticao(item);
      const bloqueio = q('#f-locked'); if (bloqueio) item.locked = bloqueio.checked;
      if (!KINDS[item.kind].noFrame) aplicarOQuadro(item);
    }

    function modalOk() {
      const modal = R.modal; if (!modal) return;
      if (modal.type === 'settings') aplicarAsConfiguracoes();
      if (modal.type === 'props') aplicarAsPropriedades(modal);
      R.modal = null; save(); contexto.reconcile(); contexto.paint();
    }

    return { paintModal, openProps, modalOk };
  };
})();
