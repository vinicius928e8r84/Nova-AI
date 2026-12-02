'use strict';

const LADO_DE_REFERENCIA = 1080;
const PESOS_DA_LUMA = [0.2126, 0.7152, 0.0722];
const LADO_DO_BLOCO = 8;
const DEGRAU_MAXIMO_DO_PLANO = 2;
const MAXIMO_DE_BLOCOS_POR_PAR = 1500;
const JANELA_DO_TREMOR = 15;
const JANELA_DA_EXPOSICAO = 31;
const BUSCA_DO_DESLOCAMENTO = 12;
const LADO_DO_RECORTE = 192;
const PASSO_DA_AMOSTRA = 2;
const LUMINANCIA_DE_LUZ_BOA = 0.4;
const LUMINANCIA_DE_POUCA_LUZ = 0.15;

function lumaDe({ largura, altura, canais, dados }) {
  const luma = new Float32Array(largura * altura);
  for (let pixel = 0, indice = 0; pixel < luma.length; pixel++, indice += canais) {
    luma[pixel] = PESOS_DA_LUMA[0] * dados[indice] + PESOS_DA_LUMA[1] * dados[indice + 1] + PESOS_DA_LUMA[2] * dados[indice + 2];
  }
  return luma;
}

function media(valores) {
  let soma = 0;
  for (const valor of valores) soma += valor;
  return valores.length ? soma / valores.length : 0;
}

function mediana(valores) {
  if (!valores.length) return 0;
  const ordenados = Float64Array.from(valores).sort();
  const meio = ordenados.length >> 1;
  return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
}

function percentil(valores, fracao) {
  if (!valores.length) return 0;
  const ordenados = Float64Array.from(valores).sort();
  return ordenados[Math.min(ordenados.length - 1, Math.floor(fracao * ordenados.length))];
}

const maiorAbsoluto = (valores) => valores.reduce((maior, valor) => Math.max(maior, Math.abs(valor)), 0);

function somaDosQuadrados({ referencia, movido, largura }, recorte, dx, dy) {
  let soma = 0;
  for (let y = recorte.y; y < recorte.y + recorte.lado; y += PASSO_DA_AMOSTRA) {
    const linhaDaReferencia = y * largura, linhaMovida = (y + dy) * largura + dx;
    for (let x = recorte.x; x < recorte.x + recorte.lado; x += PASSO_DA_AMOSTRA) {
      const diferenca = referencia[linhaDaReferencia + x] - movido[linhaMovida + x];
      soma += diferenca * diferenca;
    }
  }
  return soma;
}

function ajusteDaParabola(antes, centro, depois) {
  const curvatura = antes - 2 * centro + depois;
  return curvatura > 0 ? Math.max(-0.5, Math.min(0.5, (antes - depois) / (2 * curvatura))) : 0;
}

function recorteCentral(largura, altura, busca) {
  const lado = Math.max(8, Math.min(LADO_DO_RECORTE, largura - 2 * busca - 2, altura - 2 * busca - 2));
  return { x: Math.floor((largura - lado) / 2), y: Math.floor((altura - lado) / 2), lado };
}

function deslocamento(par, busca = BUSCA_DO_DESLOCAMENTO) {
  const recorte = recorteCentral(par.largura, par.altura, busca);
  const custo = (dx, dy) => somaDosQuadrados(par, recorte, dx, dy);
  let melhor = { dx: 0, dy: 0, custo: Infinity };
  for (let dy = -busca; dy <= busca; dy++) {
    for (let dx = -busca; dx <= busca; dx++) {
      const atual = custo(dx, dy);
      if (atual < melhor.custo) melhor = { dx, dy, custo: atual };
    }
  }
  const noLimite = (valor) => Math.abs(valor) === busca;
  const finoX = noLimite(melhor.dx) ? 0 : ajusteDaParabola(custo(melhor.dx - 1, melhor.dy), melhor.custo, custo(melhor.dx + 1, melhor.dy));
  const finoY = noLimite(melhor.dy) ? 0 : ajusteDaParabola(custo(melhor.dx, melhor.dy - 1), melhor.custo, custo(melhor.dx, melhor.dy + 1));
  return { dx: melhor.dx + finoX, dy: melhor.dy + finoY };
}

function mediaDoBloco(luma, largura, { x, y }) {
  let soma = 0;
  for (let linha = y; linha < y + LADO_DO_BLOCO; linha++) {
    for (let coluna = x; coluna < x + LADO_DO_BLOCO; coluna++) soma += luma[linha * largura + coluna];
  }
  return soma / (LADO_DO_BLOCO * LADO_DO_BLOCO);
}

function mediasDosBlocos(luma, largura, altura) {
  const colunas = Math.floor(largura / LADO_DO_BLOCO), linhas = Math.floor(altura / LADO_DO_BLOCO);
  const medias = new Float32Array(colunas * linhas);
  for (let indice = 0; indice < medias.length; indice++) {
    medias[indice] = mediaDoBloco(luma, largura, { x: (indice % colunas) * LADO_DO_BLOCO, y: Math.floor(indice / colunas) * LADO_DO_BLOCO });
  }
  return { medias, colunas, linhas };
}

function blocosPlanos(luma, largura, altura) {
  const { medias, colunas, linhas } = mediasDosBlocos(luma, largura, altura);
  const planos = [];
  for (let linha = 1; linha < linhas - 1; linha++) {
    for (let coluna = 1; coluna < colunas - 1; coluna++) {
      const centro = medias[linha * colunas + coluna];
      const vizinhos = [medias[linha * colunas + coluna - 1], medias[linha * colunas + coluna + 1], medias[(linha - 1) * colunas + coluna], medias[(linha + 1) * colunas + coluna]];
      if (vizinhos.every((vizinho) => Math.abs(vizinho - centro) <= DEGRAU_MAXIMO_DO_PLANO)) planos.push({ x: coluna * LADO_DO_BLOCO, y: linha * LADO_DO_BLOCO });
    }
  }
  return planos;
}

