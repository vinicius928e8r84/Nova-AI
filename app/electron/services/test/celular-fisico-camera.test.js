'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { registro, novoServico, pastaTemporaria, limparOPalco } = require('./celular-fisico-camera.palco');

test.after(limparOPalco);

const NOME_DO_APK = 'nova-cam-spoofer.apk';
const APK_DO_REPOSITORIO = path.join(__dirname, '..', '..', '..', 'resources', NOME_DO_APK);
const MENSAGEM_DE_PARADA = 'Câmera real restaurada com sucesso.';
const CAMERA_DO_IPHONE = (chamadas) => ({
  status: () => { chamadas.push(['status']); return 'status-do-iphone'; },
  install: () => { chamadas.push(['install']); return 'instalou-no-iphone'; },
  startCamSpoof: (...argumentos) => { chamadas.push(['startCamSpoof', ...argumentos]); return 'iniciou-no-iphone'; },
  stopCamSpoof: () => { chamadas.push(['stopCamSpoof']); return 'parou-no-iphone'; },
});

function arquivoDeMidia(nome) {
  const arquivo = path.join(pastaTemporaria('celular-midia-'), nome);
  fs.writeFileSync(arquivo, 'conteudo');
  return arquivo;
}

async function comPastaDeTrabalho(pasta, fn) {
  const original = process.cwd();
  process.chdir(pasta);
  try {
    return await fn();
  } finally {
    process.chdir(original);
  }
}

async function comRecursosEm(pasta, fn) {
  const original = process.resourcesPath;
  process.resourcesPath = pasta;
  try {
    return await fn();
  } finally {
    process.resourcesPath = original;
  }
}

function pastaComApk(subpasta) {
  const raiz = pastaTemporaria('celular-apk-');
  const pasta = subpasta ? path.join(raiz, subpasta) : raiz;
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, NOME_DO_APK), 'apk');
  return { raiz, pasta, apk: path.join(pasta, NOME_DO_APK) };
}

test('o id do iPhone vai para a câmera do iPhone, com o que cada método recebe, e nunca chama o adb', async () => {
  const servico = novoServico();
  const chamadas = [];
  servico._iosCamera = CAMERA_DO_IPHONE(chamadas);
  assert.strictEqual(await servico.getCamSpoofStatus('ios-ABC'), 'status-do-iphone');
  assert.strictEqual(await servico.installCamSpoofer('ios-ABC'), 'instalou-no-iphone');
  assert.strictEqual(await servico.startCamSpoof('ios-ABC', '/tmp/video.mp4'), 'iniciou-no-iphone');
  assert.strictEqual(await servico.stopCamSpoof('ios-ABC'), 'parou-no-iphone');
  assert.deepStrictEqual(chamadas, [['status'], ['install'], ['startCamSpoof', '/tmp/video.mp4'], ['stopCamSpoof']]);
  assert.deepStrictEqual(registro.comandos, []);
});

test('getCamSpoofStatus: pergunta ao aparelho pelo pacote do módulo e responde se está instalado', async () => {
  const servico = novoServico();
  registro.limpar(() => ({ stdout: 'package:com.nova.camspoofer\n' }));
  assert.deepStrictEqual(await servico.getCamSpoofStatus('R5'), { installed: true, active: false });
  assert.deepStrictEqual(registro.comandos, ['ADB -s R5 shell pm list packages com.nova.camspoofer']);
  registro.limpar(() => ({ stdout: 'package:com.outro\n' }));
  assert.deepStrictEqual(await servico.getCamSpoofStatus('R5'), { installed: false, active: false });
  registro.limpar(() => ({ erro: 'offline' }));
  assert.deepStrictEqual(await servico.getCamSpoofStatus('R5'), { installed: '', active: false });
});

test('getCamSpoofStatus: sem o adb avisa e não roda comando', async () => {
  const servico = novoServico({ comAdb: false });
  assert.deepStrictEqual(await servico.getCamSpoofStatus('R5'), { installed: false, active: false, error: 'ADB missing.' });
  assert.deepStrictEqual(registro.comandos, []);
});

