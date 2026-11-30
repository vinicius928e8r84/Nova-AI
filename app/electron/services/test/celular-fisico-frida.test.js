'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const {
  registro, saida, novoServico, janelaFalsa, limparOPalco, comEsperasRegistradas, comRecursosDoPacote,
} = require('./celular-fisico-camera.palco');

test.after(limparOPalco);

const CELULAR_CONECTADO = (comando) => (comando.endsWith('get-state') ? { stdout: 'device\n' } : {});
const ERRO_SEM_RECURSOS = { success: false, error: 'Frida script not found. Resources missing.' };
const PACOTES = {
  tiktok: 'com.zhiliaoapp.musically',
  whatsapp: 'com.whatsapp',
  instagram: 'com.instagram.android',
  snapchat: 'com.snapchat.android',
  chrome: 'com.android.chrome',
  telegram: 'org.telegram.messenger',
  zoom: 'us.zoom.videomeetings',
};

const injetar = (servico, nome, id = 'R5') => comEsperasRegistradas(() => servico.fridaInject(id, nome));
const filhoDoFrida = () => registro.processos[0].filho;

test('fridaInject: cada app conhecido vira o pacote dele, e o que não é conhecido vai como veio', async () => {
  for (const [nome, pacote] of [...Object.entries(PACOTES), ['com.exemplo.app', 'com.exemplo.app']]) {
    const servico = novoServico({ empacotado: true });
    registro.limpar(CELULAR_CONECTADO);
    await comRecursosDoPacote(['nova_camera_inject.js'], async (recursos) => {
      const { resposta } = await injetar(servico, nome);
      assert.deepStrictEqual(resposta, { success: true, message: `⚡ Frida injected into ${nome} (${pacote}). Camera replaced!`, package: pacote });
      const script = path.join(recursos, 'frida', 'nova_camera_inject.js');
      assert.deepStrictEqual(registro.processos[0].argumentos, ['-U', '-f', pacote, '-l', script, '--runtime=v8']);
    });
  }
});

test('fridaInject: com o servidor no pacote, a sequência é conferir, empurrar, liberar, subir, esperar 2 s, encaminhar e injetar', async () => {
  const servico = novoServico({ empacotado: true });
  registro.limpar(CELULAR_CONECTADO);
  await comRecursosDoPacote(['nova_camera_inject.js', 'frida-server'], async (recursos) => {
    const { resposta, esperas } = await injetar(servico, 'chrome');
    assert.strictEqual(resposta.success, true);
    assert.deepStrictEqual(esperas, [2000]);
    assert.deepStrictEqual(registro.comandos, [
      'ADB -s R5 get-state',
      `ADB -s R5 push "${path.join(recursos, 'frida', 'frida-server')}" /data/local/tmp/frida-server`,
      `ADB -s R5 shell "su -c 'chmod +x /data/local/tmp/frida-server'"`,
      `ADB -s R5 shell "su -c 'pkill frida-server 2>/dev/null; sleep 1; nohup /data/local/tmp/frida-server &'"`,
      'ADB -s R5 forward tcp:27042 tcp:27042',
      `frida -U -f com.android.chrome -l ${path.join(recursos, 'frida', 'nova_camera_inject.js')} --runtime=v8`,
    ]);
    assert.deepStrictEqual(registro.tempos, [10000, 30000, 10000, 15000, 10000, null]);
    assert.deepStrictEqual(registro.processos[0].opcoes, { detached: false, stdio: ['ignore', 'pipe', 'pipe'] });
  });
  assert.ok(saida.informacao.includes('[Frida] Pushing frida-server to phone...'));
  assert.ok(saida.informacao.includes('[Frida] frida-server started on phone'));
  assert.ok(saida.informacao.includes('[Frida] Injecting into com.android.chrome...'));
});

test('fridaInject: sem o servidor no pacote não empurra nem libera nada, mas sobe o que já está no aparelho', async () => {
  const servico = novoServico({ empacotado: true });
  registro.limpar(CELULAR_CONECTADO);
  await comRecursosDoPacote(['nova_camera_inject.js'], async () => {
    await injetar(servico, 'tiktok');
    assert.deepStrictEqual(registro.comandos.slice(0, 3), [
      'ADB -s R5 get-state',
      `ADB -s R5 shell "su -c 'pkill frida-server 2>/dev/null; sleep 1; nohup /data/local/tmp/frida-server &'"`,
      'ADB -s R5 forward tcp:27042 tcp:27042',
    ]);
    assert.strictEqual(registro.comandos.length, 4);
    assert.ok(registro.comandos[3].startsWith('frida -U -f com.zhiliaoapp.musically -l '));
  });
});

test('fridaInject: fora do app empacotado procura em resources/frida da pasta do app, que não existe, e devolve o erro dos recursos', async () => {
  const servico = novoServico();
  assert.deepStrictEqual(await servico.fridaInject('R5', 'tiktok'), ERRO_SEM_RECURSOS);
  servico.app = null;
  assert.deepStrictEqual(await servico.fridaInject('R5', 'tiktok'), ERRO_SEM_RECURSOS);
  assert.deepStrictEqual(registro.comandos, []);
  assert.strictEqual(fs.existsSync(path.join(__dirname, '..', '..', '..', 'resources', 'frida')), false);
});

