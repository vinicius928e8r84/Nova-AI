'use strict';
const fs = require('fs');
const path = require('path');

const PASTA_LOCAL_DO_MODULO = 'nova_magisk_module';
const PASTA_TEMPORARIA_NO_APARELHO = '/data/local/tmp/nova_magisk_module';
const PASTA_DO_MODULO_NO_APARELHO = '/data/adb/modules/nova_spoof';
const ARQUIVOS_DO_MODULO = [
  { nome: 'module.prop', chave: 'moduleProp', permissao: 644 },
  { nome: 'system.prop', chave: 'systemProp', permissao: 644 },
  { nome: 'service.sh', chave: 'serviceSh', permissao: 755 },
];

function textoDoModuleProp(perfil, sistema) {
  return [
    `id=nova_spoof`,
    `name=Nova Identity Spoof`,
    `version=v${Date.now()}`,
    `versionCode=${Date.now()}`,
    `author=Nova`,
    `description=Persistent device identity: ${perfil.name} (Android ${sistema.av})`
  ].join('\n');
}

const textoDoSystemProp = (props) => props.map(([chave, valor]) => `${chave}=${valor}`).join('\n') + '\n';

function trechoDoServiceShDoImeiEDaRede(identidade) {
  const { imei, androidId, mac, wifiBssid, wifiSsid, bluetoothId } = identidade;
  return `#!/system/bin/sh
# Nova Identity Spoof — 15-Step Deep Spoof (Boot Service)
# Runs at every boot AFTER Zygote starts — applies to all Java apps

# ── Wait for system to be fully booted before applying ──
SYS_BOOT=$(getprop sys.boot_completed)
if [ "$SYS_BOOT" != "1" ]; then
  sleep 5
fi

# Step 1-6: Model/Brand/Android already in system.prop (pre-Zygote)

# Step 7-8: IMEI — persistent props (ALL known paths, NO ril-daemon restart)
# This ensures *#06# reads spoofed IMEI after zygote restart
for p in ril.imei ril.imei1 ril.imei2 persist.radio.imei persist.radio.imei1 vendor.ril.imei vendor.ril.imei1 ro.ril.oem.imei ril.gsm.imei; do
  resetprop -p $p ${imei} 2>/dev/null
  resetprop $p ${imei} 2>/dev/null
done

# Samsung EFS (full reboot IMEI)
[ -d /efs/imei ] && printf '%s' '${imei}' > /efs/imei/nv_data.bin 2>/dev/null
[ -f /efs/.nv_imei ] && printf '%s' '${imei}' > /efs/.nv_imei 2>/dev/null
sync 2>/dev/null

# Trigger safe telephony refresh to make *#06# show new IMEI
am broadcast -a android.intent.action.SERVICE_STATE 2>/dev/null
am broadcast -a android.telephony.action.SUBSCRIPTION_CARRIER_IDENTITY_CHANGED 2>/dev/null

# Step 9: Secure Settings
settings put secure android_id ${androidId} 2>/dev/null

# Step 10: WiFi MAC
ip link set wlan0 down 2>/dev/null
ip link set wlan0 address ${mac} 2>/dev/null
ip link set wlan0 up 2>/dev/null
[ -f /efs/wifi/.mac.info ] && printf '%s' '${mac}' > /efs/wifi/.mac.info 2>/dev/null
settings put secure wifi_ap_bssid ${wifiBssid} 2>/dev/null
settings put secure wifi_ap_ssid ${wifiSsid} 2>/dev/null

# Step 11: Bluetooth MAC
printf '[Adapter]\nAddress = ${bluetoothId}\n' > /data/misc/bluedroid/bt_config.conf 2>/dev/null
printf '[Adapter]\nAddress = ${bluetoothId}\n' > /data/misc/bluedroid/bt_config.bak 2>/dev/null
chown bluetooth:bluetooth /data/misc/bluedroid/bt_config.conf 2>/dev/null
chmod 660 /data/misc/bluedroid/bt_config.conf 2>/dev/null
settings put secure bluetooth_address ${bluetoothId} 2>/dev/null

`;
}

