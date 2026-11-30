'use strict';

function criarAFaseDaInteracao({ passo, naPagina, argumentos, js, doMenu, esperar, selecionar, arrastar, daFixture }) {
  const ESPERA_DO_OBSERVADOR_MS = 500;
  const ESPERA_DA_CAMERA_MS = 1500;
  const ROT_OFF = 30;
  const AFASTAMENTO_DA_BORDA = 40;
  const ALCANCE_DO_GIRO = 80;
  const RETANGULO_DO_PHONE_CONTROL = { w: 360, h: 400, y: 80 };

  async function soltarAFoto() {
    await naPagina(`soltarArquivo(${argumentos('solta.png', 'image/png', daFixture('photo.png'))})`);
    await esperar(ESPERA_DO_OBSERVADOR_MS);
  }

  async function redimensionarPelaBorda() {
    await selecionar('solta');
    const borda = await naPagina(`bordaDireitaDe(${argumentos('solta')})`);
    await arrastar(borda, { x: borda.x - AFASTAMENTO_DA_BORDA, y: borda.y });
  }

  async function girarPertoDeNoventa() {
    await selecionar('solta');
    const topo = await naPagina(`topoDe(${argumentos('solta')})`);
    const centro = await naPagina(`centroDe(${argumentos('solta')})`);
    await arrastar({ x: topo.x, y: topo.y - ROT_OFF }, { x: centro.x + ALCANCE_DO_GIRO, y: centro.y - 3 });
  }

  async function chegouOPhoneControl() {
    await naPagina(`criarPhoneControl(${argumentos({ ...RETANGULO_DO_PHONE_CONTROL, x: 20 })})`);
    await esperar(ESPERA_DO_OBSERVADOR_MS);
  }

  async function escondeuEVoltouEmOutroLugar() {
    const tela = await naPagina('tamanhoDaTela()');
    await naPagina('esconderPhoneControl(true)');
    await naPagina(`moverPhoneControl(${argumentos({ ...RETANGULO_DO_PHONE_CONTROL, x: tela.w - RETANGULO_DO_PHONE_CONTROL.w - 20 })})`);
    await esperar(ESPERA_DO_OBSERVADOR_MS);
    await naPagina('esconderPhoneControl(false)');
    await esperar(ESPERA_DO_OBSERVADOR_MS);
  }

  async function ocultarACameraLigada() {
    const id = await js('window.__prova.itens().filter((item) => item.kind === "camera").pop().id');
    await naPagina(`clicar(${argumentos(`[data-m="eye"][data-id="${id}"]`)})`);
    await esperar(ESPERA_DO_OBSERVADOR_MS);
  }

  async function fecharEAbrirComACamera() {
    await js('window.__prova.negarACamera = false');
    await doMenu('Câmera (só vídeo)');
    await esperar(ESPERA_DA_CAMERA_MS);
    await js('window.camLive.close()');
    await esperar(ESPERA_DO_OBSERVADOR_MS);
    await js('window.camLive.open()');
    await esperar(ESPERA_DA_CAMERA_MS);
    await ocultarACameraLigada();
  }

  const clicarNaJanela = (seletor) => naPagina(`clicar(${argumentos(seletor)})`);

  async function minimizarERestaurar() {
    await clicarNaJanela('[data-act="min"]');
    await esperar(ESPERA_DO_OBSERVADOR_MS);
    if (!(await js('!!window.__prova.raiz().querySelector(".panel.pill")'))) throw new Error('o botão de minimizar não deixou a janela em pílula');
    await clicarNaJanela('[data-act="min"]');
    await esperar(ESPERA_DO_OBSERVADOR_MS);
  }

  async function fecharPeloXEAbrirPeloBotao() {
    await clicarNaJanela('[data-act="close"]');
    await esperar(ESPERA_DO_OBSERVADOR_MS);
    if (await js('window.camLive.state().R.open')) throw new Error('o X não fechou a janela');
    if (!(await js('!!document.getElementById("nova-cam-live-btn")'))) throw new Error('o botão CAM LIVE não está na tela');
    await js('document.getElementById("nova-cam-live-btn").click()');
    await esperar(ESPERA_DA_CAMERA_MS);
  }

  async function faseDaInteracao() {
    await passo('36-soltou-a-foto-na-janela', soltarAFoto);
    await passo('37-redimensionou-pela-borda', redimensionarPelaBorda);
    await passo('38-girou-perto-de-90-graus', girarPertoDeNoventa);
    await passo('39-o-phone-control-chegou', chegouOPhoneControl);
    await passo('40-o-phone-control-escondido-e-de-volta', escondeuEVoltouEmOutroLugar);
    await passo('41-fechou-e-abriu-com-a-camera', fecharEAbrirComACamera);
    await passo('42-minimizou-e-restaurou-pelos-botoes', minimizarERestaurar);
    await passo('43-fechou-pelo-x-e-abriu-pelo-botao-cam-live', fecharPeloXEAbrirPeloBotao);
  }

  return { faseDaInteracao };
}

module.exports = { criarAFaseDaInteracao };
