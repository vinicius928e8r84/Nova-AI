'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { registro, saida, novoServico, limparOPalco, comEsperasRegistradas } = require('./celular-fisico-camera.palco');

test.after(limparOPalco);

const ESPERADO = path.join(__dirname, 'celular-fisico-identidade.esperado.json');
const PASTA_DO_MODULO = 'nova_magisk_module';
const ARQUIVOS_DO_MODULO = ['module.prop', 'system.prop', 'service.sh'];
const INSTANTE_FIXO = 1700000000000;

function comSorteFixa(fn, primeiroSorteio = null) {
  const aleatorioOriginal = Math.random;
  const agoraOriginal = Date.now;
  let semente = 12345;
  const sorteio = { chamadas: 0 };
  Math.random = () => {
    sorteio.chamadas += 1;
    if (sorteio.chamadas === 1 && primeiroSorteio !== null) return primeiroSorteio;
    semente = (semente * 1103515245 + 12345) % 2147483648;
    return semente / 2147483648;
  };
  Date.now = () => INSTANTE_FIXO;
  return Promise.resolve().then(() => fn(sorteio)).finally(() => {
    Math.random = aleatorioOriginal;
    Date.now = agoraOriginal;
  });
}

const normalizarCaminhos = (texto, base) => String(texto).split(base).join('BASE').replace(/BASE[\\/\w.]*/g, (trecho) => trecho.replace(/\\/g, '/'));

const responderComOAparelho = (zigotoRodandoNaVez = 2) => {
  let consultas = 0;
  return (comando) => {
    if (comando.includes('getprop ro.build.version.release')) return { stdout: '13\n' };
    if (comando.includes('getprop ro.build.version.sdk')) return { stdout: '33\n' };
    if (comando.includes('getprop init.svc.zygote')) return { stdout: ++consultas >= zigotoRodandoNaVez ? 'running\n' : 'restarting\n' };
    return { stdout: '' };
  };
};

function lerArquivosDoModulo(servico) {
  const arquivos = {};
  for (const nome of ARQUIVOS_DO_MODULO) arquivos[nome] = fs.readFileSync(path.join(servico.baseDir, PASTA_DO_MODULO, nome), 'utf8');
  arquivos['nova_spoof.json'] = JSON.parse(fs.readFileSync(path.join(servico.baseDir, 'nova_spoof.json'), 'utf8'));
  return arquivos;
}

async function aplicar(servico, marca, modelo, { imeiEscolhido = null, aparelho = responderComOAparelho(), primeiroSorteio = null } = {}) {
  registro.limpar(aparelho);
  saida.limpar();
  const { resposta, esperas } = await comSorteFixa(() => comEsperasRegistradas(() => servico.applySpoofProfile('R5', marca, modelo, imeiEscolhido)), primeiroSorteio);
  const base = servico.baseDir;
  return {
    resposta,
    esperas,
    comandos: registro.comandos.map((comando) => normalizarCaminhos(comando, base)),
    tempos: [...registro.tempos],
    informacao: saida.informacao.map((linha) => normalizarCaminhos(linha, base)),
    avisos: [...saida.avisos],
    arquivos: fs.existsSync(path.join(base, 'nova_spoof.json')) && fs.statSync(path.join(base, 'nova_spoof.json')).isFile() ? lerArquivosDoModulo(servico) : null,
  };
}

const resumoDaCena = (cena) => crypto.createHash('sha256').update(JSON.stringify(cena)).digest('hex');

function linhaDaPropriedade(arquivos, nome) {
  return arquivos['system.prop'].split('\n').filter((linha) => linha.startsWith(`${nome}=`));
}

function lerOuGravarEsperado(obtido) {
  if (process.env.ATUALIZAR_ESPERADO === '1') fs.writeFileSync(ESPERADO, `${JSON.stringify(obtido, null, 2)}\n`);
  return JSON.parse(fs.readFileSync(ESPERADO, 'utf8'));
}

function modelosDoBanco() {
  const servico = novoServico();
  const banco = servico.getSpooferDatabase();
  return Object.entries(banco.brands).flatMap(([marca, modelos]) => modelos.map((perfil) => ({ marca, modelo: perfil.model })));
}

