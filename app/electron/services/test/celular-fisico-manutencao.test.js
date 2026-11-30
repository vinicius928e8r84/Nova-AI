'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { registro, saida, novoServico, comEsperasRegistradas, respostasDoAparelho, aplicarComSorteFixa, comAdbQueFalhaEm } = require('./celular-fisico-spoof.palco');
const { limparOPalco } = require('./celular-fisico-camera.palco');

test.after(limparOPalco);

const root = (comando) => `ADB -s R5 shell su -c "${comando}"`;
const ZIGOTO = root('getprop init.svc.zygote');

async function executar(servico, fn, aparelho = () => ({})) {
  registro.limpar(aparelho);
  saida.limpar();
  const { resposta, esperas } = await comEsperasRegistradas(fn);
  return { resposta, esperas, comandos: [...registro.comandos], informacao: [...saida.informacao], avisos: [...saida.avisos], erros: [...saida.erros] };
}

test('rebootDevice duro manda só o reboot e responde sem esperar', async () => {
  const servico = novoServico();
  const cena = await executar(servico, () => servico.rebootDevice('R5', 'hard'));
  assert.deepStrictEqual(cena.comandos, [root('reboot')]);
  assert.deepStrictEqual(cena.resposta, { success: true, mode: 'hard' });
  assert.deepStrictEqual(cena.esperas, []);
  assert.deepStrictEqual(cena.informacao, []);
});

test('rebootDevice suave reinicia o zigoto, espera 1 s por consulta até ele rodar e mais 2 s', async () => {
  const servico = novoServico();
  const cena = await executar(servico, () => servico.rebootDevice('R5'), respostasDoAparelho({}, 2));
  assert.deepStrictEqual(cena.comandos, [root('setprop ctl.restart zygote 2>/dev/null; true'), ZIGOTO, ZIGOTO]);
  assert.deepStrictEqual(cena.resposta, { success: true, mode: 'soft-zygote', zygoteState: 'running' });
  assert.deepStrictEqual(cena.esperas, [1000, 1000, 2000]);
  assert.deepStrictEqual(cena.informacao, ['[Spoofer] Zygote-only soft reboot on R5', '[Spoofer] ✅ Zygote running after 2s — mouse control OK']);
});

test('rebootDevice suave desiste depois de 20 consultas e devolve o último estado do zigoto', async () => {
  const servico = novoServico();
  const cena = await executar(servico, () => servico.rebootDevice('R5', 'soft'), respostasDoAparelho({}, 99));
  assert.strictEqual(cena.comandos.filter((comando) => comando === ZIGOTO).length, 20);
  assert.deepStrictEqual(cena.resposta, { success: true, mode: 'soft-zygote', zygoteState: 'restarting' });
  assert.deepStrictEqual(cena.esperas, [...Array(20).fill(1000), 2000]);
  assert.deepStrictEqual(cena.informacao, ['[Spoofer] Zygote-only soft reboot on R5']);
});

test('rebootDevice suave trata consulta do zigoto que falha como estado vazio', async () => {
  const servico = novoServico();
  const original = servico.adbRootExec.bind(servico);
  servico.adbRootExec = (deviceId, comando) => (comando.startsWith('getprop') ? Promise.reject(new Error('sem adb')) : original(deviceId, comando));
  const cena = await executar(servico, () => servico.rebootDevice('R5', 'soft'));
  assert.deepStrictEqual(cena.resposta, { success: true, mode: 'soft-zygote', zygoteState: '' });
  assert.strictEqual(cena.esperas.length, 21);
});

test('rebootDevice devolve o erro e o registra quando o adb levanta', async () => {
  for (const modo of ['hard', 'soft']) {
    const servico = novoServico();
    const cena = await executar(servico, () => comAdbQueFalhaEm(servico, '', () => servico.rebootDevice('R5', modo)));
    assert.deepStrictEqual(cena.resposta, { success: false, error: 'adb caiu' });
    assert.strictEqual(cena.erros.length, 1);
    assert.ok(cena.erros[0].startsWith('[Spoofer] rebootDevice error: Error: adb caiu'));
  }
});

test('resetSpoof apaga o spoof, o laço de GPS e o módulo Magisk, e reinicia o aparelho por inteiro', async () => {
  const servico = novoServico();
  const cena = await executar(servico, () => servico.resetSpoof('R5'));
  assert.deepStrictEqual(cena.resposta, { success: true, message: 'Reiniciando dispositivo para restaurar a identidade real...' });
  const primeiroDoReset = cena.comandos.indexOf(root('rm -f /data/local/tmp/nova_spoof.json 2>/dev/null; true'));
  assert.ok(primeiroDoReset > 0);
  assert.ok(cena.comandos[0].includes('nova_gps_loop'));
  assert.deepStrictEqual(cena.comandos.slice(primeiroDoReset), [
    root('rm -f /data/local/tmp/nova_spoof.json 2>/dev/null; true'),
    root('rm -f /data/local/tmp/nova_gps_loop.sh 2>/dev/null; true'),
    root('rm -rf /data/adb/modules/nova_spoof 2>/dev/null; true'),
    root('reboot'),
  ]);
  assert.deepStrictEqual(cena.esperas, []);
});

