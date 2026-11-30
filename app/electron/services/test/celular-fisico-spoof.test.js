'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { registro, saida, novoServico, comEsperasRegistradas, comSorteFixa, respostasDoAparelho, sistemaReal, aplicarComSorteFixa, comAdbQueFalhaEm } = require('./celular-fisico-spoof.palco');
const { limparOPalco } = require('./celular-fisico-camera.palco');

test.after(limparOPalco);

const root = (comando) => `ADB -s R5 shell su -c "${comando}"`;

test('applySpoofProfile mantém o Android real do aparelho (versão, SDK, patch, incremental e build) e tira os espaços da leitura', async () => {
  const cena = await aplicarComSorteFixa(novoServico(), respostasDoAparelho(sistemaReal));
  assert.strictEqual(cena.resposta.applied.android_version, '14');
  assert.strictEqual(cena.resposta.applied.security_patch, '2024-05-05');
  assert.deepStrictEqual(cena.comandos.slice(0, 5), [
    root('getprop ro.build.version.release'),
    root('getprop ro.build.version.sdk'),
    root('getprop ro.build.version.security_patch'),
    root('getprop ro.build.version.incremental'),
    root('getprop ro.build.id'),
  ]);
  const comandosDePropriedade = cena.comandos.filter((comando) => /resetprop "ro\.build\.(version\.(release|sdk|security_patch|incremental)|id)" /.test(comando));
  assert.ok(comandosDePropriedade.some((comando) => comando.includes('"ro.build.version.security_patch" "2024-05-05"')));
  assert.ok(comandosDePropriedade.some((comando) => comando.includes('"ro.build.version.sdk" "34"')));
  assert.ok(comandosDePropriedade.some((comando) => comando.includes('"ro.build.version.incremental" "E1234"')));
  assert.ok(comandosDePropriedade.some((comando) => comando.includes('"ro.build.id" "UP1A.231005.007"')));
});

test('applySpoofProfile registra o Android real e o perfil na primeira linha do log', async () => {
  const cena = await aplicarComSorteFixa(novoServico(), respostasDoAparelho(sistemaReal));
  assert.ok(saida.informacao.includes('[Spoofer] Applying profile: Galaxy S24 Ultra | Preserving real OS: Android 14 (SDK 34) | Patch: 2024-05-05'));
  assert.strictEqual(cena.resposta.success, true);
});

test('applySpoofProfile sem resposta do aparelho usa Android 11, SDK 30 e o patch e a build de 2021', async () => {
  const cena = await aplicarComSorteFixa(novoServico(), () => ({ stdout: '' }));
  assert.strictEqual(cena.resposta.applied.android_version, '11');
  assert.strictEqual(cena.resposta.applied.security_patch, '2021-05-05');
  assert.ok(saida.informacao.includes('[Spoofer] Applying profile: Galaxy S24 Ultra | Preserving real OS: Android 11 (SDK 30) | Patch: 2021-05-05'));
  const incremental = cena.comandos.find((comando) => comando.includes('resetprop "ro.build.version.incremental"'));
  assert.ok(incremental.includes('"RQ2A.210505.003"'));
});

test('applySpoofProfile espera 20 voltas de 1 s se o zigoto não sobe, avisa e segue até o aviso na tela', async () => {
  const cena = await aplicarComSorteFixa(novoServico(), respostasDoAparelho({}, 99));
  assert.deepStrictEqual(cena.esperas, [1500, ...Array(20).fill(1000), 3000]);
  assert.deepStrictEqual(saida.avisos, ['[Spoofer] ⚠ Zygote did not report running in 20s — may still be booting']);
  assert.ok(!saida.informacao.some((linha) => linha.includes('Zygote is running again')));
  assert.strictEqual(cena.resposta.success, true);
  assert.ok(cena.comandos[cena.comandos.length - 1].includes('log -t NOVA_SPOOF -p i'));
});