test('fridaInject: o que o Frida escreve vai para a tela, aparado, e o fim do processo fica no console', async () => {
  const janela = janelaFalsa();
  const servico = novoServico({ empacotado: true, janela });
  registro.limpar(CELULAR_CONECTADO);
  await comRecursosDoPacote(['nova_camera_inject.js'], async () => {
    await injetar(servico, 'zoom');
    assert.strictEqual(servico._fridaProcess, filhoDoFrida());
    filhoDoFrida().stdout.emit('data', Buffer.from('  câmera trocada \n'));
    filhoDoFrida().stderr.emit('data', Buffer.from(' aviso do frida\n'));
    filhoDoFrida().emit('exit', 3);
    assert.deepStrictEqual(janela.enviados, [['physical-mobile:frida-log', 'câmera trocada']]);
    assert.ok(saida.informacao.includes('[Frida] câmera trocada'));
    assert.deepStrictEqual(saida.avisos, ['[Frida stderr] aviso do frida']);
    assert.ok(saida.informacao.includes('[Frida] Process exited: 3'));
    janela.destruida = true;
    filhoDoFrida().stdout.emit('data', Buffer.from('depois de fechar'));
    servico.mainWindow = null;
    filhoDoFrida().stdout.emit('data', Buffer.from('sem janela'));
    assert.strictEqual(janela.enviados.length, 1);
    assert.ok(saida.informacao.includes('[Frida] sem janela'));
  });
});

test('fridaInject: sem o adb, sem o celular conectado ou com o celular fora de "device" para antes de mexer no aparelho', async () => {
  await comRecursosDoPacote(['nova_camera_inject.js', 'frida-server'], async () => {
    const semAdb = novoServico({ empacotado: true, comAdb: false });
    assert.deepStrictEqual(await semAdb.fridaInject('R5', 'tiktok'), { success: false, error: 'ADB não encontrado.' });
    const servico = novoServico({ empacotado: true });
    registro.limpar(() => ({ stdout: 'offline\n' }));
    assert.deepStrictEqual(await servico.fridaInject('R5', 'tiktok'), { success: false, error: 'Celular R5 não está conectado pelo ADB.' });
    assert.deepStrictEqual(registro.comandos, ['ADB -s R5 get-state']);
    assert.deepStrictEqual(registro.processos, []);
  });
});

test('fridaInject: o Frida que não abre por outro motivo devolve a mensagem do erro e não guarda processo', async () => {
  const servico = novoServico({ empacotado: true });
  registro.limpar(CELULAR_CONECTADO);
  registro.erroAoIniciar = { code: 'EACCES', message: 'spawn frida EACCES' };
  await comRecursosDoPacote(['nova_camera_inject.js'], async () => {
    assert.deepStrictEqual((await injetar(servico, 'tiktok')).resposta, { success: false, error: 'spawn frida EACCES' });
    assert.strictEqual(servico._fridaProcess, undefined);
  });
  assert.ok(saida.erros.includes('[Frida] spawn: spawn frida EACCES'));
});

test('fridaInject: erro inesperado no meio vira falha com a mensagem e vai para o console', async () => {
  const servico = novoServico({ empacotado: true });
  servico.faltaDoCelularAndroid = () => { throw new Error('quebrou'); };
  await comRecursosDoPacote(['nova_camera_inject.js'], async () => {
    assert.deepStrictEqual(await servico.fridaInject('R5', 'tiktok'), { success: false, error: 'quebrou' });
  });
  assert.ok(saida.erros.some((linha) => linha.startsWith('[Frida] fridaInject error: Error: quebrou')));
});

test('fridaInject: a conferência do celular e o início do Frida são os métodos da instância', async () => {
  const servico = novoServico({ empacotado: true });
  const chamadas = [];
  servico.faltaDoCelularAndroid = async (adb, id) => { chamadas.push(['falta', id]); return null; };
  servico.iniciarFrida = async (argumentos) => { chamadas.push(['inicia', argumentos[2]]); return { erro: 'não abriu' }; };
  await comRecursosDoPacote(['nova_camera_inject.js'], async () => {
    assert.deepStrictEqual((await injetar(servico, 'whatsapp')).resposta, { success: false, error: 'não abriu' });
  });
  assert.deepStrictEqual(chamadas, [['falta', 'R5'], ['inicia', 'com.whatsapp']]);
});

test('faltaDoCelularAndroid: devolve nada quando o estado é "device" e o texto da falta nos outros casos', async () => {
  const servico = novoServico();
  registro.limpar(() => ({ stdout: ' device \n' }));
  assert.strictEqual(await servico.faltaDoCelularAndroid(servico.adbPath, 42), null);
  assert.deepStrictEqual(registro.comandos, ['ADB -s 42 get-state']);
  assert.deepStrictEqual(registro.tempos, [10000]);
  registro.limpar(() => ({ stdout: 'unauthorized\n' }));
  assert.strictEqual(await servico.faltaDoCelularAndroid(servico.adbPath, 'R5'), 'Celular R5 não está conectado pelo ADB.');
  registro.limpar(() => ({ erro: 'não achou', stdout: 'device\n' }));
  assert.strictEqual(await servico.faltaDoCelularAndroid(servico.adbPath, 'R5'), 'Celular R5 não está conectado pelo ADB.');
  assert.strictEqual(await servico.faltaDoCelularAndroid('/nao/existe/adb', 'R5'), 'ADB não encontrado.');
});

test('iniciarFrida: devolve o processo quando ele abre e a mensagem certa quando não abre', async () => {
  const servico = novoServico();
  const aberto = await servico.iniciarFrida(['-U', '-f', 'com.x']);
  assert.strictEqual(aberto.processo, filhoDoFrida());
  assert.deepStrictEqual(registro.processos[0].argumentos, ['-U', '-f', 'com.x']);
  registro.erroAoIniciar = { code: 'ENOENT', message: 'spawn frida ENOENT' };
  assert.deepStrictEqual(await servico.iniciarFrida([]), { erro: 'Frida não encontrado neste computador.' });
  registro.erroAoIniciar = { code: 'EPERM', message: 'sem permissão' };
  assert.deepStrictEqual(await servico.iniciarFrida([]), { erro: 'sem permissão' });
});
