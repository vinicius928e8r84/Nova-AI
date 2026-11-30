'use strict';
const fs = require('fs');
const path = require('path');
const {
  NOMES_DAS_PROPRIEDADES_DO_IMEI, acharPerfilDoBanco, sortearIdentidadeBasica, completarIdentidade, propriedadesDoPerfil,
  propriedadesDaOperadora, configuracaoDoSpoof,
} = require('./android-identidade');
const { textosDoModuloMagisk, instalarModuloMagisk } = require('./android-magisk');
const { esperar, esperarOZigotoRodar } = require('./android-spoof-manutencao');

const LEITURAS_DO_SISTEMA_REAL = [
  ['av', 'getprop ro.build.version.release', '11'],
  ['sdk', 'getprop ro.build.version.sdk', '30'],
  ['patch', 'getprop ro.build.version.security_patch', '2021-05-05'],
  ['incremental', 'getprop ro.build.version.incremental', 'RQ2A.210505.003'],
  ['bid', 'getprop ro.build.id', 'RQ2A.210505.003'],
];

const PROPRIEDADES_DO_IMEI_DO_SLOT_1 = ['ril.imei', 'ril.imei1', 'persist.radio.imei', 'persist.radio.imei1', 'vendor.ril.imei', 'vendor.ril.imei1', 'ro.ril.oem.imei'];
const PROPRIEDADES_DO_IMEI_DO_SLOT_2 = ['ril.imei2', 'persist.radio.imei2', 'vendor.ril.imei2', 'ro.ril.oem.imei2'];
const SYSTEM_PROP_DO_MODULO = '/data/adb/modules/nova_spoof/system.prop';
const ESPERA_ANTES_DO_ZIGOTO_EM_MS = 1500;
const ESPERA_ANTES_DO_AVISO_EM_MS = 3000;
const ESPERA_ANTES_DO_REINICIO_DO_IMEI_DUPLO_EM_MS = 1500;
const TAMANHO_DO_IMEI = 15;

const TELEFONIA_PARA_ATUALIZAR = [
  `am broadcast -a android.intent.action.SERVICE_STATE 2>/dev/null; true`,
  `am broadcast -a android.telephony.action.SUBSCRIPTION_CARRIER_IDENTITY_CHANGED 2>/dev/null; true`,
  `service call phone 1 2>/dev/null; true`,
];

async function rodarEmSequencia(servico, deviceId, comandos) {
  for (const comando of comandos) await servico.adbRootExec(deviceId, comando);
}

async function lerSistemaReal(servico, deviceId) {
  const sistema = {};
  for (const [campo, comando, padrao] of LEITURAS_DO_SISTEMA_REAL) {
    const resposta = await servico.adbRootExec(deviceId, comando);
    sistema[campo] = (resposta.output && resposta.output.trim()) || padrao;
  }
  return sistema;
}

const comandosDoImeiNoEfs = (imei) => [
  `mount -o remount,rw /efs 2>/dev/null; true`,
  `[ -d /efs/imei ] && printf '%s' '${imei}' > /efs/imei/nv_data.bin 2>/dev/null; true`,
  `[ -f /efs/.nv_imei ] && printf '%s' '${imei}' > /efs/.nv_imei 2>/dev/null; true`,
  `[ -f /efs/imei ] && printf '%s' '${imei}' > /efs/imei 2>/dev/null; true`,
  `sync 2>/dev/null; true`,
];

async function gravarPropriedades(servico, deviceId, propriedades) {
  const comandos = propriedades.map(([chave, valor]) => `resetprop "${chave}" "${valor}" 2>/dev/null; true`);
  await rodarEmSequencia(servico, deviceId, comandos);
}

async function injetarOImeiEmTodosOsCaminhos(servico, deviceId, imei) {
  console.info(`[Spoofer] Deep IMEI inject: writing all prop paths (no ril restart)`);
  for (const nome of NOMES_DAS_PROPRIEDADES_DO_IMEI) {
    await rodarEmSequencia(servico, deviceId, [`resetprop -p "${nome}" "${imei}" 2>/dev/null; true`, `resetprop "${nome}" "${imei}" 2>/dev/null; true`]);
  }
  await rodarEmSequencia(servico, deviceId, comandosDoImeiNoEfs(imei));
}