async function cenaDeCadaModelo() {
  const resumos = {};
  const porMarca = {};
  for (const { marca, modelo } of modelosDoBanco()) {
    const servico = novoServico();
    const cena = await aplicar(servico, marca, modelo);
    resumos[`${marca}/${modelo}`] = resumoDaCena({ ...cena });
    if (porMarca[marca]) continue;
    const { applied } = cena.resposta;
    porMarca[marca] = {
      modelo,
      tac: applied.imei.slice(0, 8),
      operadora: ['sim_operator', 'sim_country', 'mcc', 'mnc'].map((chave) => cena.arquivos['nova_spoof.json'][chave]),
      propriedades: ['ro.carrier', 'ro.com.google.clientidbase', 'gsm.sim.operator.numeric', 'net.hostname', 'ro.product.brand'].map((nome) => linhaDaPropriedade(cena.arquivos, nome)),
      wifi: cena.arquivos['nova_spoof.json'].wifi_ssid,
    };
  }
  return { resumos, porMarca };
}

const FABRICANTES_DAS_TABELAS = ['Samsung', 'Google', 'OnePlus', 'Xiaomi', 'OPPO', 'Vivo', 'Huawei', 'Realme', 'Sony', 'Motorola', 'Nokia', 'LG', 'samsung', 'oppo', 'Fabricante Novo'];

function comBancoDeFabricantes(fabricantes, fn) {
  const perfilBase = novoServico().getSpooferDatabase().brands.Samsung[0];
  const banco = { brands: Object.fromEntries(fabricantes.map((fabricante, indice) => [`Marca${indice}`, [{ ...perfilBase, model: `MODELO${indice}`, manufacturer: fabricante }]])) };
  const leituraOriginal = fs.readFileSync;
  fs.readFileSync = (arquivo, ...resto) => (String(arquivo).endsWith('spooferDatabase.json') ? JSON.stringify(banco) : leituraOriginal(arquivo, ...resto));
  return Promise.resolve().then(fn).finally(() => { fs.readFileSync = leituraOriginal; });
}

async function cenaDasTabelasDeTacEDeOperadora() {
  const cenas = {};
  await comBancoDeFabricantes(FABRICANTES_DAS_TABELAS, async () => {
    for (const [indice, fabricante] of FABRICANTES_DAS_TABELAS.entries()) {
      const tacs = new Set();
      let configuracao;
      for (let posicao = 0; posicao < 5; posicao++) {
        const cena = await aplicar(novoServico(), `Marca${indice}`, `MODELO${indice}`, { primeiroSorteio: (posicao + 0.1) / 5 });
        tacs.add(cena.resposta.applied.imei.slice(0, 8));
        configuracao = cena.arquivos['nova_spoof.json'];
      }
      cenas[fabricante] = { tacs: [...tacs].sort(), operadora: ['sim_operator', 'sim_country', 'mcc', 'mnc'].map((chave) => configuracao[chave]) };
    }
  });
  return cenas;
}

async function cenaDosGeradores() {
  const servico = novoServico();
  return comSorteFixa((sorteio) => {
    const passos = [
      ['generateIMEI com prefixo de 14', () => servico.generateIMEI('35265210123456')],
      ['generateIMEI com TAC de 8', () => servico.generateIMEI('35265210')],
      ['generateIMEI sem prefixo', () => servico.generateIMEI()],
      ['randomHex(5)', () => servico.randomHex(5)],
      ['generateMAC', () => servico.generateMAC()],
      ['generateSerial com prefixo', () => servico.generateSerial('R5CT')],
      ['generateSerial sem prefixo', () => servico.generateSerial()],
      ['generateAndroidId', () => servico.generateAndroidId()],
      ['generateGAID', () => servico.generateGAID()],
    ];
    return passos.map(([nome, gerar]) => {
      const antes = sorteio.chamadas;
      const valor = gerar();
      return { nome, valor, sorteios: sorteio.chamadas - antes };
    });
  });
}

