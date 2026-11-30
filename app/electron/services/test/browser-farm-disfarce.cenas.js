'use strict';
const crypto = require('crypto');
const { inspect } = require('util');

const resumoDoTexto = texto => `sha256:${crypto.createHash('sha256').update(texto).digest('hex')}:${texto.length}`;

const PERFIL_COMPLETO = {
  id: 'profile_01',
  platform: 'windows',
  cpuCores: '8',
  ramSize: '16',
  platformStr: 'Win32',
  webglVendor: 'Google Inc. (NVIDIA)',
  webglRenderer: 'NVIDIA GeForce RTX 3060',
  deviceName: 'DESKTOP-ABC',
  macAddress: '00-1B-21-AA-BB-CC',
  screenResolution: '1920x1080',
  windowMode: 'maximized',
  canvasNoiseSeed: 7,
  webglNoiseSeed: 9,
  audioNoiseSeed: 0.00003,
  virtualCamId: 'cam',
  virtualCamLabel: 'Cam',
  virtualMicId: 'mic',
  virtualMicLabel: 'Mic',
  virtualSpeakerId: 'spk',
  virtualSpeakerLabel: 'Spk',
};

const ESTRANHOS = ['aspas " e \' e `', 'barra \\ invertida', '</script><script>alert(1)</script>', 'emoji 🎥 e acento ç', 'linha\nquebrada', '${1 + 1}'];

const disfarcar = ({ servico }) => {
  const perfil = servico.profiles[0];
  const texto = servico.getStealthSpoofScript(perfil);
  return { texto: resumoDoTexto(texto), perfil };
};

const disfarcarDuasVezes = ({ servico }) => {
  const perfil = servico.profiles[0];
  const primeiro = servico.getStealthSpoofScript(perfil);
  const segundo = servico.getStealthSpoofScript(perfil);
  return { primeiro: resumoDoTexto(primeiro), segundo: resumoDoTexto(segundo), perfil };
};

const cena = (nome, perfil, roteiro = disfarcar) => ({ nome: `disfarce: ${nome}`, perfis: [perfil], roteiro });
const completoCom = mudanca => ({ ...PERFIL_COMPLETO, ...mudanca });

const PLATAFORMAS = ['mac', 'linux', 'android', 'ios', 'windows', undefined, null, '', 'freebsd', 'Mac', 'constructor', '__proto__', 'toString', ['mac'], ['android'], 7];

const cenasDePlataformaVazia = PLATAFORMAS.map(plataforma => cena(
  `perfil vazio da plataforma ${inspect(plataforma)}`,
  { id: 'profile_01', platform: plataforma },
));

const cenasDePlataformaSemPlacaNoPerfil = PLATAFORMAS.map(plataforma => cena(
  `perfil só com a plataforma ${inspect(plataforma)}, o resto completo`,
  completoCom({ platform: plataforma, platformStr: '', webglVendor: '', webglRenderer: '' }),
));

const cenasDeSubstituicaoDoHardware = [
  ['string da plataforma própria', { platform: 'mac', platformStr: 'Win32' }],
  ['fornecedor do WebGL próprio', { platform: 'android', webglVendor: 'Fornecedor Próprio' }],
  ['renderizador do WebGL próprio', { platform: 'linux', webglRenderer: 'Renderizador Próprio' }],
  ['os três próprios no iOS', { platform: 'ios', platformStr: 'P', webglVendor: 'V', webglRenderer: 'R' }],
  ['valores com aspas e barra no texto', { platformStr: 'a"b\\c', webglVendor: 'v"1', webglRenderer: 'r\\2' }],
].map(([nome, mudanca]) => cena(`hardware: ${nome}`, completoCom(mudanca)));

const RUIDOS = ['canvasNoise', 'webglNoise', 'audioNoise', 'webglImageNoise', 'mediaDeviceNoise', 'clientRectsNoise', 'speechVoicesNoise'];

const cenasDeRuido = [
  ...RUIDOS.map(campo => cena(`ruído ${campo} desligado`, completoCom({ [campo]: false }))),
  cena('todos os ruídos desligados', completoCom(Object.fromEntries(RUIDOS.map(campo => [campo, false])))),
  cena('todos os ruídos ligados de forma explícita', completoCom(Object.fromEntries(RUIDOS.map(campo => [campo, true])))),
  ...[0, null, 'false', '', undefined].map(valor => cena(
    `ruído que não é false de verdade (${inspect(valor)}) continua ligado`,
    completoCom(Object.fromEntries(RUIDOS.map(campo => [campo, valor]))),
  )),
];

const cenasDeAjustes = [
  ...['disabled', 'real', 'enabled', '', undefined, null].map(modo => cena(`WebGPU ${inspect(modo)}`, completoCom({ webgpuMode: modo }))),
  ...['enable', 'disable', 'default', 'outro', '', undefined, null].map(valor => cena(`não rastrear ${inspect(valor)}`, completoCom({ doNotTrack: valor }))),
  ...['enable', 'disable', 'outro', '', undefined, null].map(valor => cena(`proteção contra varredura de portas ${inspect(valor)}`, completoCom({ portScanProtection: valor }))),
];