async function atualizarATelefonia(servico, deviceId) {
  await rodarEmSequencia(servico, deviceId, TELEFONIA_PARA_ATUALIZAR);
  console.info(`[Spoofer] ✅ IMEI props set + telephony refresh triggered (check *#06# after soft reboot)`);
}

async function gravarIdentificadoresDoAndroid(servico, deviceId, identidade) {
  await rodarEmSequencia(servico, deviceId, [
    `settings put secure android_id ${identidade.androidId}`,
    `settings put secure bluetooth_address ${identidade.bluetoothId}`,
    `settings put secure wifi_ap_ssid ${identidade.wifiSsid}`,
    `settings put secure wifi_ap_bssid ${identidade.wifiBssid}`,
  ]);
}

async function trocarOMacDoWifi(servico, deviceId, mac) {
  console.info(`[Spoofer] Changing live WiFi MAC → ${mac}`);
  await rodarEmSequencia(servico, deviceId, [
    `ip link set wlan0 down 2>/dev/null; ip link set wlan0 address ${mac} 2>/dev/null; ip link set wlan0 up 2>/dev/null; true`,
    `[ -f /efs/wifi/.mac.info ] && printf '%s' '${mac}' > /efs/wifi/.mac.info 2>/dev/null; true`,
  ]);
}

async function trocarOEnderecoDoBluetooth(servico, deviceId, bluetoothId) {
  console.info(`[Spoofer] Setting Bluetooth MAC → ${bluetoothId}`);
  await rodarEmSequencia(servico, deviceId, [
    `printf '[Adapter]\\nAddress = ${bluetoothId}\\n' > /data/misc/bluedroid/bt_config.conf 2>/dev/null; true`,
    `printf '[Adapter]\\nAddress = ${bluetoothId}\\n' > /data/misc/bluedroid/bt_config.bak 2>/dev/null; true`,
    `chown bluetooth:bluetooth /data/misc/bluedroid/bt_config.conf 2>/dev/null; chmod 660 /data/misc/bluedroid/bt_config.conf 2>/dev/null; true`,
  ]);
}

async function atualizarOsBancosDoGoogleEDoSim(servico, deviceId, identidade) {
  const { gaid, gsfIdValue, simSerial, mobileNumber, simOperatorName } = identidade;
  await rodarEmSequencia(servico, deviceId, [
    `sqlite3 /data/data/com.google.android.gms/databases/databasemanager.db "UPDATE main SET value='${gaid}' WHERE key='advertising_id'" 2>/dev/null; true`,
    `sqlite3 /data/data/com.google.android.gsf/databases/gservices.db "UPDATE main SET value='${gsfIdValue}' WHERE name='android_id'" 2>/dev/null; true`,
    `sqlite3 /data/data/com.android.providers.telephony/databases/telephony.db "UPDATE siminfo SET icc_id='${simSerial}', number='${mobileNumber}', display_name='${simOperatorName}'" 2>/dev/null; true`,
  ]);
}

async function gravarIdentidadeNoAparelho(servico, deviceId, identidade) {
  await gravarIdentificadoresDoAndroid(servico, deviceId, identidade);
  await trocarOMacDoWifi(servico, deviceId, identidade.mac);
  await trocarOEnderecoDoBluetooth(servico, deviceId, identidade.bluetoothId);
  await atualizarOsBancosDoGoogleEDoSim(servico, deviceId, identidade);
}

function lembrarOPerfilAplicado(servico, perfil, identidade, sistema) {
  const { serial, imei, androidId, mac } = identidade;
  servico._lastAppliedProfile = {
    model: perfil.model,
    manufacturer: perfil.manufacturer,
    device: perfil.device,
    fingerprint: perfil.fingerprint,
    serial, imei, androidId, mac,
    android_version: sistema.av, security_patch: sistema.patch,
  };
}