async function cenaDoPerfilAleatorio() {
  const cenas = {};
  for (const [nome, preferida] of [['sem preferida', null], ['Google', 'Google'], ['marca que não existe', 'Nokia']]) {
    const servico = novoServico();
    registro.limpar(responderComOAparelho());
    saida.limpar();
    const resposta = await comSorteFixa(() => comEsperasRegistradas(() => servico.generateRandomProfile('R5', preferida)));
    cenas[nome] = { gerado: resposta.resposta.generated, imei: resposta.resposta.applied.imei, comandos: registro.comandos.length };
  }
  return cenas;
}

test('o que o spoof gera e escreve, para cada modelo do banco e para cada marca, é o de antes do corte', async () => {
  const { resumos, porMarca } = await cenaDeCadaModelo();
  const obtido = {
    modelos: modelosDoBanco().length,
    porMarca,
    resumos,
    tabelas: await cenaDasTabelasDeTacEDeOperadora(),
    geradores: await cenaDosGeradores(),
    perfilAleatorio: await cenaDoPerfilAleatorio(),
    listaDeModelos: novoServico().getSpooferModels(),
  };
  const esperado = lerOuGravarEsperado(obtido);
  assert.deepStrictEqual(obtido.porMarca, esperado.porMarca);
  assert.deepStrictEqual(obtido.tabelas, esperado.tabelas);
  assert.deepStrictEqual(obtido.geradores, esperado.geradores);
  assert.deepStrictEqual(obtido.perfilAleatorio, esperado.perfilAleatorio);
  assert.deepStrictEqual(obtido.listaDeModelos, esperado.listaDeModelos);
  assert.strictEqual(obtido.modelos, esperado.modelos);
  assert.deepStrictEqual(obtido.resumos, esperado.resumos);
});

test('applySpoofProfile: fabricante fora da tabela de operadoras usa a T-Mobile US, e o TAC cai no pool da Samsung', async () => {
  const banco = novoServico().getSpooferDatabase();
  const modeloDaInfinix = banco.brands.Infinix[0];
  const cena = await aplicar(novoServico(), 'Infinix', modeloDaInfinix.model);
  assert.ok(['35265210', '35386910', '35617210', '35913410', '35265211'].includes(cena.resposta.applied.imei.slice(0, 8)));
  assert.deepStrictEqual(
    ['sim_operator', 'sim_country', 'mcc', 'mnc'].map((chave) => cena.arquivos['nova_spoof.json'][chave]),
    ['T-Mobile US', 'us', '310', '260'],
  );
  assert.deepStrictEqual(linhaDaPropriedade(cena.arquivos, 'ro.carrier'), ['ro.carrier=t-mobile_us']);
});

test('applySpoofProfile: a operadora vem da tabela pelo fabricante exato do perfil (OPPO tem a dela, vivo em minúscula cai na padrão)', async () => {
  const banco = novoServico().getSpooferDatabase();
  const oppo = await aplicar(novoServico(), 'oppo', banco.brands.OPPO[0].model);
  assert.deepStrictEqual(oppo.arquivos['nova_spoof.json'].sim_operator, 'Vodafone UK');
  assert.deepStrictEqual([oppo.arquivos['nova_spoof.json'].mcc, oppo.arquivos['nova_spoof.json'].mnc], ['234', '15']);
  assert.ok(['86855701', '86855702', '86855703', '86855704'].includes(oppo.resposta.applied.imei.slice(0, 8)));
  const vivo = await aplicar(novoServico(), 'Vivo', banco.brands.Vivo[0].model);
  assert.strictEqual(vivo.arquivos['nova_spoof.json'].sim_operator, 'T-Mobile US');
  assert.ok(['86878001', '86878002', '86878003', '86878004'].includes(vivo.resposta.applied.imei.slice(0, 8)));
});

