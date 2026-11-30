'use strict';
const fs = require('fs');
const path = require('path');

const TAC_POR_FABRICANTE = {
  'samsung':   ['35265210', '35386910', '35617210', '35913410', '35265211'],
  'google':    ['35396210', '35396211', '35396212', '35396213', '35396214'],
  'oneplus':   ['86882803', '86882804', '86882805', '86882806'],
  'xiaomi':    ['86875203', '86875204', '86875205', '86875206'],
  'oppo':      ['86855701', '86855702', '86855703', '86855704'],
  'vivo':      ['86878001', '86878002', '86878003', '86878004'],
  'huawei':    ['86798010', '86798011', '86798012', '86798013'],
  'realme':    ['86888401', '86888402', '86888403', '86888404'],
  'sony':      ['35332110', '35332111', '35332112', '35332113'],
  'motorola':  ['35528010', '35528011', '35528012', '35528013'],
  'nokia':     ['35900610', '35900611', '35900612', '35900613'],
  'lg':        ['35268410', '35268411', '35268412', '35268413'],
};

const OPERADORA_POR_FABRICANTE = {
  'Samsung':  { name: 'T-Mobile US',  mcc: '310', mnc: '260', country: 'us', apn: 'fast.t-mobile.com' },
  'Google':   { name: 'AT&T',          mcc: '310', mnc: '410', country: 'us', apn: 'phone' },
  'OnePlus':  { name: 'Verizon',        mcc: '311', mnc: '480', country: 'us', apn: 'vzwinternet' },
  'Realme':   { name: 'Airtel',         mcc: '404', mnc: '10',  country: 'in', apn: 'airtelgprs.com' },
  'Xiaomi':   { name: 'T-Mobile US',   mcc: '310', mnc: '260', country: 'us', apn: 'fast.t-mobile.com' },
  'OPPO':     { name: 'Vodafone UK',   mcc: '234', mnc: '15',  country: 'gb', apn: 'pp.vodafone.co.uk' },
  'Vivo':     { name: 'O2 UK',          mcc: '234', mnc: '10',  country: 'gb', apn: 'mobile.o2.co.uk' },
  'Huawei':   { name: 'EE UK',          mcc: '234', mnc: '30',  country: 'gb', apn: 'everywhere' },
  'Sony':     { name: 'T-Mobile US',   mcc: '310', mnc: '260', country: 'us', apn: 'fast.t-mobile.com' },
  'Motorola': { name: 'Verizon',        mcc: '311', mnc: '480', country: 'us', apn: 'vzwinternet' },
  'LG':       { name: 'AT&T',           mcc: '310', mnc: '410', country: 'us', apn: 'phone' },
  'Nokia':    { name: 'T-Mobile US',   mcc: '310', mnc: '260', country: 'us', apn: 'fast.t-mobile.com' },
};

const FABRICANTE_PADRAO_DO_TAC = 'samsung';
const FABRICANTE_PADRAO_DA_OPERADORA = 'Samsung';

const NOMES_DAS_PROPRIEDADES_DO_IMEI = [
  `ril.imei`, `ril.imei1`, `ril.imei2`,
  `persist.radio.imei`, `persist.radio.imei1`,
  `vendor.ril.imei`, `vendor.ril.imei1`,
  `ro.ril.oem.imei`, `ril.gsm.imei`,
  `gsm.current.phone-subid`,
];

function lerBancoDoSpoofer() {
  try {
    const caminho = path.join(__dirname, 'spooferDatabase.json');
    return JSON.parse(fs.readFileSync(caminho, 'utf8'));
  } catch (e) {
    console.error('[Spoofer] Failed to load database:', e);
    return { brands: {} };
  }
}

function listarModelosPorMarca(banco) {
  const marcas = {};
  for (const [marca, modelos] of Object.entries(banco.brands)) {
    marcas[marca] = modelos.map((item) => ({ model: item.model, name: item.name }));
  }
  return { success: true, brands: marcas };
}

function acharPerfilDoBanco(banco, marca, modelo) {
  const chaveDaMarca = Object.keys(banco.brands).find((chave) => chave.toLowerCase() === marca.toLowerCase()) || marca;
  const modelos = banco.brands[chaveDaMarca];
  if (!modelos) return { erro: `Brand "${marca}" not found.` };
  const perfil = modelos.find((item) => item.model === modelo);
  if (!perfil) return { erro: `Model "${modelo}" not found.` };
  return { perfil };
}