async function enviarAConfiguracaoDoSpoof(servico, deviceId, configuracao) {
  const caminhoLocal = path.join(servico.baseDir, 'nova_spoof.json');
  fs.writeFileSync(caminhoLocal, JSON.stringify(configuracao, null, 2));
  await servico.adbRootExec(deviceId, `mkdir -p /data/local/tmp`);
  await servico.adbPush(deviceId, caminhoLocal, '/data/local/tmp/nova_spoof.json');
}

async function reiniciarOZigotoDoPerfilAplicado(servico, deviceId, perfil, android) {
  console.info(`[Spoofer] ✅ Profile applied: ${perfil.name} (Android ${android}) — Triggering crash-safe zygote reboot`);
  await esperar(ESPERA_ANTES_DO_ZIGOTO_EM_MS);
  console.info(`[Spoofer] Issuing zygote restart on ${deviceId}...`);
  await servico.adbRootExec(deviceId, `setprop ctl.restart zygote 2>/dev/null; true`);
  const espera = await esperarOZigotoRodar(servico, deviceId);
  if (espera.pronto) console.info(`[Spoofer] ✅ Zygote is running again after ${espera.segundos}s`);
  else console.warn('[Spoofer] ⚠ Zygote did not report running in 20s — may still be booting');
}

async function avisarNoAparelho(servico, deviceId, perfil, imei) {
  await esperar(ESPERA_ANTES_DO_AVISO_EM_MS);
  const mensagem = `NOVA SPOOF ✓ | ${perfil.name} | IMEI: ${imei}`;
  await rodarEmSequencia(servico, deviceId, [
    `cmd notification post -S bigtext -t 'NOVA Spoof Active' 'NovaSpoofTag' "${mensagem}" 2>/dev/null; true`,
    `log -t NOVA_SPOOF -p i "${mensagem}" 2>/dev/null; true`,
  ]);
  console.info(`[Spoofer] ✅ Mobile confirmation sent: ${mensagem}`);
}

async function gravarOPerfilNoAparelho(servico, deviceId, perfil, identidade) {
  const sistema = await lerSistemaReal(servico, deviceId);
  console.info(`[Spoofer] Applying profile: ${perfil.name} | Preserving real OS: Android ${sistema.av} (SDK ${sistema.sdk}) | Patch: ${sistema.patch}`);
  const propriedades = propriedadesDoPerfil(perfil, identidade, sistema);
  await gravarPropriedades(servico, deviceId, propriedades);
  await injetarOImeiEmTodosOsCaminhos(servico, deviceId, identidade.imei);
  await atualizarATelefonia(servico, deviceId);
  const completa = completarIdentidade(perfil, identidade);
  const configuracao = configuracaoDoSpoof(perfil, sistema, completa);
  await gravarIdentidadeNoAparelho(servico, deviceId, completa);
  const propriedadesDoModulo = [...propriedades, ...propriedadesDaOperadora(perfil, completa)];
  lembrarOPerfilAplicado(servico, perfil, identidade, sistema);
  await instalarModuloMagisk(servico, deviceId, textosDoModuloMagisk(perfil, sistema, propriedadesDoModulo, completa));
  await enviarAConfiguracaoDoSpoof(servico, deviceId, configuracao);
  await servico.adbRootExec(deviceId, `am force-stop com.google.android.gms 2>/dev/null; true`);
  return sistema;
}

function respostaDoPerfilAplicado(perfil, identidade, sistema) {
  const { serial, imei, androidId, mac, gaid, imsi } = identidade;
  return {
    success: true,
    applied: {
      model: perfil.name, fingerprint: perfil.fingerprint,
      serial, imei, androidId, mac, gaid, imsi,
      android_version: sistema.av, security_patch: sistema.patch,
      antiDetection: true,
      deepImeiInjected: true,
      confirmationSent: true,
    },
  };
}

async function aplicarPerfilDeSpoof(servico, deviceId, escolha) {
  try {
    const achado = acharPerfilDoBanco(servico.getSpooferDatabase(), escolha.marca, escolha.modelo);
    if (achado.erro) return { success: false, error: achado.erro };
    const perfil = achado.perfil;
    const identidade = sortearIdentidadeBasica(perfil, escolha.marca, escolha.imeiEscolhido);
    const sistema = await gravarOPerfilNoAparelho(servico, deviceId, perfil, identidade);
    await reiniciarOZigotoDoPerfilAplicado(servico, deviceId, perfil, sistema.av);
    await avisarNoAparelho(servico, deviceId, perfil, identidade.imei);
    return respostaDoPerfilAplicado(perfil, identidade, sistema);
  } catch (err) {
    console.error('[Spoofer] Error applying profile:', err);
    return { success: false, error: err.message };
  }
}