test('applySpoofProfile: o IMEI escolhido não gasta sorteio do IMEI, mas o TAC continua sendo sorteado', async () => {
  const servico = novoServico();
  const sorteadoSemIMEI = await aplicar(servico, 'Samsung', 'SM-S928B');
  const escolhido = await aplicar(novoServico(), 'Samsung', 'SM-S928B', { imeiEscolhido: '490154203237518' });
  assert.strictEqual(escolhido.resposta.applied.imei, '490154203237518');
  assert.notStrictEqual(escolhido.resposta.applied.serial, sorteadoSemIMEI.resposta.applied.serial);
  assert.strictEqual(escolhido.arquivos['nova_spoof.json'].imei, '490154203237518');
  assert.ok(linhaDaPropriedade(escolhido.arquivos, 'ril.imei').every((linha) => linha === 'ril.imei=490154203237518'));
  assert.match(escolhido.arquivos['service.sh'], /resetprop -p \$p 490154203237518 2>\/dev\/null/);
});

test('applySpoofProfile: as esperas são 1,5 s antes de reiniciar o zigoto, 1 s por consulta e 3 s antes do aviso', async () => {
  const cena = await aplicar(novoServico(), 'Samsung', 'SM-S928B', { aparelho: responderComOAparelho(3) });
  assert.deepStrictEqual(cena.esperas, [1500, 1000, 1000, 1000, 3000]);
  assert.strictEqual(cena.comandos.filter((comando) => comando.includes('init.svc.zygote')).length, 3);
  assert.ok(cena.informacao.includes('[Spoofer] ✅ Zygote is running again after 3s'));
});

test('applySpoofProfile: o módulo Magisk é gravado na pasta do serviço antes do primeiro push, e o nova_spoof.json só depois do módulo instalado', async () => {
  const servico = novoServico();
  const vistoNoPush = {};
  const aparelho = responderComOAparelho();
  const existe = (...partes) => fs.existsSync(path.join(servico.baseDir, ...partes));
  const responder = (comando) => {
    if (comando.includes(' push ')) {
      const arquivo = path.basename(comando.match(/push "([^"]+)"/)[1].replace(/\\/g, '/'));
      vistoNoPush[arquivo] = [...ARQUIVOS_DO_MODULO.map((item) => existe(PASTA_DO_MODULO, item)), existe('nova_spoof.json')];
    }
    if (comando.includes('rm -f /data/adb/modules/nova_spoof/skip')) vistoNoPush.aoLiberarOModulo = existe('nova_spoof.json');
    return aparelho(comando);
  };
  await aplicar(servico, 'Samsung', 'SM-S928B', { aparelho: responder });
  assert.deepStrictEqual(vistoNoPush['module.prop'], [true, true, true, false]);
  assert.deepStrictEqual(vistoNoPush['nova_spoof.json'], [true, true, true, true]);
  assert.strictEqual(vistoNoPush.aoLiberarOModulo, false);
});

test('applySpoofProfile: o módulo é instalado em /data/adb/modules/nova_spoof com dono, permissões e sem as marcas de desligado', async () => {
  const cena = await aplicar(novoServico(), 'Samsung', 'SM-S928B');
  const instalacao = cena.comandos.slice(cena.comandos.findIndex((comando) => comando.includes('mkdir -p /data/local/tmp/nova_magisk_module')));
  assert.deepStrictEqual(instalacao.slice(0, 18), [
    'ADB -s R5 shell su -c "mkdir -p /data/local/tmp/nova_magisk_module"',
    'ADB -s R5 push "BASE/nova_magisk_module/module.prop" /data/local/tmp/nova_magisk_module/module.prop',
    'ADB -s R5 push "BASE/nova_magisk_module/system.prop" /data/local/tmp/nova_magisk_module/system.prop',
    'ADB -s R5 push "BASE/nova_magisk_module/service.sh" /data/local/tmp/nova_magisk_module/service.sh',
    'ADB -s R5 shell su -c "mkdir -p /data/adb/modules/nova_spoof"',
    'ADB -s R5 shell su -c "cp /data/local/tmp/nova_magisk_module/module.prop /data/adb/modules/nova_spoof/module.prop"',
    'ADB -s R5 shell su -c "cp /data/local/tmp/nova_magisk_module/system.prop /data/adb/modules/nova_spoof/system.prop"',
    'ADB -s R5 shell su -c "cp /data/local/tmp/nova_magisk_module/service.sh /data/adb/modules/nova_spoof/service.sh"',
    'ADB -s R5 shell su -c "rm -rf /data/local/tmp/nova_magisk_module"',
    'ADB -s R5 shell su -c "chown -R root:root /data/adb/modules/nova_spoof"',
    'ADB -s R5 shell su -c "chmod 755 /data/adb/modules/nova_spoof"',
    'ADB -s R5 shell su -c "chmod 644 /data/adb/modules/nova_spoof/module.prop"',
    'ADB -s R5 shell su -c "chmod 644 /data/adb/modules/nova_spoof/system.prop"',
    'ADB -s R5 shell su -c "chmod 755 /data/adb/modules/nova_spoof/service.sh"',
    'ADB -s R5 shell su -c "rm -f /data/adb/modules/nova_spoof/skip /data/adb/modules/nova_spoof/disable 2>/dev/null; true"',
    'ADB -s R5 shell su -c "mkdir -p /data/local/tmp"',
    'ADB -s R5 push "BASE/nova_spoof.json" /data/local/tmp/nova_spoof.json',
    'ADB -s R5 shell su -c "am force-stop com.google.android.gms 2>/dev/null; true"',
  ]);
  assert.ok(cena.informacao.includes('[Spoofer] ✅ Magisk module installed: /data/adb/modules/nova_spoof/'));
});

