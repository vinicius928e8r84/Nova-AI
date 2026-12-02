'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const MODULO = path.join(__dirname, '..', 'dist', 'cam-live-imperfeicao.js');
const QUADROS_DA_SESSAO = 3000;

function carregar() {
  const pagina = {};
  new Function('window', fs.readFileSync(MODULO, 'utf8'))(pagina);
  return pagina.CamLiveImperfeicao;
}

const imperfeicao = carregar();
const arredondar = (valor, casas = 6) => Math.round(valor * 10 ** casas) / 10 ** casas;
const emPontosDe255 = (ruido) => ruido.map((valor) => arredondar(valor * 255, 3));

function sequencia(semente, limites, quadros = 60) {
  const sessao = imperfeicao.criarSessao(semente), proporcoes = imperfeicao.proporcoesDoGrao('traseira');
  return Array.from({ length: quadros }, () => JSON.stringify(imperfeicao.proximoEfeito(sessao, limites, proporcoes)));
}

const limitesDe = (campos) => imperfeicao.limitesDoQuadro({ camera: 'traseira', apoio: 'mao', luminancia: 0.5, ladoMenor: 1080, ...campos });

test('com a mesma semente a sequência de tremor, exposição e grão é a mesma; com outra semente, não', () => {
  const limites = limitesDe({});
  assert.deepStrictEqual(sequencia(1234, limites), sequencia(1234, limites));
  assert.notDeepStrictEqual(sequencia(1234, limites), sequencia(1235, limites));
});

test('o gerador com semente começa sempre no mesmo número e fica entre 0 e 1', () => {
  const primeiro = imperfeicao.geradorComSemente(42), segundo = imperfeicao.geradorComSemente(42);
  const valores = Array.from({ length: 1000 }, () => primeiro());
  assert.deepStrictEqual(valores.slice(0, 3), [segundo(), segundo(), segundo()]);
  assert.ok(valores.every((valor) => valor >= 0 && valor < 1));
});

test('os limites da tabela: tremor de 1,5 px na mão e 0,3 px no suporte a 1080, na escala do menor lado', () => {
  assert.strictEqual(limitesDe({ apoio: 'mao' }).tremor, 1.5);
  assert.strictEqual(limitesDe({ apoio: 'suporte' }).tremor, 0.3);
  assert.strictEqual(limitesDe({ apoio: 'mao', ladoMenor: 720 }).tremor, 1);
  assert.strictEqual(limitesDe({ apoio: 'suporte', ladoMenor: 2160 }).tremor, 0.6);
});

test('com pouca luz o ruído e a variação de exposição crescem até a linha de pouca luz, por câmera', () => {
  assert.deepStrictEqual(emPontosDe255(limitesDe({ luminancia: 0.6 }).ruido), [1.2, 1, 1.4]);
  assert.deepStrictEqual(emPontosDe255(limitesDe({ luminancia: 0.05 }).ruido), [4.5, 3.5, 5.5]);
  assert.deepStrictEqual(emPontosDe255(limitesDe({ luminancia: 0.275 }).ruido), [2.85, 2.25, 3.45]);
  assert.deepStrictEqual(emPontosDe255(limitesDe({ camera: 'frontal', luminancia: 0.05 }).ruido), [6, 4.5, 7]);
  assert.strictEqual(limitesDe({ luminancia: 0.6 }).exposicao, 0.01);
  assert.strictEqual(limitesDe({ luminancia: 0.05 }).exposicao, 0.02);
});

test('câmera ou apoio fora da tabela não tem limite: o efeito fica desligado', () => {
  for (const campos of [{ camera: null }, { camera: 'teleobjetiva' }, { camera: 'toString' }, { apoio: 'tripe' }, { apoio: undefined }]) {
    assert.strictEqual(limitesDe(campos), null, JSON.stringify(campos));
  }
});

