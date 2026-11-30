'use strict';

const cenasDaPagina = require('./global-spoof-pagina.cenas');

const daPagina = (nome) => cenasDaPagina.find((cena) => cena.nome === nome);
const comPerfil = (nome, nomeNovo, ajustesDoPerfil) => {
  const base = daPagina(nome);
  return { ...base, nome: nomeNovo, perfil: { ...base.perfil, ...ajustesDoPerfil } };
};

module.exports = [
  { ...daPagina('Default com o regional completo da interface'), nome: 'computador com os ruídos ligados e a proteção de portas padrão' },
  { ...daPagina('Default em iPhone'), nome: 'iPhone com o perfil temporário' },
  { ...daPagina('Default em Android'), nome: 'Android com o perfil temporário' },
  { ...daPagina('perfil completo com valores próprios e aspas'), nome: 'perfil com tudo desligado, valores próprios e aspas' },
  comPerfil('perfil completo com valores próprios e aspas', 'rastreio desligado pelo perfil, ruídos e proteção ligados', {
    doNotTrack: 'enable', canvasNoise: true, webglNoise: true, audioNoise: true, webglImageNoise: true, clientRectsNoise: true, speechVoicesNoise: true, portScanProtection: 'enable',
  }),
  comPerfil('perfil completo com valores próprios e aspas', 'rastreio permitido pelo perfil', { doNotTrack: 'disable', portScanProtection: 'enable' }),
  { ...daPagina('perfil com campos vazios'), nome: 'perfil com campos vazios' },
  { ...daPagina('perfil iOS com valores próprios'), nome: 'perfil iOS com valores próprios' },
];