function desvioDaDiferenca(anterior, atual, { x, y }, canal) {
  let soma = 0, somaDosQuadrados = 0;
  for (let linha = y; linha < y + LADO_DO_BLOCO; linha++) {
    for (let coluna = x; coluna < x + LADO_DO_BLOCO; coluna++) {
      const indice = (linha * anterior.largura + coluna) * anterior.canais + canal;
      const diferenca = atual.dados[indice] - anterior.dados[indice];
      soma += diferenca; somaDosQuadrados += diferenca * diferenca;
    }
  }
  const amostras = LADO_DO_BLOCO * LADO_DO_BLOCO, centro = soma / amostras;
  return Math.sqrt(Math.max(0, somaDosQuadrados / amostras - centro * centro)) / Math.SQRT2;
}

function ruidoTemporal(anterior, atual, lumaAnterior) {
  const planos = blocosPlanos(lumaAnterior, anterior.largura, anterior.altura);
  const passo = Math.max(1, Math.floor(planos.length / MAXIMO_DE_BLOCOS_POR_PAR));
  const amostrados = planos.filter((_, indice) => indice % passo === 0);
  return [0, 1, 2].map((canal) => mediana(amostrados.map((bloco) => desvioDaDiferenca(anterior, atual, bloco, canal))));
}

function desvioNaRegiao({ largura, canais, dados }, { x, y, lado }) {
  return [0, 1, 2].map((canal) => {
    const valores = [];
    for (let linha = y; linha < y + lado; linha++) {
      for (let coluna = x; coluna < x + lado; coluna++) valores.push(dados[(linha * largura + coluna) * canais + canal]);
    }
    const centro = media(valores);
    return Math.sqrt(media(valores.map((valor) => (valor - centro) ** 2)));
  });
}

function mediaNaRegiao(quadro, { x, y, lado }) {
  const luma = lumaDe(quadro), valores = [];
  for (let linha = y; linha < y + lado; linha++) valores.push(...luma.subarray(linha * quadro.largura + x, linha * quadro.largura + x + lado));
  return media(valores);
}

function comJanelaInteira(valores, janela, medir) {
  const meia = Math.floor(janela / 2), medidas = [];
  for (let indice = meia; indice < valores.length - meia; indice++) medidas.push(medir(valores[indice], media(valores.slice(indice - meia, indice + meia + 1))));
  return medidas;
}

const residuoDaMediaMovel = (valores, janela) => comJanelaInteira(valores, janela, (valor, suave) => valor - suave);

function trajetoria(deslocamentos) {
  const caminho = [{ x: 0, y: 0 }];
  for (const { dx, dy } of deslocamentos) {
    const ultimo = caminho[caminho.length - 1];
    caminho.push({ x: ultimo.x + dx, y: ultimo.y + dy });
  }
  return caminho;
}

function tremorDosDeslocamentos(deslocamentos) {
  const caminho = trajetoria(deslocamentos);
  const residuos = [...residuoDaMediaMovel(caminho.map(({ x }) => x), JANELA_DO_TREMOR), ...residuoDaMediaMovel(caminho.map(({ y }) => y), JANELA_DO_TREMOR)];
  return { maximo: maiorAbsoluto(residuos), p95: percentil(residuos.map(Math.abs), 0.95) };
}

function exposicaoDasMedias(medias) {
  const relativas = comJanelaInteira(medias, JANELA_DA_EXPOSICAO, (valor, suave) => (suave ? valor / suave - 1 : 0));
  return { maximo: maiorAbsoluto(relativas), p95: percentil(relativas.map(Math.abs), 0.95) };
}

function linhaDaLuz(luminancia) {
  if (luminancia >= LUMINANCIA_DE_LUZ_BOA) return 'boa';
  if (luminancia <= LUMINANCIA_DE_POUCA_LUZ) return 'pouca';
  return 'entre';
}

function criarMedidor() {
  const deslocamentos = [], medias = [], ruidos = [];
  let anterior = null, lumaAnterior = null, ladoMenor = 0;
  return {
    adicionar(quadro) {
      const luma = lumaDe(quadro);
      medias.push(media(luma));
      ladoMenor = Math.min(quadro.largura, quadro.altura);
      if (anterior) {
        deslocamentos.push(deslocamento({ referencia: lumaAnterior, movido: luma, largura: quadro.largura, altura: quadro.altura }));
        ruidos.push(ruidoTemporal(anterior, quadro, lumaAnterior));
      }
      anterior = quadro; lumaAnterior = luma;
    },
    resumo(apoio) {
      const escala = LADO_DE_REFERENCIA / ladoMenor, tremor = tremorDosDeslocamentos(deslocamentos), exposicao = exposicaoDasMedias(medias);
      const luminancia = media(medias) / 255;
      return {
        quadros: medias.length,
        ladoMenor,
        luminancia,
        luz: linhaDaLuz(luminancia),
        apoio,
        tremorEmPixels: { maximo: tremor.maximo * escala, p95: tremor.p95 * escala },
        ruido: [0, 1, 2].map((canal) => mediana(ruidos.map((ruido) => ruido[canal]))),
        exposicao,
      };
    },
  };
}

module.exports = { criarMedidor, deslocamento, desvioNaRegiao, exposicaoDasMedias, linhaDaLuz, lumaDe, mediaNaRegiao, ruidoTemporal, tremorDosDeslocamentos };