test('installCamSpoofer: instala o APK empacotado com -r -g, no limite de 60 s, e avisa que deu certo', async () => {
  const servico = novoServico();
  const { raiz, apk } = pastaComApk();
  const resposta = await comRecursosEm(raiz, () => servico.installCamSpoofer('R5'));
  assert.deepStrictEqual(resposta, { success: true, message: 'nova-cam-spoofer instalado com sucesso!' });
  assert.deepStrictEqual(registro.comandos, [`ADB -s R5 install -r -g "${apk}"`]);
  assert.deepStrictEqual(registro.tempos, [60000]);
});

test('installCamSpoofer: o APK empacotado ganha do que está na pasta resources de onde o app foi aberto', async () => {
  const servico = novoServico();
  const empacotado = pastaComApk();
  const local = pastaComApk('resources');
  await comPastaDeTrabalho(local.raiz, () => comRecursosEm(empacotado.raiz, () => servico.installCamSpoofer('R5')));
  assert.deepStrictEqual(registro.comandos, [`ADB -s R5 install -r -g "${empacotado.apk}"`]);
  registro.limpar();
  fs.rmSync(empacotado.apk);
  await comPastaDeTrabalho(local.raiz, () => comRecursosEm(empacotado.raiz, () => servico.installCamSpoofer('R5')));
  assert.deepStrictEqual(registro.comandos, [`ADB -s R5 install -r -g "${path.join(fs.realpathSync(local.pasta), NOME_DO_APK)}"`]);
});

test('installCamSpoofer: sem APK em lugar nenhum diz onde procurou por último e não roda o adb', async () => {
  const servico = novoServico();
  const vazia = pastaTemporaria('celular-vazia-');
  const resposta = await comPastaDeTrabalho(vazia, () => comRecursosEm(vazia, () => servico.installCamSpoofer('R5')));
  assert.deepStrictEqual(resposta, {
    success: false,
    error: `APK not found at: ${APK_DO_REPOSITORIO}. Please compile the Android module first using the provided PowerShell script.`,
  });
  assert.deepStrictEqual(registro.comandos, []);
});

test('installCamSpoofer: sem o adb pede para instalar as ferramentas', async () => {
  const servico = novoServico({ comAdb: false });
  assert.deepStrictEqual(await servico.installCamSpoofer('R5'), { success: false, error: 'ADB not found. Please install ADB tools first.' });
  assert.deepStrictEqual(registro.comandos, []);
});

test('installCamSpoofer: a falha devolve o stderr, ou a saída, ou o texto de sempre; "failure" na saída também é falha', async () => {
  const servico = novoServico();
  const { raiz } = pastaComApk();
  const instalar = (resposta) => {
    registro.limpar(() => resposta);
    return comRecursosEm(raiz, () => servico.installCamSpoofer('R5'));
  };
  assert.deepStrictEqual(await instalar({ erro: 'x', stderr: 'adb: device offline' }), { success: false, error: 'adb: device offline' });
  assert.deepStrictEqual(await instalar({ erro: 'x', stdout: 'saida do adb' }), { success: false, error: 'saida do adb' });
  assert.deepStrictEqual(await instalar({ erro: 'x' }), { success: false, error: 'APK installation failed.' });
  assert.deepStrictEqual(await instalar({ stdout: 'Performing Streamed Install\nFAILURE [INSTALL_FAILED_OLDER_SDK]' }),
    { success: false, error: 'Performing Streamed Install\nFAILURE [INSTALL_FAILED_OLDER_SDK]' });
  assert.deepStrictEqual(await instalar({ stdout: 'Success\n' }), { success: true, message: 'nova-cam-spoofer instalado com sucesso!' });
});