test('applySpoofProfile: os textos do módulo levam o instante, o perfil, o sistema real e a identidade sorteada', async () => {
  const cena = await aplicar(novoServico(), 'Samsung', 'SM-S928B');
  const { applied } = cena.resposta;
  assert.strictEqual(cena.arquivos['module.prop'], [
    'id=nova_spoof',
    'name=Nova Identity Spoof',
    `version=v${INSTANTE_FIXO}`,
    `versionCode=${INSTANTE_FIXO}`,
    'author=Nova',
    'description=Persistent device identity: Galaxy S24 Ultra (Android 13)',
  ].join('\n'));
  const servico = cena.arquivos['service.sh'];
  assert.ok(servico.startsWith('#!/system/bin/sh\n# Nova Identity Spoof — 15-Step Deep Spoof (Boot Service)\n'));
  assert.ok(servico.endsWith('exit 0\n'));
  assert.ok(servico.includes(`  resetprop -p $p ${applied.imei} 2>/dev/null\n`));
  assert.ok(servico.includes(`settings put secure android_id ${applied.androidId} 2>/dev/null\n`));
  assert.ok(servico.includes(`ip link set wlan0 address ${applied.mac} 2>/dev/null\n`));
  assert.ok(servico.includes('# Step 12: SIM Carrier (matched to samsung)\n'));
  assert.ok(servico.includes('MODEL_NOW=$(getprop ro.product.model)\n'));
  assert.ok(servico.includes('"Model: $MODEL_NOW | IMEI: $IMEI_NOW"'));
  const sistema = cena.arquivos['system.prop'].split('\n');
  assert.strictEqual(sistema[sistema.length - 1], '');
  assert.deepStrictEqual(linhaDaPropriedade(cena.arquivos, 'ro.build.type'), ['ro.build.type=user', 'ro.build.type=user']);
  assert.deepStrictEqual(linhaDaPropriedade(cena.arquivos, 'ro.serialno'), [`ro.serialno=${applied.serial}`, `ro.serialno=${applied.serial}`]);
});

test('applySpoofProfile: pasta do módulo ocupada por um arquivo dá erro depois da identidade e antes de qualquer push', async () => {
  const servico = novoServico();
  fs.writeFileSync(path.join(servico.baseDir, PASTA_DO_MODULO), 'arquivo no lugar da pasta');
  const cena = await aplicar(servico, 'Samsung', 'SM-S928B');
  assert.strictEqual(cena.resposta.success, false);
  assert.match(normalizarCaminhos(cena.resposta.error, servico.baseDir), /^EEXIST: file already exists, mkdir 'BASE\/nova_magisk_module'$/);
  assert.strictEqual(cena.comandos.length, 96);
  assert.ok(cena.comandos.every((comando) => !comando.includes(' push ') && !comando.includes('/data/adb/modules')));
  assert.ok(cena.comandos[cena.comandos.length - 1].includes('telephony.db'));
  assert.strictEqual(cena.arquivos, null);
  assert.strictEqual(saida.erros.length, 1);
  assert.ok(saida.erros[0].startsWith('[Spoofer] Error applying profile:'));
  assert.deepStrictEqual(cena.esperas, []);
});