function gerarImei(prefixo) {
  let tac = prefixo || '35';
  while (tac.length < 14) tac += Math.floor(Math.random() * 10);
  let soma = 0;
  for (let i = 0; i < 14; i++) {
    let digito = Number(tac[i]);
    if (i % 2 === 1) { digito *= 2; if (digito > 9) digito -= 9; }
    soma += digito;
  }
  const digitoVerificador = (10 - (soma % 10)) % 10;
  return tac + digitoVerificador;
}

function gerarHex(tamanho) {
  let resultado = '';
  const caracteres = '0123456789abcdef';
  for (let i = 0; i < tamanho; i++) resultado += caracteres[Math.floor(Math.random() * 16)];
  return resultado;
}

function gerarMac() {
  const byteEmHex = () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0');
  return `02:${byteEmHex()}:${byteEmHex()}:${byteEmHex()}:${byteEmHex()}:${byteEmHex()}`;
}

function gerarSerial(prefixo) {
  const sufixo = Math.random().toString(36).substring(2, 10).toUpperCase();
  return (prefixo || 'RND1') + sufixo;
}

const gerarAndroidId = () => gerarHex(16);

function gerarGaid() {
  const grupo = () => gerarHex(4);
  return `${grupo()}${grupo()}-${grupo()}-${grupo()}-${grupo()}-${grupo()}${grupo()}${grupo()}`;
}

const gerarIdDoSim = (mcc, mnc) => '8901' + mcc + mnc + Math.floor(Math.random() * 10000000000).toString().padStart(10, '0');

function sortearIdentidadeBasica(perfil, marca, imeiEscolhido) {
  const fabricante = (perfil.manufacturer || marca).toLowerCase();
  const tacsDoFabricante = TAC_POR_FABRICANTE[fabricante] || TAC_POR_FABRICANTE[FABRICANTE_PADRAO_DO_TAC];
  const tac = tacsDoFabricante[Math.floor(Math.random() * tacsDoFabricante.length)];
  const imei = imeiEscolhido || gerarImei(tac);
  const serial = gerarSerial(perfil.serial_prefix);
  const androidId = gerarAndroidId();
  const mac = gerarMac();
  const gaid = gerarGaid();
  const imsi = '310150' + Math.floor(Math.random() * 9999999999).toString().padStart(10, '0');
  return { imei, serial, androidId, mac, gaid, imsi };
}

function completarIdentidade(perfil, identidade) {
  const operadora = OPERADORA_POR_FABRICANTE[perfil.manufacturer] || OPERADORA_POR_FABRICANTE[FABRICANTE_PADRAO_DA_OPERADORA];
  const { mcc, mnc } = operadora;
  const wifiSsid = perfil.manufacturer + '_' + gerarHex(4).toUpperCase();
  const wifiBssid = gerarMac();
  const bluetoothId = gerarMac();
  const simSubId = gerarIdDoSim(mcc, mnc);
  const simSerial = gerarIdDoSim(mcc, mnc);
  const mobileNumber = '5' + Math.floor(100000000 + Math.random() * 900000000).toString();
  const gsfIdValue = gerarHex(16);
  const mediaDrmId = gerarHex(32);
  return {
    ...identidade, mcc, mnc, simOperatorName: operadora.name, simCountryIso: operadora.country,
    wifiSsid, wifiBssid, bluetoothId, simSubId, simSerial, mobileNumber, gsfIdValue, mediaDrmId,
  };
}