const VALORES_DE_NUCLEOS = ['Auto', '8', '4', 8, '12.5', ' 16', '0x10', 'abc', '', 0, '0', undefined, null];

const cenasDeNucleosEMemoria = [
  ...VALORES_DE_NUCLEOS.map(valor => cena(`núcleos ${inspect(valor)}`, completoCom({ cpuCores: valor }))),
  ...VALORES_DE_NUCLEOS.map(valor => cena(`memória ${inspect(valor)}`, completoCom({ ramSize: valor }))),
  cena('núcleos e memória Auto no perfil vazio do Windows', { id: 'profile_01', platform: 'windows', cpuCores: 'Auto', ramSize: 'Auto' }),
  cena('Auto lido antes de o perfil ser completado: a segunda chamada já traz os números', { id: 'profile_01', platform: 'mac', cpuCores: 'Auto', ramSize: 'Auto' }, disfarcarDuasVezes),
  cena('perfil vazio chamado duas vezes', { id: 'profile_01', platform: 'android' }, disfarcarDuasVezes),
];

const SEMENTES = [0, null, undefined, 1, 123, 0.5, '77', '', 'abc'];

const cenasDeSementes = [
  ...SEMENTES.map(valor => cena(`semente do canvas ${inspect(valor)}`, completoCom({ canvasNoiseSeed: valor }))),
  ...SEMENTES.map(valor => cena(`semente do WebGL ${inspect(valor)}`, completoCom({ webglNoiseSeed: valor }))),
  ...SEMENTES.map(valor => cena(`semente do áudio ${inspect(valor)}`, completoCom({ audioNoiseSeed: valor }))),
  cena('as três sementes zero', completoCom({ canvasNoiseSeed: 0, webglNoiseSeed: 0, audioNoiseSeed: 0 })),
  cena('as três sementes nulas', completoCom({ canvasNoiseSeed: null, webglNoiseSeed: null, audioNoiseSeed: null })),
];

const cenasDeDispositivos = [
  cena('dispositivos de mídia faltando são criados antes de entrar no texto', { id: 'profile_01', platform: 'windows', platformStr: 'Win32', webglVendor: 'V', webglRenderer: 'R' }),
  ...[
    ['câmera', { virtualCamId: '', virtualCamLabel: '' }],
    ['microfone', { virtualMicId: null, virtualMicLabel: undefined }],
    ['alto-falante', { virtualSpeakerId: 0, virtualSpeakerLabel: false }],
    ['só o rótulo da câmera', { virtualCamLabel: '' }],
    ['só o identificador do microfone', { virtualMicId: '' }],
  ].map(([nome, mudanca]) => cena(`dispositivos: ${nome} vazios`, completoCom(mudanca))),
  ...ESTRANHOS.map(texto => cena(`dispositivos: texto estranho ${inspect(texto)}`, completoCom({
    virtualCamId: texto,
    virtualCamLabel: texto,
    virtualMicId: texto,
    virtualMicLabel: texto,
    virtualSpeakerId: texto,
    virtualSpeakerLabel: texto,
  }))),
  cena('dispositivos: identificadores que não são texto', completoCom({ virtualCamId: 5, virtualMicId: true, virtualSpeakerId: ['x'] })),
  cena('dispositivos: rótulos que não são texto', completoCom({ virtualCamLabel: 5, virtualMicLabel: true, virtualSpeakerLabel: { a: 1 } })),
];

const cenasDePerfilCompleto = [
  cena('perfil completo não muda e não sorteia', PERFIL_COMPLETO),
  cena('perfil completo duas vezes dá o mesmo texto', PERFIL_COMPLETO, disfarcarDuasVezes),
  cena('perfil com tudo desligado e tudo trocado', completoCom({
    platform: 'ios',
    platformStr: 'iPad',
    webglVendor: 'Apple',
    webglRenderer: 'GPU',
    canvasNoise: false,
    webglNoise: false,
    audioNoise: false,
    webglImageNoise: false,
    mediaDeviceNoise: false,
    clientRectsNoise: false,
    speechVoicesNoise: false,
    webgpuMode: 'disabled',
    cpuCores: '2',
    ramSize: '2',
    doNotTrack: 'enable',
    portScanProtection: 'disable',
  })),
  cena('perfil sem plataforma e sem nada', { id: 'profile_01' }),
  cena('perfil com campos extras que o disfarce ignora', completoCom({ proxy: 'host:80', browser: 'chrome', extra: { a: 1 } })),
];

const CENAS = [
  ...cenasDePlataformaVazia,
  ...cenasDePlataformaSemPlacaNoPerfil,
  ...cenasDeSubstituicaoDoHardware,
  ...cenasDeRuido,
  ...cenasDeAjustes,
  ...cenasDeNucleosEMemoria,
  ...cenasDeSementes,
  ...cenasDeDispositivos,
  ...cenasDePerfilCompleto,
];

module.exports = { CENAS };