test('applySpoofProfile: nova_spoof.json que não grava dá erro depois do módulo instalado e antes do aviso do zigoto', async () => {
  const servico = novoServico();
  fs.mkdirSync(path.join(servico.baseDir, 'nova_spoof.json'));
  const cena = await aplicar(servico, 'Samsung', 'SM-S928B');
  assert.strictEqual(cena.resposta.success, false);
  assert.match(normalizarCaminhos(cena.resposta.error, servico.baseDir), /^EISDIR: illegal operation on a directory, open 'BASE\/nova_spoof.json'$/);
  assert.strictEqual(cena.comandos[cena.comandos.length - 1], 'ADB -s R5 shell su -c "rm -f /data/adb/modules/nova_spoof/skip /data/adb/modules/nova_spoof/disable 2>/dev/null; true"');
  assert.ok(cena.informacao.includes('[Spoofer] ✅ Magisk module installed: /data/adb/modules/nova_spoof/'));
  assert.deepStrictEqual(cena.esperas, []);
});

test('o banco do spoofer sem arquivo legível vira marcas vazias, registra o erro e faz o applySpoofProfile recusar a marca', async () => {
  const servico = novoServico();
  const leituraOriginal = fs.readFileSync;
  fs.readFileSync = (arquivo, ...resto) => {
    if (String(arquivo).endsWith('spooferDatabase.json')) throw new Error('banco ilegível');
    return leituraOriginal(arquivo, ...resto);
  };
  try {
    assert.deepStrictEqual(servico.getSpooferDatabase(), { brands: {} });
    assert.deepStrictEqual(servico.getSpooferModels(), { success: true, brands: {} });
    assert.deepStrictEqual(await servico.applySpoofProfile('R5', 'Samsung', 'SM-S928B'), { success: false, error: 'Brand "Samsung" not found.' });
    assert.deepStrictEqual(await servico.generateRandomProfile('R5', 'Samsung'), { success: false, error: 'Spoofer database empty.' });
  } finally {
    fs.readFileSync = leituraOriginal;
  }
  assert.strictEqual(saida.erros.filter((linha) => linha.startsWith('[Spoofer] Failed to load database:')).length, 4);
});

test('verifyAppliedProfile confere com o que o applySpoofProfile acabou de aplicar: 12 de 12, e 11 com outro serial no aparelho', async () => {
  const servico = novoServico();
  const { resposta } = await aplicar(servico, 'Samsung', 'SM-S928B');
  const { applied } = resposta;
  const aparelho = (serial) => (comando) => {
    const respostas = {
      'getprop ro.product.model': 'SM-S928B',
      'getprop ro.product.manufacturer': 'samsung',
      'getprop ro.serialno': serial,
      'getprop ril.imei': applied.imei,
      'settings get secure android_id': applied.androidId,
      'getprop ro.debuggable': '0',
      'getprop ro.secure': '1',
      'getprop ro.build.type': 'user',
      'getprop ro.boot.verifiedbootstate': 'green',
    };
    const chave = Object.keys(respostas).find((item) => comando.endsWith(`su -c "${item}"`));
    return { stdout: chave ? `${respostas[chave]}\n` : '' };
  };
  registro.limpar(aparelho(applied.serial));
  const igual = await servico.verifyAppliedProfile('R5');
  assert.deepStrictEqual([igual.passCount, igual.total], [12, 12]);
  registro.limpar(aparelho('OUTRO'));
  const diferente = await servico.verifyAppliedProfile('R5');
  assert.deepStrictEqual([diferente.passCount, diferente.total], [11, 12]);
  assert.deepStrictEqual(diferente.results.find((linha) => !linha.ok), { field: 'Serial', expected: applied.serial, live: 'OUTRO', ok: false });
});