function trechoDoServiceShDaOperadoraEDaConfirmacao(perfil, identidade) {
  const { gaid, gsfIdValue, simSerial, mobileNumber, simOperatorName, mcc, mnc, simCountryIso } = identidade;
  return `# Step 12: SIM Carrier (matched to ${perfil.manufacturer})
resetprop gsm.sim.operator.alpha '${simOperatorName}' 2>/dev/null
resetprop gsm.operator.alpha '${simOperatorName}' 2>/dev/null
resetprop gsm.sim.operator.numeric '${mcc}${mnc}' 2>/dev/null
resetprop gsm.operator.numeric '${mcc}${mnc}' 2>/dev/null
resetprop gsm.sim.operator.iso-country '${simCountryIso}' 2>/dev/null

# Step 13: GMS Advertising ID
sqlite3 /data/data/com.google.android.gms/databases/databasemanager.db \
  "UPDATE main SET value='${gaid}' WHERE key='advertising_id'" 2>/dev/null

# Step 14: GSF / Play Store ID
sqlite3 /data/data/com.google.android.gsf/databases/gservices.db \
  "UPDATE main SET value='${gsfIdValue}' WHERE name='android_id'" 2>/dev/null

# Step 15: Telephony DB (SIM info)
sqlite3 /data/data/com.android.providers.telephony/databases/telephony.db \
  "UPDATE siminfo SET icc_id='${simSerial}', number='${mobileNumber}', display_name='${simOperatorName}'" 2>/dev/null

# Anti-detection flags
resetprop ro.debuggable 0 2>/dev/null
resetprop ro.secure 1 2>/dev/null
resetprop ro.adb.secure 1 2>/dev/null
resetprop ro.boot.verifiedbootstate green 2>/dev/null
resetprop ro.boot.flash.locked 1 2>/dev/null
resetprop sys.oem_unlock_allowed 0 2>/dev/null

# Flush GMS cache
am force-stop com.google.android.gms 2>/dev/null
stop traced 2>/dev/null

# ── NOVA CONFIRMATION: Show live toast on mobile screen ──
# Visible confirmation that spoof is active — user can see it on phone/Scrcpy
MODEL_NOW=\$(getprop ro.product.model)
IMEI_NOW=\$(getprop ril.imei)
am broadcast -a android.intent.action.BOOT_COMPLETED 2>/dev/null
# Toast via ADB notification (visible in Scrcpy)
cmd notification post -S bigtext -t 'NOVA Spoof Active' 'NovaSpoofTag' \"Model: $MODEL_NOW | IMEI: $IMEI_NOW\" 2>/dev/null

exit 0
`;
}

const textoDoServiceSh = (perfil, identidade) => trechoDoServiceShDoImeiEDaRede(identidade) + trechoDoServiceShDaOperadoraEDaConfirmacao(perfil, identidade);

function textosDoModuloMagisk(perfil, sistema, props, identidade) {
  const moduleProp = textoDoModuleProp(perfil, sistema);
  const systemProp = textoDoSystemProp(props);
  const serviceSh = textoDoServiceSh(perfil, identidade);
  return { moduleProp, systemProp, serviceSh };
}

function gravarModuloLocal(servico, textos) {
  const pasta = path.join(servico.baseDir, PASTA_LOCAL_DO_MODULO);
  fs.mkdirSync(pasta, { recursive: true });
  for (const arquivo of ARQUIVOS_DO_MODULO) fs.writeFileSync(path.join(pasta, arquivo.nome), textos[arquivo.chave], 'utf8');
  return pasta;
}

async function enviarArquivosDoModulo(servico, deviceId, pastaLocal) {
  await servico.adbRootExec(deviceId, `mkdir -p ${PASTA_TEMPORARIA_NO_APARELHO}`);
  for (const arquivo of ARQUIVOS_DO_MODULO) {
    await servico.adbPush(deviceId, path.join(pastaLocal, arquivo.nome), `${PASTA_TEMPORARIA_NO_APARELHO}/${arquivo.nome}`);
  }
}

async function copiarParaAPastaDoModulo(servico, deviceId) {
  await servico.adbRootExec(deviceId, `mkdir -p ${PASTA_DO_MODULO_NO_APARELHO}`);
  for (const arquivo of ARQUIVOS_DO_MODULO) {
    await servico.adbRootExec(deviceId, `cp ${PASTA_TEMPORARIA_NO_APARELHO}/${arquivo.nome} ${PASTA_DO_MODULO_NO_APARELHO}/${arquivo.nome}`);
  }
  await servico.adbRootExec(deviceId, `rm -rf ${PASTA_TEMPORARIA_NO_APARELHO}`);
}

async function ajustarDonoEPermissoesDoModulo(servico, deviceId) {
  await servico.adbRootExec(deviceId, `chown -R root:root ${PASTA_DO_MODULO_NO_APARELHO}`);
  await servico.adbRootExec(deviceId, `chmod 755 ${PASTA_DO_MODULO_NO_APARELHO}`);
  for (const arquivo of ARQUIVOS_DO_MODULO) {
    await servico.adbRootExec(deviceId, `chmod ${arquivo.permissao} ${PASTA_DO_MODULO_NO_APARELHO}/${arquivo.nome}`);
  }
  await servico.adbRootExec(deviceId, `rm -f ${PASTA_DO_MODULO_NO_APARELHO}/skip ${PASTA_DO_MODULO_NO_APARELHO}/disable 2>/dev/null; true`);
}

async function instalarModuloMagisk(servico, deviceId, textos) {
  const pastaLocal = gravarModuloLocal(servico, textos);
  await enviarArquivosDoModulo(servico, deviceId, pastaLocal);
  await copiarParaAPastaDoModulo(servico, deviceId);
  await ajustarDonoEPermissoesDoModulo(servico, deviceId);
  console.info(`[Spoofer] ✅ Magisk module installed: ${PASTA_DO_MODULO_NO_APARELHO}/`);
}

module.exports = { textosDoModuloMagisk, instalarModuloMagisk };
