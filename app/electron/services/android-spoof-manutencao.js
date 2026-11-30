'use strict';
const { exec } = require('child_process');

const VOLTAS_DA_ESPERA_DO_ZIGOTO = 20;
const ESPERA_POR_VOLTA_EM_MS = 1000;
const ESPERA_DEPOIS_DO_ZIGOTO_EM_MS = 2000;
const LIMITE_DA_LEITURA_DO_GSF_EM_MS = 8000;
const ERRO_SEM_ROOT_NO_GSF = 'Could not read GSF ID. Make sure device is rooted.';
const RESTAURAR_ZIGOTO = 'setprop ctl.restart zygote 2>/dev/null; true';
const PROPRIEDADE_DO_ZIGOTO = 'getprop init.svc.zygote';
const MENSAGEM_DE_RESTAURACAO = 'Reiniciando dispositivo para restaurar a identidade real...';

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function consultarOZigoto(servico, deviceId) {
  const resposta = await servico.adbRootExec(deviceId, PROPRIEDADE_DO_ZIGOTO).catch(() => ({ output: '' }));
  return (resposta.output || '').trim();
}

async function esperarOZigotoRodar(servico, deviceId) {
  let estado = '';
  for (let volta = 1; volta <= VOLTAS_DA_ESPERA_DO_ZIGOTO; volta++) {
    await esperar(ESPERA_POR_VOLTA_EM_MS);
    estado = await consultarOZigoto(servico, deviceId);
    if (estado === 'running') return { pronto: true, estado, segundos: volta };
  }
  return { pronto: false, estado, segundos: VOLTAS_DA_ESPERA_DO_ZIGOTO };
}

async function reiniciarSoOZigoto(servico, deviceId) {
  console.info(`[Spoofer] Zygote-only soft reboot on ${deviceId}`);
  await servico.adbRootExec(deviceId, RESTAURAR_ZIGOTO);
  const espera = await esperarOZigotoRodar(servico, deviceId);
  if (espera.pronto) console.info(`[Spoofer] ✅ Zygote running after ${espera.segundos}s — mouse control OK`);
  await esperar(ESPERA_DEPOIS_DO_ZIGOTO_EM_MS);
  return { success: true, mode: 'soft-zygote', zygoteState: espera.estado };
}

async function reiniciarOCelular(servico, deviceId, modo) {
  try {
    if (modo === 'hard') {
      await servico.adbRootExec(deviceId, 'reboot');
      return { success: true, mode: 'hard' };
    }
    return await reiniciarSoOZigoto(servico, deviceId);
  } catch (err) {
    console.error('[Spoofer] rebootDevice error:', err);
    return { success: false, error: err.message };
  }
}