function escolherUmPerfilAoAcaso(banco, marcaPreferida) {
  const marcas = Object.keys(banco.brands);
  if (!marcas.length) return null;
  const marca = marcaPreferida && banco.brands[marcaPreferida] ? marcaPreferida : marcas[Math.floor(Math.random() * marcas.length)];
  const modelos = banco.brands[marca];
  return { marca, perfil: modelos[Math.floor(Math.random() * modelos.length)] };
}

async function gerarPerfilAleatorio(servico, deviceId, marcaPreferida) {
  try {
    const sorteado = escolherUmPerfilAoAcaso(servico.getSpooferDatabase(), marcaPreferida);
    if (!sorteado) return { success: false, error: 'Spoofer database empty.' };
    const { marca, perfil } = sorteado;
    console.info(`[Spoofer] Auto-generating profile: ${marca} — ${perfil.name}`);
    const resultado = await servico.applySpoofProfile(deviceId, marca, perfil.model, null);
    if (resultado.success) resultado.generated = { brand: marca, model: perfil.model, name: perfil.name };
    return resultado;
  } catch (err) {
    console.error('[Spoofer] generateRandomProfile error:', err);
    return { success: false, error: err.message };
  }
}

const ehImeiValido = (imei) => Boolean(imei) && imei.length === TAMANHO_DO_IMEI;

function propriedadesDosDoisImeis(imei1, imei2) {
  return [
    ...PROPRIEDADES_DO_IMEI_DO_SLOT_1.map((nome) => [nome, imei1]),
    ...PROPRIEDADES_DO_IMEI_DO_SLOT_2.map((nome) => [nome, imei2]),
  ];
}

async function regravarOSystemPropDoModulo(servico, deviceId, propriedades) {
  const texto = propriedades.map(([chave, valor]) => `${chave}=${valor}`).join('\n') + '\n';
  const linhas = texto.split('\n').filter(Boolean).map((linha) => `echo '${linha}' >> /data/local/tmp/sp_tmp.prop`);
  await rodarEmSequencia(servico, deviceId, [
    `grep -v '^ril.imei\|^persist.radio.imei\|^vendor.ril.imei\|^ro.ril.oem.imei' ${SYSTEM_PROP_DO_MODULO} > /data/local/tmp/sp_tmp.prop 2>/dev/null; true`,
    linhas.join('; '),
    `cp /data/local/tmp/sp_tmp.prop ${SYSTEM_PROP_DO_MODULO} 2>/dev/null; true`,
  ]);
}

async function aplicarDoisImeis(servico, deviceId, imei1, imei2) {
  try {
    if (!ehImeiValido(imei1)) return { success: false, error: 'IMEI 1 must be exactly 15 digits.' };
    if (!ehImeiValido(imei2)) return { success: false, error: 'IMEI 2 must be exactly 15 digits.' };
    console.info(`[Spoofer] Applying Dual IMEI: SIM1=${imei1} SIM2=${imei2} on ${deviceId}`);
    const propriedades = propriedadesDosDoisImeis(imei1, imei2);
    await gravarPropriedades(servico, deviceId, propriedades);
    await regravarOSystemPropDoModulo(servico, deviceId, propriedades);
    console.info(`[Spoofer] ✅ Dual IMEI applied. Triggering soft reboot...`);
    setTimeout(() => servico.rebootDevice(deviceId, 'soft'), ESPERA_ANTES_DO_REINICIO_DO_IMEI_DUPLO_EM_MS);
    return { success: true, imei1, imei2 };
  } catch (err) {
    console.error('[Spoofer] applyDualIMEI error:', err);
    return { success: false, error: err.message };
  }
}

module.exports = { aplicarPerfilDeSpoof, gerarPerfilAleatorio, aplicarDoisImeis };
