'use strict';

function criarAFaseDosPaineis({ passo, naPagina, argumentos, clicar, noItem, selecionarEClicar, esperar }) {
  const digitar = (seletor, valor) => naPagina(`digitar(${argumentos(seletor, valor)})`);
  const mudar = (seletor, valor) => naPagina(`mudar(${argumentos(seletor, valor)})`);
  const aplicarOModal = () => clicar('[data-m="modal-ok"]');

  async function configurarODestino() {
    await mudar('#f-target', 'rtmp');
    await mudar('#f-preset', 'nova');
    await digitar('#f-br', '1800');
  }

  async function girarPelasPropriedades() {
    await digitar('#f-rot', '15');
    await aplicarOModal();
  }

  async function renomearAFoto() {
    await naPagina(`duploClique(${argumentos(`[data-m="item"][data-id="${await naPagina('idDoNome("photo")')}"] .nm`)})`);
    await digitar('[data-edit]', 'Foto da cena');
    await naPagina(`teclar(${argumentos('[data-edit]', 'Enter')})`);
  }

  const seletorDaLinha = async (nome) => `[data-m="item"][data-id="${await naPagina(`idDoNome(${argumentos(nome)})`)}"]`;

  async function desistirDeRenomear() {
    await selecionarEClicar('Foto da cena', 'src-rename');
    await digitar('[data-edit]', 'Nome que não fica');
    await naPagina(`teclar(${argumentos('[data-edit]', 'Escape')})`);
  }

  async function mexerNoAudio() {
    await noItem('mute', 'clip');
    await naPagina(`arrastarOVolume(${argumentos(`[data-vol="${await naPagina('idDoNome("clip")')}"]`, '40')})`);
  }

  async function cancelarAsConfiguracoes() {
    await clicar('[data-m="settings"]');
    await mudar('#f-target', 'iphone');
    await digitar('#f-br', '900');
    await clicar('[data-m="modal-close"]');
  }

  async function enquadrarEFecharComEscape() {
    await selecionarEClicar('Foto da cena', 'src-props');
    await esperar(300);
    await clicar('[data-m="modal-rot90"]');
    await clicar('[data-m="modal-fit"]');
    await naPagina(`teclar(${argumentos('#f-name', 'Escape')})`);
  }

  async function faseDosMenusEDasDocas() {
    await passo('25-abriu-o-menu-da-foto', async () => naPagina(`menuDe(${argumentos(await seletorDaLinha('Foto da cena'))})`));
    await passo('26-girou-a-foto-pelo-menu', () => clicar('.ctxm div', 'Girar 90°'));
    await passo('27-desistiu-de-renomear-com-escape', desistirDeRenomear);
    await passo('28-silenciou-e-baixou-o-volume-do-video', mexerNoAudio);
    await passo('29-formato-computador', () => clicar('[data-m="fmt"][data-v="pc"]'));
    await passo('30-formato-celular-de-volta', () => clicar('[data-m="fmt"][data-v="phone"]'));
    await passo('31-cancelou-as-configuracoes', cancelarAsConfiguracoes);
    await passo('32-ajustou-a-foto-e-fechou-com-escape', enquadrarEFecharComEscape);
  }

  async function faseDosPaineis() {
    await passo('17-abriu-as-configuracoes', () => clicar('[data-m="settings"]'));
    await passo('18-escolheu-o-rtmp-e-o-servidor-do-nova', configurarODestino);
    await passo('19-aplicou-as-configuracoes', aplicarOModal);
    await passo('20-abriu-as-propriedades-da-foto', () => selecionarEClicar('photo', 'src-props'));
    await passo('21-girou-a-foto-pelas-propriedades', girarPelasPropriedades);
    await passo('22-renomeou-a-foto', renomearAFoto);
    await passo('23-abriu-as-propriedades-do-video', () => selecionarEClicar('clip', 'src-props'));
    await passo('24-fechou-as-propriedades', () => clicar('[data-m="modal-close"]'));
  }

  return { faseDosPaineis, faseDosMenusEDasDocas };
}

module.exports = { criarAFaseDosPaineis };