async function desfazerOSpoof(servico, deviceId) {
  try {
    await servico.stopFakeGPS(deviceId);
    await servico.adbRootExec(deviceId, `rm -f /data/local/tmp/nova_spoof.json 2>/dev/null; true`);
    await servico.adbRootExec(deviceId, `rm -f /data/local/tmp/nova_gps_loop.sh 2>/dev/null; true`);
    await servico.adbRootExec(deviceId, `rm -rf /data/adb/modules/nova_spoof 2>/dev/null; true`);
    await servico.rebootDevice(deviceId, 'hard');
    return { success: true, message: MENSAGEM_DE_RESTAURACAO };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

const hexaDoNumero = (texto) => BigInt(texto).toString(16).toUpperCase();

function lerIdDaConsultaAoProvedor(saida) {
  const achado = saida.match(/value=([a-f0-9A-F]+)/i) || saida.match(/value=(\d+)/);
  if (!achado) return { success: false, error: 'GSF ID not found: ' + saida.slice(0, 100) };
  const raw = achado[1];
  const gsfId = /^\d+$/.test(raw) ? hexaDoNumero(raw) : raw.toUpperCase();
  return { success: true, gsfId, raw };
}

function lerIdDaConsultaAoBanco(saida) {
  const raw = saida.trim();
  const gsfId = isNaN(raw) ? raw : hexaDoNumero(raw);
  return { success: true, gsfId, raw };
}

function consultarOBancoDoGsf(servico, deviceId, resolve) {
  const comando = `"${servico.adbPath}" -s ${deviceId} shell sqlite3 /data/data/com.google.android.gsf/databases/gservices.db "select value from main where name = 'android_id'"`;
  exec(comando, { timeout: LIMITE_DA_LEITURA_DO_GSF_EM_MS }, (erro, saida) => {
    resolve(erro ? { success: false, error: ERRO_SEM_ROOT_NO_GSF } : lerIdDaConsultaAoBanco(saida));
  });
}

function lerIdDoGsf(servico, deviceId) {
  return new Promise((resolve) => {
    const comando = `"${servico.adbPath}" -s ${deviceId} shell content query --uri content://com.google.android.gsf.gservices/prefix --projection value: --where "name='android_id'"`;
    exec(comando, { timeout: LIMITE_DA_LEITURA_DO_GSF_EM_MS }, (erro, saida) => {
      if (erro) consultarOBancoDoGsf(servico, deviceId, resolve);
      else resolve(lerIdDaConsultaAoProvedor(saida));
    });
  });
}

const LEITURAS_DO_PERFIL = [
  ['modelo', 'getprop ro.product.model'],
  ['fabricante', 'getprop ro.product.manufacturer'],
  ['impressaoDigital', 'getprop ro.build.fingerprint'],
  ['serial', 'getprop ro.serialno'],
  ['imei1', 'getprop ril.imei'],
  ['imei2', 'getprop ril.imei2'],
  ['androidId', 'settings get secure android_id'],
  ['mac', 'cat /sys/class/net/wlan0/address 2>/dev/null || getprop ro.boot.wifi.mac'],
  ['versaoDoAndroid', 'getprop ro.build.version.release'],
  ['patch', 'getprop ro.build.version.security_patch'],
  ['depuravel', 'getprop ro.debuggable'],
  ['seguro', 'getprop ro.secure'],
  ['tipoDaBuild', 'getprop ro.build.type'],
  ['bootVerificado', 'getprop ro.boot.verifiedbootstate'],
];

async function lerPerfilDoAparelho(servico, deviceId) {
  const leituras = await Promise.all(LEITURAS_DO_PERFIL.map(async ([, comando]) => {
    const resposta = await servico.adbRootExec(deviceId, comando);
    return (resposta.output || '').trim();
  }));
  return Object.fromEntries(LEITURAS_DO_PERFIL.map(([campo], posicao) => [campo, leituras[posicao]]));
}

const igualAoAplicado = (aplicado, vivo) => !aplicado || vivo === aplicado;
const igualSemMaiusculas = (aplicado, vivo) => !aplicado || vivo.toLowerCase() === aplicado.toLowerCase();

function linhaDaConferencia(campo, esperado, vivo, ok) {
  return { field: campo, expected: esperado, live: vivo, ok };
}

function linhaDoAplicado(campo, aplicado, vivo, confere = igualAoAplicado) {
  return linhaDaConferencia(campo, aplicado || '—', vivo, confere(aplicado, vivo));
}

function conferirComOAplicado(vivo, aplicado) {
  return [
    linhaDoAplicado('Model', aplicado.model, vivo.modelo),
    linhaDoAplicado('Manufacturer', aplicado.manufacturer, vivo.fabricante, igualSemMaiusculas),
    linhaDoAplicado('Serial', aplicado.serial, vivo.serial),
    linhaDoAplicado('IMEI (SIM 1)', aplicado.imei, vivo.imei1),
    linhaDaConferencia('IMEI (SIM 2)', '(any)', vivo.imei2, true),
    linhaDoAplicado('Android ID', aplicado.androidId, vivo.androidId),
    linhaDaConferencia('Android Version', aplicado.android_version || '—', vivo.versaoDoAndroid, true),
    linhaDaConferencia('Security Patch', aplicado.security_patch || '—', vivo.patch, true),
  ];
}

function conferirSeguranca(vivo) {
  return [
    linhaDaConferencia('ro.debuggable', '0', vivo.depuravel, vivo.depuravel === '0'),
    linhaDaConferencia('ro.secure', '1', vivo.seguro, vivo.seguro === '1'),
    linhaDaConferencia('Build Type', 'user', vivo.tipoDaBuild, vivo.tipoDaBuild === 'user'),
    linhaDaConferencia('Verified Boot', 'green', vivo.bootVerificado, vivo.bootVerificado === 'green'),
  ];
}

async function conferirOPerfilAplicado(servico, deviceId) {
  try {
    console.info(`[Spoofer] Verifying applied identity on ${deviceId}...`);
    const vivo = await lerPerfilDoAparelho(servico, deviceId);
    const results = [...conferirComOAplicado(vivo, servico._lastAppliedProfile || {}), ...conferirSeguranca(vivo)];
    const passCount = results.filter((linha) => linha.ok).length;
    const total = results.length;
    console.info(`[Spoofer] Verification: ${passCount}/${total} checks passed`);
    return { success: true, results, passCount, total };
  } catch (err) {
    console.error('[Spoofer] verifyAppliedProfile error:', err);
    return { success: false, error: err.message };
  }
}

module.exports = { esperar, esperarOZigotoRodar, reiniciarOCelular, desfazerOSpoof, lerIdDoGsf, conferirOPerfilAplicado };