function propriedadesDoPerfil(perfil, identidade, sistema) {
  const { imei, serial } = identidade;
  const { av, sdk, patch, incremental, bid } = sistema;
  return [
    ['ro.product.model',                    perfil.model],
    ['ro.product.name',                     perfil.device],
    ['ro.product.device',                   perfil.device],
    ['ro.product.brand',                    perfil.manufacturer],
    ['ro.product.manufacturer',             perfil.manufacturer],
    ['ro.build.product',                    perfil.device],
    ['ro.build.fingerprint',                perfil.fingerprint],
    ['ro.build.id',                         bid],
    ['ro.build.display.id',                 bid],
    ['ro.build.type',                       'user'],
    ['ro.build.tags',                       'release-keys'],
    ['ro.build.description',                `${perfil.device}-user ${av} ${bid} release-keys`],
    ['ro.build.version.security_patch',     patch],
    ['ro.build.version.release',            av],
    ['ro.build.version.release_or_codename',av],
    ['ro.build.version.sdk',                sdk],
    ['ro.build.version.preview_sdk',        '0'],
    ['ro.build.version.incremental',        incremental],
    ['ro.serialno',                         serial],
    ['ro.boot.serialno',                    serial],
    ['ro.product.vendor.model',             perfil.model],
    ['ro.product.vendor.brand',             perfil.manufacturer],
    ['ro.product.vendor.manufacturer',      perfil.manufacturer],
    ['ro.product.vendor.device',            perfil.device],
    ['ro.product.vendor.name',              perfil.device],
    ['ro.product.system.model',             perfil.model],
    ['ro.product.system.brand',             perfil.manufacturer],
    ['ro.product.system.manufacturer',      perfil.manufacturer],
    ['ro.product.system.device',            perfil.device],
    ['ro.product.system.name',              perfil.device],
    ['ro.product.odm.model',                perfil.model],
    ['ro.product.odm.brand',                perfil.manufacturer],
    ['ro.product.odm.manufacturer',         perfil.manufacturer],
    ['ro.product.odm.device',               perfil.device],
    ['ril.imei',                            imei],
    ['ril.imei1',                           imei],
    ['persist.radio.imei',                  imei],
    ['persist.radio.imei1',                 imei],
    ['vendor.ril.imei',                     imei],
    ['vendor.ril.imei1',                    imei],
    ['ro.debuggable',                       '0'],
    ['ro.secure',                           '1'],
    ['ro.adb.secure',                       '1'],
    ['ro.build.type',                       'user'],
    ['ro.build.tags',                       'release-keys'],
    ['ro.boot.verifiedbootstate',           'green'],
    ['ro.boot.flash.locked',                '1'],
    ['ro.boot.warranty_bit',                '0'],
    ['ro.warranty_bit',                     '0'],
    ['sys.oem_unlock_allowed',              '0'],
    ['ro.oem_unlock_supported',             '0'],
  ];
}

function propriedadesDaOperadora(perfil, identidade) {
  const { imei, serial, mac, mcc, mnc, simOperatorName, simCountryIso, wifiBssid, bluetoothId, mediaDrmId } = identidade;
  return [
    ['ro.boot.serialno',                    serial],
    ['ro.serialno',                         serial],
    ['ro.ril.oem.imei',                     imei],
    ['gsm.sim.operator.numeric',            mcc + mnc],
    ['gsm.sim.operator.alpha',              simOperatorName],
    ['gsm.sim.operator.iso-country',        simCountryIso],
    ['gsm.operator.numeric',                mcc + mnc],
    ['gsm.operator.alpha',                  simOperatorName],
    ['gsm.operator.iso-country',            simCountryIso],
    ['gsm.sim.state',                       'LOADED'],
    ['ro.boot.wifi.mac',                    mac],
    ['ro.wifi.bssid',                       wifiBssid],
    ['wifi.interface',                      'wlan0'],
    ['ro.boot.btmacaddr',                   bluetoothId],
    ['bluetooth.address',                   bluetoothId],
    ['ro.carrier',                          simOperatorName.toLowerCase().replace(/ /g, '_')],
    ['ro.com.google.clientidbase',          'android-' + perfil.manufacturer.toLowerCase()],
    ['net.hostname',                        perfil.device.toLowerCase() + '-' + gerarHex(4)],
    ['media.drm.uuid',                      mediaDrmId],
    ['ro.telephony.default_network',        '9'],
    ['persist.radio.multisim.config',       'dsds'],
    ['ro.build.expect.bootloader',          perfil.device.toLowerCase()],
  ];
}

function configuracaoDoSpoof(perfil, sistema, identidade) {
  const { imei, imsi, serial, androidId, mac, gaid, wifiSsid, wifiBssid, bluetoothId, simSubId } = identidade;
  const { simSerial, mobileNumber, gsfIdValue, mediaDrmId, simOperatorName, simCountryIso, mcc, mnc } = identidade;
  return {
    imei, imsi, serial, android_id: androidId, mac, gaid,
    model: perfil.name, brand: perfil.manufacturer,
    fingerprint: perfil.fingerprint,
    android_version: sistema.av, security_patch: sistema.patch,
    wifi_ssid: wifiSsid, wifi_bssid: wifiBssid,
    bluetooth_id: bluetoothId, sim_sub_id: simSubId,
    sim_serial: simSerial, mobile_number: mobileNumber,
    hw_serial: serial, ads_id: gaid, gsf_id: gsfIdValue,
    mediadrm_id: mediaDrmId, sim_operator: simOperatorName,
    sim_country: simCountryIso, mcc, mnc,
  };
}

module.exports = {
  NOMES_DAS_PROPRIEDADES_DO_IMEI,
  lerBancoDoSpoofer,
  listarModelosPorMarca,
  acharPerfilDoBanco,
  gerarImei,
  gerarHex,
  gerarMac,
  gerarSerial,
  gerarAndroidId,
  gerarGaid,
  sortearIdentidadeBasica,
  completarIdentidade,
  propriedadesDoPerfil,
  propriedadesDaOperadora,
  configuracaoDoSpoof,
};