test('resetSpoof devolve o erro sem registrá-lo quando a parada do GPS levanta, e segue com sucesso quando só o reboot falha', async () => {
  const servico = novoServico();
  const semGps = await executar(servico, () => comAdbQueFalhaEm(servico, 'nova_gps_loop', () => servico.resetSpoof('R5')));
  assert.deepStrictEqual(semGps.resposta, { success: false, error: 'adb caiu' });
  assert.deepStrictEqual(semGps.erros, []);
  const outro = novoServico();
  const semReboot = await executar(outro, () => comAdbQueFalhaEm(outro, 'reboot', () => outro.resetSpoof('R5')));
  assert.strictEqual(semReboot.resposta.success, true);
  assert.strictEqual(semReboot.erros.length, 1);
  assert.ok(semReboot.erros[0].startsWith('[Spoofer] rebootDevice error:'));
});

const CONSULTA_DO_GSF = 'ADB -s R5 shell content query --uri content://com.google.android.gsf.gservices/prefix --projection value: --where "name=\'android_id\'"';
const CONSULTA_NO_BANCO = 'ADB -s R5 shell sqlite3 /data/data/com.google.android.gsf/databases/gservices.db "select value from main where name = \'android_id\'"';

async function lerGsf(respostas) {
  const servico = novoServico();
  const cena = await executar(servico, () => servico.getGSFAndroidId('R5'), (comando) => respostas[comando] || {});
  return { resposta: cena.resposta, comandos: cena.comandos, tempos: [...registro.tempos] };
}

test('getGSFAndroidId lê o id pela consulta ao provedor, em hexa maiúsculo, com limite de 8 s', async () => {
  const hexa = await lerGsf({ [CONSULTA_DO_GSF]: { stdout: 'Row: 0 name=android_id, value=3a9f1b2c4d5e6f70\n' } });
  assert.deepStrictEqual(hexa.resposta, { success: true, gsfId: '3A9F1B2C4D5E6F70', raw: '3a9f1b2c4d5e6f70' });
  assert.deepStrictEqual(hexa.comandos, [CONSULTA_DO_GSF]);
  assert.deepStrictEqual(hexa.tempos, [8000]);
  const decimal = await lerGsf({ [CONSULTA_DO_GSF]: { stdout: 'Row: 0 value=1234567890123456789' } });
  assert.deepStrictEqual(decimal.resposta, { success: true, gsfId: '112210F47DE98115', raw: '1234567890123456789' });
});

test('getGSFAndroidId sem valor na consulta devolve o começo da saída (100 caracteres) como erro', async () => {
  const curta = await lerGsf({ [CONSULTA_DO_GSF]: { stdout: 'No result found.\n' } });
  assert.deepStrictEqual(curta.resposta, { success: false, error: 'GSF ID not found: No result found.\n' });
  const comprida = await lerGsf({ [CONSULTA_DO_GSF]: { stdout: 'x'.repeat(150) } });
  assert.strictEqual(comprida.resposta.error, `GSF ID not found: ${'x'.repeat(100)}`);
});

test('getGSFAndroidId cai no banco do GSF quando a consulta falha e converte só o que é número', async () => {
  const falha = { erro: 'sem provedor' };
  const numero = await lerGsf({ [CONSULTA_DO_GSF]: falha, [CONSULTA_NO_BANCO]: { stdout: ' 1234567890123456789\n' } });
  assert.deepStrictEqual(numero.resposta, { success: true, gsfId: '112210F47DE98115', raw: '1234567890123456789' });
  assert.deepStrictEqual(numero.comandos, [CONSULTA_DO_GSF, CONSULTA_NO_BANCO]);
  assert.deepStrictEqual(numero.tempos, [8000, 8000]);
  const texto = await lerGsf({ [CONSULTA_DO_GSF]: falha, [CONSULTA_NO_BANCO]: { stdout: 'abc12\n' } });
  assert.deepStrictEqual(texto.resposta, { success: true, gsfId: 'abc12', raw: 'abc12' });
  const vazio = await lerGsf({ [CONSULTA_DO_GSF]: falha, [CONSULTA_NO_BANCO]: { stdout: '' } });
  assert.deepStrictEqual(vazio.resposta, { success: true, gsfId: '0', raw: '' });
});

test('getGSFAndroidId sem as duas consultas pede root', async () => {
  const falha = { erro: 'falhou' };
  const { resposta } = await lerGsf({ [CONSULTA_DO_GSF]: falha, [CONSULTA_NO_BANCO]: falha });
  assert.deepStrictEqual(resposta, { success: false, error: 'Could not read GSF ID. Make sure device is rooted.' });
});