test('em uma sessão longa o tremor, a exposição e o grão de cada canal nunca passam dos limites', () => {
  for (const campos of [{ apoio: 'mao' }, { apoio: 'suporte' }, { luminancia: 0.05 }, { camera: 'frontal', luminancia: 0.05 }, { camera: 'frontal', luminancia: 0.6 }]) {
    const limites = limitesDe(campos), sessao = imperfeicao.criarSessao(99), proporcoes = imperfeicao.proporcoesDoGrao(campos.camera || 'traseira');
    let maiorTremor = 0, maiorExposicao = 0;
    for (let quadro = 0; quadro < QUADROS_DA_SESSAO; quadro++) {
      const efeito = imperfeicao.proximoEfeito(sessao, limites, proporcoes);
      maiorTremor = Math.max(maiorTremor, Math.abs(efeito.dx), Math.abs(efeito.dy));
      maiorExposicao = Math.max(maiorExposicao, arredondar(Math.abs(efeito.ganho - 1), 12));
      efeito.ruido.forEach((valor, canal) => assert.ok(valor <= limites.ruido[canal] + 1e-12, `${JSON.stringify(campos)} canal ${canal}`));
    }
    assert.ok(maiorTremor <= limites.tremor && maiorTremor > limites.tremor / 4, `${JSON.stringify(campos)} tremor ${maiorTremor}`);
    assert.ok(maiorExposicao <= limites.exposicao && maiorExposicao > limites.exposicao / 4, `${JSON.stringify(campos)} exposição ${maiorExposicao}`);
  }
});

test('o grão de cada canal segue a proporção da linha de pouca luz e o canal mais forte chega ao limite', () => {
  const limites = limitesDe({ luminancia: 0.05 }), efeito = imperfeicao.proximoEfeito(imperfeicao.criarSessao(1), limites, imperfeicao.proporcoesDoGrao('traseira'));
  assert.deepStrictEqual(emPontosDe255(efeito.ruido), [4.5, 3.5, 5.5]);
  const comLuz = imperfeicao.proximoEfeito(imperfeicao.criarSessao(1), limitesDe({ luminancia: 0.6 }), imperfeicao.proporcoesDoGrao('traseira'));
  assert.deepStrictEqual(emPontosDe255(comLuz.ruido), [1.145, 0.891, 1.4]);
});

test('a luminância média pesa os canais como o olho: branco 1, preto 0, verde puro 0,7152', () => {
  const pixel = (r, g, b) => [r, g, b, 255];
  assert.strictEqual(arredondar(imperfeicao.luminanciaMedia(Uint8ClampedArray.from([...pixel(255, 255, 255), ...pixel(255, 255, 255)]))), 1);
  assert.strictEqual(imperfeicao.luminanciaMedia(Uint8ClampedArray.from(pixel(0, 0, 0))), 0);
  assert.strictEqual(arredondar(imperfeicao.luminanciaMedia(Uint8ClampedArray.from(pixel(0, 255, 0)))), 0.7152);
});

function criarCanvasDeMentira(luminanciaDaCena) {
  const canvases = [];
  const valorDoCanal = Math.round(luminanciaDaCena * 255);
  const fabrica = () => {
    const registro = [];
    const g = new Proxy({}, {
      get: (_, nome) => {
        if (nome === 'createImageData') return (largura, altura) => ({ data: new Uint8ClampedArray(largura * altura * 4) });
        if (nome === 'getImageData') return (x, y, largura, altura) => ({ data: new Uint8ClampedArray(largura * altura * 4).fill(valorDoCanal) });
        if (nome === 'createPattern') return () => 'padrão do grão';
        return (...argumentos) => registro.push([nome, ...argumentos]);
      },
      set: (_, nome, valor) => { registro.push([`${nome}=`, valor]); return true; },
    });
    const canvas = { width: 0, height: 0, getContext: () => g, registro };
    canvases.push(canvas);
    return canvas;
  };
  return { fabrica, canvases };
}

const atribuicoes = (registro, nome) => registro.filter(([chamada]) => chamada === `${nome}=`).map(([, valor]) => valor);