test('applySpoofProfile manda o aviso à tela e ao log do aparelho depois da espera, com o nome do perfil e o IMEI', async () => {
  const cena = await aplicarComSorteFixa(novoServico(), respostasDoAparelho({}));
  const { imei } = cena.resposta.applied;
  const mensagem = `NOVA SPOOF ✓ | Galaxy S24 Ultra | IMEI: ${imei}`;
  assert.deepStrictEqual(cena.comandos.slice(-2), [
    root(`cmd notification post -S bigtext -t 'NOVA Spoof Active' 'NovaSpoofTag' "${mensagem}" 2>/dev/null; true`),
    root(`log -t NOVA_SPOOF -p i "${mensagem}" 2>/dev/null; true`),
  ]);
  assert.strictEqual(saida.informacao[saida.informacao.length - 1], `[Spoofer] ✅ Mobile confirmation sent: ${mensagem}`);
  assert.strictEqual(cena.resposta.applied.confirmationSent, true);
});

test('applySpoofProfile devolve o erro e o registra quando o adb levanta no meio, sem gravar nada no aparelho nem o nova_spoof.json', async () => {
  const servico = novoServico();
  const cena = await comAdbQueFalhaEm(servico, 'settings put secure android_id', () => aplicarComSorteFixa(servico, respostasDoAparelho({})));
  assert.deepStrictEqual(cena.resposta, { success: false, error: 'adb caiu' });
  assert.ok(cena.comandos[cena.comandos.length - 1].includes('service call phone 1'));
  assert.ok(cena.comandos.every((comando) => !comando.includes(' push ')));
  assert.strictEqual(saida.erros.length, 1);
  assert.ok(saida.erros[0].startsWith('[Spoofer] Error applying profile: Error: adb caiu'));
  assert.deepStrictEqual(cena.esperas, []);
});

test('applySpoofProfile com marca ou modelo que não existe recusa sem tocar no aparelho', async () => {
  const servico = novoServico();
  const marca = await aplicarComSorteFixa(servico, respostasDoAparelho({}), 'Nokia', 'X');
  assert.deepStrictEqual(marca.resposta, { success: false, error: 'Brand "Nokia" not found.' });
  const modelo = await aplicarComSorteFixa(servico, respostasDoAparelho({}), 'Samsung', 'NAO-EXISTE');
  assert.strictEqual(modelo.resposta.success, false);
  assert.ok(modelo.resposta.error.includes('NAO-EXISTE'));
  assert.deepStrictEqual(modelo.comandos, []);
});

const SLOT_1 = ['ril.imei', 'ril.imei1', 'persist.radio.imei', 'persist.radio.imei1', 'vendor.ril.imei', 'vendor.ril.imei1', 'ro.ril.oem.imei'];
const SLOT_2 = ['ril.imei2', 'persist.radio.imei2', 'vendor.ril.imei2', 'ro.ril.oem.imei2'];
const IMEI_1 = '350000000000001';
const IMEI_2 = '350000000000002';

async function aplicarDoisImeis(servico, imei1, imei2) {
  registro.limpar();
  saida.limpar();
  const reboots = [];
  servico.rebootDevice = (deviceId, modo) => { reboots.push([deviceId, modo]); return Promise.resolve({ success: true }); };
  const { resposta, esperas } = await comEsperasRegistradas(() => servico.applyDualIMEI('R5', imei1, imei2));
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { resposta, esperas, reboots, comandos: [...registro.comandos] };
}

test('applyDualIMEI recusa IMEI que não tem 15 caracteres, o primeiro antes do segundo, sem tocar no aparelho', async () => {
  const servico = novoServico();
  for (const invalido of [undefined, null, '', '35000000000000', '3500000000000011']) {
    const cena = await aplicarDoisImeis(servico, invalido, IMEI_2);
    assert.deepStrictEqual(cena.resposta, { success: false, error: 'IMEI 1 must be exactly 15 digits.' });
    assert.deepStrictEqual(cena.comandos, []);
  }
  const segundo = await aplicarDoisImeis(servico, IMEI_1, '123');
  assert.deepStrictEqual(segundo.resposta, { success: false, error: 'IMEI 2 must be exactly 15 digits.' });
  const ambos = await aplicarDoisImeis(servico, '1', '2');
  assert.strictEqual(ambos.resposta.error, 'IMEI 1 must be exactly 15 digits.');
  assert.deepStrictEqual(saida.erros, []);
  assert.deepStrictEqual(ambos.reboots, []);
});