const LEITURAS_DA_CONFERENCIA = [
  'getprop ro.product.model', 'getprop ro.product.manufacturer', 'getprop ro.build.fingerprint', 'getprop ro.serialno', 'getprop ril.imei', 'getprop ril.imei2',
  'settings get secure android_id', 'cat /sys/class/net/wlan0/address 2>/dev/null || getprop ro.boot.wifi.mac', 'getprop ro.build.version.release',
  'getprop ro.build.version.security_patch', 'getprop ro.debuggable', 'getprop ro.secure', 'getprop ro.build.type', 'getprop ro.boot.verifiedbootstate',
];

test('verifyAppliedProfile sem perfil aplicado lê as 14 propriedades em ordem e só cobra as quatro de segurança', async () => {
  const servico = novoServico();
  const cena = await executar(servico, () => servico.verifyAppliedProfile('R5'), respostasDoAparelho({ 'getprop ro.product.model': 'Pixel\n', 'getprop ro.secure': '1\n', 'getprop ro.debuggable': '1\n' }));
  assert.deepStrictEqual(cena.comandos, LEITURAS_DA_CONFERENCIA.map(root));
  assert.deepStrictEqual(cena.resposta, {
    success: true,
    passCount: 9,
    total: 12,
    results: [
      { field: 'Model', expected: '—', live: 'Pixel', ok: true },
      { field: 'Manufacturer', expected: '—', live: '', ok: true },
      { field: 'Serial', expected: '—', live: '', ok: true },
      { field: 'IMEI (SIM 1)', expected: '—', live: '', ok: true },
      { field: 'IMEI (SIM 2)', expected: '(any)', live: '', ok: true },
      { field: 'Android ID', expected: '—', live: '', ok: true },
      { field: 'Android Version', expected: '—', live: '', ok: true },
      { field: 'Security Patch', expected: '—', live: '', ok: true },
      { field: 'ro.debuggable', expected: '0', live: '1', ok: false },
      { field: 'ro.secure', expected: '1', live: '1', ok: true },
      { field: 'Build Type', expected: 'user', live: '', ok: false },
      { field: 'Verified Boot', expected: 'green', live: '', ok: false },
    ],
  });
  assert.deepStrictEqual(cena.informacao, ['[Spoofer] Verifying applied identity on R5...', '[Spoofer] Verification: 9/12 checks passed']);
});

test('verifyAppliedProfile depois de aplicar compara com o que foi aplicado, ignorando maiúsculas só no fabricante', async () => {
  const servico = novoServico();
  const { resposta: aplicada } = await aplicarComSorteFixa(servico, respostasDoAparelho({ 'getprop ro.build.version.release': '13\n' }));
  const { applied } = aplicada;
  const aparelho = respostasDoAparelho({
    'getprop ro.product.model': 'SM-OUTRO\n',
    'getprop ro.product.manufacturer': 'SAMSUNG\n',
    'getprop ro.serialno': `${applied.serial}\n`,
    'getprop ril.imei': `${applied.imei}\n`,
    'settings get secure android_id': 'errado\n',
    'getprop ro.build.version.release': '99\n',
    'getprop ro.debuggable': '0\n',
    'getprop ro.secure': '1\n',
    'getprop ro.build.type': 'user\n',
    'getprop ro.boot.verifiedbootstate': 'orange\n',
  });
  const cena = await executar(servico, () => servico.verifyAppliedProfile('R5'), aparelho);
  const { results, passCount } = cena.resposta;
  assert.strictEqual(passCount, 9);
  assert.deepStrictEqual(results.filter((linha) => !linha.ok).map((linha) => linha.field), ['Model', 'Android ID', 'Verified Boot']);
  assert.deepStrictEqual(results[0], { field: 'Model', expected: 'SM-S928B', live: 'SM-OUTRO', ok: false });
  assert.deepStrictEqual(results[1], { field: 'Manufacturer', expected: 'samsung', live: 'SAMSUNG', ok: true });
  assert.deepStrictEqual(results[6], { field: 'Android Version', expected: '13', live: '99', ok: true });
  assert.deepStrictEqual(results[7], { field: 'Security Patch', expected: '2021-05-05', live: '', ok: true });
});

test('verifyAppliedProfile devolve o erro e o registra quando o adb levanta', async () => {
  const servico = novoServico();
  const cena = await executar(servico, () => comAdbQueFalhaEm(servico, 'ro.secure', () => servico.verifyAppliedProfile('R5')));
  assert.deepStrictEqual(cena.resposta, { success: false, error: 'adb caiu' });
  assert.strictEqual(cena.erros.length, 1);
  assert.ok(cena.erros[0].startsWith('[Spoofer] verifyAppliedProfile error: Error: adb caiu'));
});