const DESTINOS_DO_VIDEO = [
  '/sdcard/DCIM/Camera1/virtual.mp4', '/sdcard/nova_fake_cam.mp4', '/sdcard/DCIM/Camera/virtual.mp4', '/sdcard/DCIM/virtual.mp4',
];
const DESTINOS_DA_FOTO = [
  '/sdcard/DCIM/Camera1/virtual.bmp', '/sdcard/DCIM/Camera1/virtual.jpg', '/sdcard/DCIM/Camera1/virtual.png',
  '/sdcard/nova_fake_cam.jpg', '/sdcard/DCIM/Camera/virtual.jpg',
];
const AVISOS_DE_TRANSMISSAO = (arquivo) => [
  `am broadcast -a com.nova.action.START_SPOOF_CAM --es video_path '${arquivo[1]}'`,
  `am broadcast -a com.vcam.action.SET_VIDEO --es path '${arquivo[0]}'`,
  `am broadcast -a com.vcam.action.SET_PICTURE --es path '${arquivo[0]}'`,
  'am broadcast -a com.vcam.action.ENABLE_VCAM',
  `am broadcast -a com.fakecam.action.START --es path '${arquivo[0]}'`,
];

function sequenciaEsperada(midia, destinos, arquivos) {
  return [
    'ADB -s R5 shell "mkdir -p /sdcard/DCIM/Camera1 /sdcard/DCIM/Camera /sdcard/DCIM"',
    ...destinos.map((destino) => `ADB -s R5 push "${midia}" ${destino}`),
    'ADB -s R5 shell "chmod -R 777 /sdcard/DCIM/Camera1 /sdcard/nova_fake_cam* /sdcard/DCIM/Camera"',
    ...AVISOS_DE_TRANSMISSAO(arquivos).map((aviso) => `ADB -s R5 shell su -c "${aviso}"`),
  ];
}

test('startCamSpoof com vídeo: cria as pastas, empurra para os quatro destinos, libera o acesso e manda os cinco avisos', async () => {
  const servico = novoServico();
  const video = arquivoDeMidia('video.mp4');
  const resposta = await servico.startCamSpoof('R5', video);
  assert.deepStrictEqual(resposta, {
    success: true,
    message: 'Hardware Camera Hijacked! Open ANY app (WhatsApp, Camera, Instagram, Chrome, KYC) — your video will play live!',
  });
  assert.deepStrictEqual(registro.comandos, sequenciaEsperada(video, DESTINOS_DO_VIDEO, [DESTINOS_DO_VIDEO[0], DESTINOS_DO_VIDEO[1]]));
  assert.deepStrictEqual(registro.tempos, [10000, null, null, null, null, 8000, 5000, 5000, 5000, 5000, 5000]);
});

test('startCamSpoof com foto (.jpg, .jpeg, .png e .bmp, em qualquer caixa): cinco destinos e o texto da foto', async () => {
  for (const nome of ['a.jpg', 'b.JPEG', 'c.Png', 'd.bmp']) {
    const servico = novoServico();
    const foto = arquivoDeMidia(nome);
    const resposta = await servico.startCamSpoof('R5', foto);
    assert.strictEqual(resposta.message, 'Hardware Camera Hijacked! Open ANY app (WhatsApp, Camera, Instagram, Chrome, KYC) — your photo will play live!', nome);
    assert.deepStrictEqual(registro.comandos, sequenciaEsperada(foto, DESTINOS_DA_FOTO, [DESTINOS_DA_FOTO[1], DESTINOS_DA_FOTO[3]]), nome);
  }
});

test('startCamSpoof: extensão que não é de foto conta como vídeo', async () => {
  const servico = novoServico();
  const arquivo = arquivoDeMidia('clipe.gif');
  const resposta = await servico.startCamSpoof('R5', arquivo);
  assert.match(resposta.message, /your video will play live!$/);
  assert.deepStrictEqual(registro.comandos.filter((c) => c.includes(' push ')).map((c) => c.split(' ').pop()), DESTINOS_DO_VIDEO);
});

