window.CamLiveImperfeicao = (function () {
  'use strict';

  const LADO_DE_REFERENCIA = 1080;
  const LADO_DA_TEXTURA_DO_GRAO = 512;
  const DESVIO_NA_TEXTURA = 0.125;
  const QUADROS_ENTRE_MEDIDAS_DA_LUZ = 15;
  const LADO_DA_MEDIDA_DA_LUZ = 8;
  const LUMINANCIA_DE_LUZ_BOA = 0.4;
  const LUMINANCIA_DE_POUCA_LUZ = 0.15;
  const INERCIA_DO_TREMOR = 0.85;
  const INERCIA_DA_EXPOSICAO = 0.9;
  const DESVIOS_ATE_O_LIMITE = 2;
  const SEMENTE_DO_GRAO = 0x9e3779b9;
  const BRANCO = '#ffffff';

  const LIMITES = {
    tremorEmPixels: { mao: 1.5, suporte: 0.3 },
    porCamera: {
      traseira: {
        boa: { ruido: [1.2, 1.0, 1.4], exposicao: 0.01 },
        pouca: { ruido: [4.5, 3.5, 5.5], exposicao: 0.02 },
      },
      frontal: {
        boa: { ruido: [1.6, 1.3, 1.8], exposicao: 0.01 },
        pouca: { ruido: [6.0, 4.5, 7.0], exposicao: 0.02 },
      },
    },
  };

  function geradorComSemente(semente) {
    let estado = semente >>> 0;
    return function proximo() {
      estado = (estado + 0x6d2b79f5) >>> 0;
      let mistura = Math.imul(estado ^ (estado >>> 15), 1 | estado);
      mistura = (mistura + Math.imul(mistura ^ (mistura >>> 7), 61 | mistura)) ^ mistura;
      return ((mistura ^ (mistura >>> 14)) >>> 0) / 4294967296;
    };
  }

  function normalPadrao(aleatorio) {
    const u = Math.max(aleatorio(), Number.EPSILON);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * aleatorio());
  }

  const limitar = (valor, limite) => Math.max(-limite, Math.min(limite, valor));
  const interpolar = (boa, pouca, peso) => boa + (pouca - boa) * peso;

  function pesoDaPoucaLuz(luminancia) {
    const peso = (LUMINANCIA_DE_LUZ_BOA - luminancia) / (LUMINANCIA_DE_LUZ_BOA - LUMINANCIA_DE_POUCA_LUZ);
    return Math.max(0, Math.min(1, peso));
  }

  const temNaTabela = (tabela, chave) => Object.prototype.hasOwnProperty.call(tabela, String(chave));
  const efeitoConhecido = ({ camera, apoio }) => temNaTabela(LIMITES.porCamera, camera) && temNaTabela(LIMITES.tremorEmPixels, apoio);

  function limitesDoQuadro({ camera, apoio, luminancia, ladoMenor }) {
    if (!efeitoConhecido({ camera, apoio })) return null;
    const tabela = LIMITES.porCamera[camera];
    const peso = pesoDaPoucaLuz(luminancia);
    const escala = ladoMenor / LADO_DE_REFERENCIA;
    return {
      tremor: LIMITES.tremorEmPixels[apoio] * escala,
      ruido: tabela.boa.ruido.map((boa, canal) => interpolar(boa, tabela.pouca.ruido[canal], peso) / 255),
      exposicao: interpolar(tabela.boa.exposicao, tabela.pouca.exposicao, peso),
    };
  }

  function passoComInercia(anterior, inercia, limite, aleatorio) {
    const desvio = limite / DESVIOS_ATE_O_LIMITE;
    return limitar(inercia * anterior + Math.sqrt(1 - inercia * inercia) * desvio * normalPadrao(aleatorio), limite);
  }

  function criarSessao(semente) {
    return { semente, aleatorio: geradorComSemente(semente), x: 0, y: 0, exposicao: 0 };
  }

  function proporcoesDoGrao(camera) {
    const ruido = LIMITES.porCamera[camera].pouca.ruido, maior = Math.max(...ruido);
    return ruido.map((valor) => valor / maior);
  }

  function forcaDoGrao(limites, proporcoes) {
    const forca = Math.min(...proporcoes.map((proporcao, canal) => limites.ruido[canal] / (DESVIO_NA_TEXTURA * proporcao)));
    return Math.max(0, Math.min(1, forca));
  }

  function proximoEfeito(sessao, limites, proporcoes) {
    const { aleatorio } = sessao;
    sessao.x = passoComInercia(sessao.x, INERCIA_DO_TREMOR, limites.tremor, aleatorio);
    sessao.y = passoComInercia(sessao.y, INERCIA_DO_TREMOR, limites.tremor, aleatorio);
    sessao.exposicao = passoComInercia(sessao.exposicao, INERCIA_DA_EXPOSICAO, limites.exposicao, aleatorio);
    const deslocamentoDoGrao = { x: Math.floor(aleatorio() * LADO_DA_TEXTURA_DO_GRAO), y: Math.floor(aleatorio() * LADO_DA_TEXTURA_DO_GRAO) };
    const forca = forcaDoGrao(limites, proporcoes);
    const ruido = proporcoes.map((proporcao) => forca * DESVIO_NA_TEXTURA * proporcao);
    return { dx: sessao.x, dy: sessao.y, ganho: 1 + sessao.exposicao, forcaDoGrao: forca, ruido, deslocamentoDoGrao };
  }

  function ruidoNormalizado(aleatorio, lado) {
    const branco = Float32Array.from({ length: lado * lado }, () => normalPadrao(aleatorio));
    const vizinho = (x, y) => branco[((y + lado) % lado) * lado + ((x + lado) % lado)];
    const granulado = branco.map((valor, indice) => {
      const x = indice % lado, y = Math.floor(indice / lado);
      return (valor + vizinho(x + 1, y) + vizinho(x, y + 1) + vizinho(x + 1, y + 1)) / 4;
    });
    const desvio = Math.sqrt(granulado.reduce((soma, valor) => soma + valor * valor, 0) / granulado.length);
    return granulado.map((valor) => valor / desvio);
  }

  function canvasDoGrao(criarCanvas, valores, sinal) {
    const canvas = criarCanvas(), lado = LADO_DA_TEXTURA_DO_GRAO;
    canvas.width = lado; canvas.height = lado;
    const g = canvas.getContext('2d'), imagem = g.createImageData(lado, lado), dados = imagem.data;
    for (let pixel = 0; pixel < lado * lado; pixel++) {
      for (let canal = 0; canal < 3; canal++) dados[pixel * 4 + canal] = Math.max(0, sinal * valores[canal][pixel]);
      dados[pixel * 4 + 3] = 255;
    }
    g.putImageData(imagem, 0, 0);
    return canvas;
  }

  function texturaDoGrao(criarCanvas, semente, proporcoes) {
    const aleatorio = geradorComSemente(semente ^ SEMENTE_DO_GRAO);
    const valores = proporcoes.map((proporcao) => ruidoNormalizado(aleatorio, LADO_DA_TEXTURA_DO_GRAO).map((valor) => Math.round(255 * DESVIO_NA_TEXTURA * proporcao * valor)));
    return { clara: canvasDoGrao(criarCanvas, valores, 1), escura: canvasDoGrao(criarCanvas, valores, -1) };
  }

  function luminanciaMedia(dados) {
    let soma = 0;
    for (let indice = 0; indice < dados.length; indice += 4) soma += 0.2126 * dados[indice] + 0.7152 * dados[indice + 1] + 0.0722 * dados[indice + 2];
    return soma / (dados.length / 4) / 255;
  }

  function desenharComTremor(g, origem, efeito, margem) {
    const { width: largura, height: altura } = origem;
    const escala = Math.max((largura + 2 * margem) / largura, (altura + 2 * margem) / altura);
    const w = largura * escala, h = altura * escala;
    g.filter = `brightness(${efeito.ganho.toFixed(4)})`;
    g.drawImage(origem, (largura - w) / 2 + efeito.dx, (altura - h) / 2 + efeito.dy, w, h);
    g.filter = 'none';
  }

  function somarOPadrao(g, canvasDoPadrao, efeito, tamanho) {
    g.globalAlpha = efeito.forcaDoGrao;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = g.createPattern(canvasDoPadrao, 'repeat');
    g.fillRect(efeito.deslocamentoDoGrao.x, efeito.deslocamentoDoGrao.y, tamanho.w, tamanho.h);
  }

  function inverterOQuadro(g, efeito, tamanho) {
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'difference';
    g.fillStyle = BRANCO;
    g.fillRect(efeito.deslocamentoDoGrao.x, efeito.deslocamentoDoGrao.y, tamanho.w, tamanho.h);
  }

  function espalharOGrao(g, textura, efeito, tamanho) {
    if (!efeito.forcaDoGrao) return;
    g.save();
    g.translate(-efeito.deslocamentoDoGrao.x, -efeito.deslocamentoDoGrao.y);
    somarOPadrao(g, textura.clara, efeito, tamanho);
    inverterOQuadro(g, efeito, tamanho);
    somarOPadrao(g, textura.escura, efeito, tamanho);
    inverterOQuadro(g, efeito, tamanho);
    g.restore();
  }

  function criar(criarCanvas) {
    const destino = criarCanvas(), medidor = criarCanvas();
    medidor.width = LADO_DA_MEDIDA_DA_LUZ; medidor.height = LADO_DA_MEDIDA_DA_LUZ;
    let sessao = null, textura = null, cameraDaTextura = null, proporcoes = null, luminancia = LUMINANCIA_DE_LUZ_BOA, quadrosDesdeAMedida = QUADROS_ENTRE_MEDIDAS_DA_LUZ;

    function prepararSessao(semente, camera) {
      const novaSessao = !sessao || sessao.semente !== semente;
      if (novaSessao) { sessao = criarSessao(semente); quadrosDesdeAMedida = QUADROS_ENTRE_MEDIDAS_DA_LUZ; }
      if (!novaSessao && cameraDaTextura === camera) return;
      cameraDaTextura = camera;
      proporcoes = proporcoesDoGrao(camera);
      textura = texturaDoGrao(criarCanvas, semente, proporcoes);
    }

    function medirALuz(origem) {
      if (++quadrosDesdeAMedida < QUADROS_ENTRE_MEDIDAS_DA_LUZ) return luminancia;
      quadrosDesdeAMedida = 0;
      const g = medidor.getContext('2d', { willReadFrequently: true });
      g.drawImage(origem, 0, 0, LADO_DA_MEDIDA_DA_LUZ, LADO_DA_MEDIDA_DA_LUZ);
      luminancia = luminanciaMedia(g.getImageData(0, 0, LADO_DA_MEDIDA_DA_LUZ, LADO_DA_MEDIDA_DA_LUZ).data);
      return luminancia;
    }

    function aplicar(origem, { semente, camera, apoio }) {
      if (!efeitoConhecido({ camera, apoio })) return origem;
      prepararSessao(semente, camera);
      const tamanho = { w: origem.width, h: origem.height };
      if (destino.width !== tamanho.w || destino.height !== tamanho.h) { destino.width = tamanho.w; destino.height = tamanho.h; }
      const limites = limitesDoQuadro({ camera, apoio, luminancia: medirALuz(origem), ladoMenor: Math.min(tamanho.w, tamanho.h) });
      const efeito = proximoEfeito(sessao, limites, proporcoes), g = destino.getContext('2d');
      desenharComTremor(g, origem, efeito, Math.ceil(limites.tremor) + 1);
      espalharOGrao(g, textura, efeito, tamanho);
      return destino;
    }

    return { aplicar };
  }

  return { LIMITES, criar, criarSessao, proximoEfeito, limitesDoQuadro, proporcoesDoGrao, luminanciaMedia, geradorComSemente };
})();