test('applyDualIMEI grava as 11 propriedades, refaz o system.prop do módulo sem as linhas de IMEI e agenda o reinício suave para 1,5 s depois', async () => {
  const cena = await aplicarDoisImeis(novoServico(), IMEI_1, IMEI_2);
  assert.deepStrictEqual(cena.resposta, { success: true, imei1: IMEI_1, imei2: IMEI_2 });
  const propriedades = [...SLOT_1.map((nome) => [nome, IMEI_1]), ...SLOT_2.map((nome) => [nome, IMEI_2])];
  const modulo = '/data/adb/modules/nova_spoof/system.prop';
  assert.deepStrictEqual(cena.comandos, [
    ...propriedades.map(([nome, valor]) => root(`resetprop "${nome}" "${valor}" 2>/dev/null; true`)),
    root(`grep -v '^ril.imei|^persist.radio.imei|^vendor.ril.imei|^ro.ril.oem.imei' ${modulo} > /data/local/tmp/sp_tmp.prop 2>/dev/null; true`),
    root(propriedades.map(([nome, valor]) => `echo '${nome}=${valor}' >> /data/local/tmp/sp_tmp.prop`).join('; ')),
    root(`cp /data/local/tmp/sp_tmp.prop ${modulo} 2>/dev/null; true`),
  ]);
  assert.deepStrictEqual(cena.esperas, [1500]);
  assert.deepStrictEqual(cena.reboots, [['R5', 'soft']]);
  assert.deepStrictEqual(saida.informacao, [
    `[Spoofer] Applying Dual IMEI: SIM1=${IMEI_1} SIM2=${IMEI_2} on R5`,
    '[Spoofer] ✅ Dual IMEI applied. Triggering soft reboot...',
  ]);
});

test('applyDualIMEI devolve o erro e o registra quando o adb levanta, sem agendar o reinício', async () => {
  const servico = novoServico();
  const cena = await comAdbQueFalhaEm(servico, 'ril.imei2', () => aplicarDoisImeis(servico, IMEI_1, IMEI_2));
  assert.deepStrictEqual(cena.resposta, { success: false, error: 'adb caiu' });
  assert.deepStrictEqual(cena.reboots, []);
  assert.deepStrictEqual(cena.esperas, []);
  assert.strictEqual(saida.erros.length, 1);
  assert.ok(saida.erros[0].startsWith('[Spoofer] applyDualIMEI error: Error: adb caiu'));
});

async function gerarPerfilAleatorio(servico, preferida, aparelho = respostasDoAparelho({})) {
  registro.limpar(aparelho);
  saida.limpar();
  const { resposta } = await comSorteFixa(() => comEsperasRegistradas(() => servico.generateRandomProfile('R5', preferida)));
  return resposta;
}

test('generateRandomProfile só devolve o "generated" quando o spoof deu certo', async () => {
  const servico = novoServico();
  const feito = await gerarPerfilAleatorio(servico, 'Google');
  assert.strictEqual(feito.success, true);
  assert.deepStrictEqual(Object.keys(feito.generated), ['brand', 'model', 'name']);
  assert.strictEqual(feito.generated.brand, 'Google');
  assert.ok(saida.informacao.includes(`[Spoofer] Auto-generating profile: Google — ${feito.generated.name}`));
  servico.applySpoofProfile = async () => ({ success: false, error: 'recusou' });
  const recusado = await gerarPerfilAleatorio(servico, 'Google');
  assert.deepStrictEqual(recusado, { success: false, error: 'recusou' });
});

test('generateRandomProfile com banco sem a lista de marcas devolve o erro e o registra', async () => {
  const servico = novoServico();
  servico.getSpooferDatabase = () => ({});
  const resposta = await gerarPerfilAleatorio(servico, null);
  assert.strictEqual(resposta.success, false);
  assert.match(resposta.error, /Cannot convert undefined or null to object/);
  assert.strictEqual(saida.erros.length, 1);
  assert.ok(saida.erros[0].startsWith('[Spoofer] generateRandomProfile error: TypeError'));
});
