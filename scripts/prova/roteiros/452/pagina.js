window.Prova452 = (function () {
  'use strict';

  const QUALIDADE_DO_JPEG = 0.85;
  const LARGURA = 1080;
  const ALTURA = 1920;
  const LADO_DA_TEXTURA = 480;
  const LADO_DA_MEDIDA_DA_LUZ = 8;
  const imperfeicao = window.CamLiveImperfeicao;
  let aplicador = null, fonte = null;

  function novoCanvas(largura, altura) {
    const canvas = document.createElement('canvas');
    canvas.width = largura; canvas.height = altura;
    return canvas;
  }

  function desenharACena({ fundo, base, amplitude }) {
    const canvas = novoCanvas(LARGURA, ALTURA), g = canvas.getContext('2d');
    g.fillStyle = `rgb(${fundo}, ${fundo}, ${fundo})`;
    g.fillRect(0, 0, LARGURA, ALTURA);
    const inicioX = (LARGURA - LADO_DA_TEXTURA) / 2, inicioY = (ALTURA - LADO_DA_TEXTURA) / 2;
    const imagem = g.createImageData(LADO_DA_TEXTURA, LADO_DA_TEXTURA);
    for (let y = 0; y < LADO_DA_TEXTURA; y++) {
      for (let x = 0; x < LADO_DA_TEXTURA; x++) {
        const valor = base + amplitude * (0.45 * Math.sin(x / 7.3) + 0.35 * Math.cos(y / 5.1) + 0.2 * Math.sin((x + y) / 11));
        imagem.data.set([valor, valor * 0.95, valor * 1.05, 255], (y * LADO_DA_TEXTURA + x) * 4);
      }
    }
    g.putImageData(imagem, inicioX, inicioY);
    return canvas;
  }

  function jpegEmBase64(canvas) {
    return new Promise((resolver) => canvas.toBlob(async (blob) => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let texto = '';
      for (let indice = 0; indice < bytes.length; indice += 0x8000) texto += String.fromCharCode(...bytes.subarray(indice, indice + 0x8000));
      resolver(btoa(texto));
    }, 'image/jpeg', QUALIDADE_DO_JPEG));
  }

  function luminanciaDaCena(canvas) {
    const medidor = novoCanvas(LADO_DA_MEDIDA_DA_LUZ, LADO_DA_MEDIDA_DA_LUZ), g = medidor.getContext('2d');
    g.drawImage(canvas, 0, 0, LADO_DA_MEDIDA_DA_LUZ, LADO_DA_MEDIDA_DA_LUZ);
    return imperfeicao.luminanciaMedia(g.getImageData(0, 0, LADO_DA_MEDIDA_DA_LUZ, LADO_DA_MEDIDA_DA_LUZ).data);
  }

  async function prepararACena(cena) {
    fonte = desenharACena(cena);
    aplicador = imperfeicao.criar(() => document.createElement('canvas'));
    return { jpegDaFonte: await jpegEmBase64(fonte), luminancia: luminanciaDaCena(fonte) };
  }

  function limites(parametros, luminancia) {
    return imperfeicao.limitesDoQuadro({ ...parametros, luminancia, ladoMenor: Math.min(LARGURA, ALTURA) });
  }

  async function proximoQuadro(parametros) {
    const saida = parametros ? aplicador.aplicar(fonte, parametros) : fonte;
    return { jpeg: await jpegEmBase64(saida), mesmoCanvas: saida === fonte };
  }

  async function recortes(jpegEmTexto, regioes) {
    const bytes = Uint8Array.from(atob(jpegEmTexto), (letra) => letra.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const canvas = novoCanvas(bitmap.width, bitmap.height), g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(bitmap, 0, 0);
    return regioes.map(({ x, y, lado }) => {
      const dados = g.getImageData(x, y, lado, lado).data;
      let texto = '';
      for (let indice = 0; indice < dados.length; indice += 0x8000) texto += String.fromCharCode(...dados.subarray(indice, indice + 0x8000));
      return btoa(texto);
    });
  }

  return { LARGURA, ALTURA, prepararACena, proximoQuadro, recortes, limites };
})();