test('startCamSpoof: aviso sem su cai para o shell direto, um a um, e o push que falha não para nada', async () => {
  const servico = novoServico();
  const video = arquivoDeMidia('video.mp4');
  registro.limpar((comando) => (comando.includes(' push ') || comando.includes('su -c "am broadcast -a com.vcam') ? { erro: 'falhou' } : {}));
  const resposta = await servico.startCamSpoof('R5', video);
  assert.strictEqual(resposta.success, true);
  const avisos = AVISOS_DE_TRANSMISSAO([DESTINOS_DO_VIDEO[0], DESTINOS_DO_VIDEO[1]]);
  assert.deepStrictEqual(registro.comandos.slice(6), [
    `ADB -s R5 shell su -c "${avisos[0]}"`,
    `ADB -s R5 shell su -c "${avisos[1]}"`, `ADB -s R5 shell ${avisos[1]}`,
    `ADB -s R5 shell su -c "${avisos[2]}"`, `ADB -s R5 shell ${avisos[2]}`,
    `ADB -s R5 shell su -c "${avisos[3]}"`, `ADB -s R5 shell ${avisos[3]}`,
    `ADB -s R5 shell su -c "${avisos[4]}"`,
  ]);
  assert.strictEqual(registro.comandos.filter((c) => c.includes(' push ')).length, 4);
  assert.deepStrictEqual(registro.tempos.slice(6), [5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000]);
});

test('startCamSpoof: sem o adb, sem o arquivo ou com o adbPush quebrando devolve o erro e não segue', async () => {
  assert.deepStrictEqual(await novoServico({ comAdb: false }).startCamSpoof('R5', '/tmp/x.mp4'), { success: false, error: 'ADB not found. Please connect device.' });
  const servico = novoServico();
  const faltando = path.join(pastaTemporaria('celular-faltando-'), 'nao-existe.mp4');
  assert.deepStrictEqual(await servico.startCamSpoof('R5', faltando), { success: false, error: `Media file not found: ${faltando}` });
  assert.deepStrictEqual(await servico.startCamSpoof('R5', undefined), { success: false, error: 'Media file not found: undefined' });
  assert.deepStrictEqual(await servico.startCamSpoof('R5', ''), { success: false, error: 'Media file not found: ' });
  assert.deepStrictEqual(registro.comandos, []);
  servico.adbPush = () => { throw new Error('adb sumiu'); };
  assert.deepStrictEqual(await servico.startCamSpoof('R5', arquivoDeMidia('v.mp4')), { success: false, error: 'adb sumiu' });
  assert.strictEqual(registro.comandos.length, 1);
});

test('startCamSpoof: o empurrão usa o adbPush da instância', async () => {
  const servico = novoServico();
  const empurroes = [];
  servico.adbPush = async (id, origem, destino) => { empurroes.push([id, origem, destino]); return { success: true }; };
  const video = arquivoDeMidia('video.mp4');
  await servico.startCamSpoof('R7', video);
  assert.deepStrictEqual(empurroes, DESTINOS_DO_VIDEO.map((destino) => ['R7', video, destino]));
});

test('stopCamSpoof: manda o aviso de parada com su, e sem su tenta o shell direto', async () => {
  const servico = novoServico();
  assert.deepStrictEqual(await servico.stopCamSpoof('R5'), { success: true, message: MENSAGEM_DE_PARADA });
  assert.deepStrictEqual(registro.comandos, ['ADB -s R5 shell su -c "am broadcast -a com.nova.action.STOP_SPOOF_CAM"']);
  assert.deepStrictEqual(registro.tempos, [15000]);
  registro.limpar((comando) => (comando.includes('su -c') ? { erro: 'sem su' } : {}));
  assert.deepStrictEqual(await servico.stopCamSpoof('R5'), { success: true, message: MENSAGEM_DE_PARADA });
  assert.deepStrictEqual(registro.comandos, [
    'ADB -s R5 shell su -c "am broadcast -a com.nova.action.STOP_SPOOF_CAM"',
    'ADB -s R5 shell am broadcast -a com.nova.action.STOP_SPOOF_CAM',
  ]);
  assert.deepStrictEqual(registro.tempos, [15000, 10000]);
});

test('stopCamSpoof: falha nos dois caminhos e sem o adb devolvem o erro', async () => {
  const servico = novoServico();
  registro.limpar(() => ({ erro: 'offline' }));
  assert.deepStrictEqual(await servico.stopCamSpoof('R5'), { success: false, error: 'Stop broadcast failed.' });
  assert.strictEqual(registro.comandos.length, 2);
  registro.limpar();
  assert.deepStrictEqual(await novoServico({ comAdb: false }).stopCamSpoof('R5'), { success: false, error: 'ADB not found.' });
  assert.deepStrictEqual(registro.comandos, []);
});