test('aplicar devolve um quadro do mesmo tamanho, com o brilho da exposição, o tremor dentro da margem e o grão por cima', () => {
  const { fabrica, canvases } = criarCanvasDeMentira(0.5);
  const aplicador = imperfeicao.criar(fabrica), origem = { width: 1080, height: 1920 };
  const saida = aplicador.aplicar(origem, { semente: 5, camera: 'traseira', apoio: 'mao' });
  assert.notStrictEqual(saida, origem);
  assert.deepStrictEqual([saida.width, saida.height], [1080, 1920]);
  const [desenho] = saida.registro.filter(([chamada, imagem]) => chamada === 'drawImage' && imagem === origem);
  const [, , x, y, largura, altura] = desenho;
  assert.ok(largura >= 1080 + 2 * 1.5 && altura >= 1920 + 2 * 1.5, `${largura}x${altura}`);
  assert.ok(x <= 0 && y <= 0 && x + largura >= 1080 && y + altura >= 1920, `${x},${y}`);
  assert.match(atribuicoes(saida.registro, 'filter')[0], /^brightness\(0\.9[89]\d*|^brightness\(1\.0[01]\d*/);
  assert.deepStrictEqual(atribuicoes(saida.registro, 'globalCompositeOperation'), ['lighter', 'difference', 'lighter', 'difference']);
  assert.deepStrictEqual(atribuicoes(saida.registro, 'fillStyle'), ['padrão do grão', '#ffffff', 'padrão do grão', '#ffffff']);
  const texturas = canvases.filter((canvas) => canvas.width === 512);
  assert.strictEqual(texturas.length, 2);
  assert.ok(texturas.every((textura) => textura.registro.some(([chamada]) => chamada === 'putImageData')));
});

test('a cena escura deixa o grão mais forte que a cena clara, na mesma semente', () => {
  const forca = (luminancia) => {
    const { fabrica } = criarCanvasDeMentira(luminancia);
    const saida = imperfeicao.criar(fabrica).aplicar({ width: 1080, height: 1920 }, { semente: 5, camera: 'traseira', apoio: 'suporte' });
    return atribuicoes(saida.registro, 'globalAlpha')[0];
  };
  assert.strictEqual(arredondar(forca(0.8), 4), arredondar(1.4 / 255 / 0.125, 4));
  assert.strictEqual(arredondar(forca(0.05), 4), arredondar(5.5 / 255 / 0.125, 4));
});

test('sem câmera conhecida ou com apoio fora da tabela, aplicar devolve o próprio quadro sem desenhar nada', () => {
  const { fabrica, canvases } = criarCanvasDeMentira(0.5);
  const aplicador = imperfeicao.criar(fabrica), origem = { width: 1080, height: 1920 };
  assert.strictEqual(aplicador.aplicar(origem, { semente: 5, camera: null, apoio: 'suporte' }), origem);
  assert.strictEqual(aplicador.aplicar(origem, { semente: 5, camera: 'traseira', apoio: 'tripe' }), origem);
  assert.ok(canvases.every((canvas) => canvas.registro.length === 0));
});

test('a mesma semente em dois aplicadores desenha o mesmo quadro; trocar a semente recomeça a sessão', () => {
  const desenhar = (sementes) => {
    const { fabrica } = criarCanvasDeMentira(0.5);
    const aplicador = imperfeicao.criar(fabrica);
    return sementes.map((semente) => {
      const saida = aplicador.aplicar({ width: 640, height: 480 }, { semente, camera: 'frontal', apoio: 'mao' });
      return JSON.stringify(saida.registro.slice(saida.registro.findLastIndex(([chamada]) => chamada === 'filter=') - 1));
    });
  };
  assert.deepStrictEqual(desenhar([8, 8, 8]), desenhar([8, 8, 8]));
  const [primeiro] = desenhar([8]);
  assert.strictEqual(desenhar([3, 8])[1], primeiro);
});

test('a textura do grão é a parte clara e a escura de um ruído com o desvio da tabela em cada canal', () => {
  const { fabrica, canvases } = criarCanvasDeMentira(0.5);
  imperfeicao.criar(fabrica).aplicar({ width: 1080, height: 1920 }, { semente: 5, camera: 'traseira', apoio: 'mao' });
  const [clara, escura] = canvases.filter((canvas) => canvas.width === 512).map((canvas) => canvas.registro.find(([chamada]) => chamada === 'putImageData')[1].data);
  const proporcoes = imperfeicao.proporcoesDoGrao('traseira');
  proporcoes.forEach((proporcao, canal) => {
    let soma = 0, somaDosQuadrados = 0, pixels = 0;
    for (let indice = canal; indice < clara.length; indice += 4) {
      const valor = clara[indice] - escura[indice];
      assert.ok(clara[indice] === 0 || escura[indice] === 0);
      soma += valor; somaDosQuadrados += valor * valor; pixels++;
    }
    const media = soma / pixels, desvio = Math.sqrt(somaDosQuadrados / pixels - media * media);
    assert.ok(Math.abs(media) < 0.2, `canal ${canal}: média ${media}`);
    assert.ok(Math.abs(desvio - 255 * 0.125 * proporcao) < 0.3, `canal ${canal}: desvio ${desvio}`);
  });
});
