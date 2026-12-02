'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const toolPaths = require('../tool-paths');
const iphoneSsh = require('../iphone-ssh');
const { CamLiveIphone, UsbMedia } = require('../cam-live-iphone');
const { VigiaDaMarcaDeFalha, AVISOS, COMANDO_DO_REINICIO } = require('../cam-live-iphone-recuperacao');

const ORIGINAIS = { exigirOpenssh: toolPaths.exigirOpenssh, ffmpeg: toolPaths.ffmpeg, sshOptions: iphoneSsh.sshOptions };

test.beforeEach(() => {
  toolPaths.exigirOpenssh = (nome) => `${nome}-falso`;
  toolPaths.ffmpeg = () => null;
  iphoneSsh.sshOptions = () => ['-i', 'chave-falsa'];
});

test.afterEach(() => {
  Object.assign(toolPaths, { exigirOpenssh: ORIGINAIS.exigirOpenssh, ffmpeg: ORIGINAIS.ffmpeg });
  iphoneSsh.sshOptions = ORIGINAIS.sshOptions;
});

const PRONTO = {
  version: '0.1-39', hooksReady: true, faulted: false, enabled: true, faultsCleared: 0,
  photoPrepareHookReady: true, photoStillHookReady: true, photoPortRemapHookReady: true,
};

const QUADRO = Buffer.concat([Buffer.from([255, 216, 255, 192, 0, 17, 8, 0, 16, 0, 32]), Buffer.alloc(9), Buffer.from([255, 217])]);
const FALHA_DO_TUNEL = 'O túnel USB foi encerrado. Reconecte o iPhone em PHONE CONTROL.';

function filho() {
  const processo = new EventEmitter();
  processo.stdin = new PassThrough();
  processo.stdout = new PassThrough();
  processo.stderr = new PassThrough();
  processo.pid = 1;
  processo.kill = () => queueMicrotask(() => processo.emit('exit', 0));
  return processo;
}

function montar({ estado = { ...PRONTO }, ssh = null } = {}) {
  const relogio = { agora: 0, esperas: 0, aoEsperar: () => {} };
  const comandos = [];
  const eventos = [];
  const lancamentos = [];
  const filhos = [];
  const celular = {
    getIosDevices: async () => [{ id: 'ios-a', ios: true, name: 'iPhone teste' }],
    iosSsh: async (comando) => {
      comandos.push(comando);
      const resposta = ssh && ssh(comando, estado);
      if (resposta) return resposta;
      if (comando.startsWith('chmod 666')) return { ok: true, stdout: 'ok' };
      if (comando.startsWith('cat ')) return { ok: true, stdout: JSON.stringify(estado) };
      return { ok: true, stdout: '' };
    },
  };
  const spawnProcess = (arquivo, argumentos) => {
    const processo = filho();
    filhos.push(processo);
    lancamentos.push({ arquivo, argumentos });
    queueMicrotask(() => {
      if (arquivo === 'ssh-falso') processo.stderr.write('remote forward success for: listen');
      else processo.emit('spawn');
    });
    return processo;
  };
  const esperar = async (ms) => { relogio.agora += ms; relogio.esperas++; relogio.aoEsperar(); };
  const servico = new CamLiveIphone({
    getMobileService: () => celular,
    send: (nome, dados) => eventos.push([nome, dados]),
    ffmpegPath: '/ffmpeg-falso',
    spawnProcess,
    recuperacao: { agora: () => relogio.agora, esperar },
  });
  const tuneis = () => filhos.filter((_, i) => lancamentos[i].arquivo === 'ssh-falso');
  return { servico, celular, comandos, eventos, estado, relogio, lancamentos, tuneis };
}

function gravadorDeControle(servico) {
  const gravacoes = [];
  const escrever = async () => { gravacoes.push(servico.mediaEndpoint()); };
  return { gravacoes, escrever };
}

const reinicios = (comandos) => comandos.filter((comando) => comando === COMANDO_DO_REINICIO);
const statusEmitidos = (eventos) => eventos.map(([, dados]) => dados.status);

async function ate(condicao) {
  for (let i = 0; i < 200 && !condicao(); i++) await new Promise((resolve) => setImmediate(resolve));
  assert.ok(condicao(), 'a condição não chegou');
}

function pedir(porta, caminho) {
  return new Promise((resolver, rejeitar) => {
    http.get({ host: '127.0.0.1', port: porta, path: caminho }, (resposta) => {
      const partes = [];
      resposta.on('data', (parte) => partes.push(parte));
      resposta.on('end', () => resolver({ status: resposta.statusCode, corpo: Buffer.concat(partes) }));
    }).on('error', rejeitar);
  });
}

const OPCOES_DA_VIGIA = { limitePorDentroMs: 20000, reiniciosPorSessao: 2 };

test('vigia: marca desligada ou que cede por dentro dentro do prazo nunca pede reinício', () => {
  const vigia = new VigiaDaMarcaDeFalha(OPCOES_DA_VIGIA);
  assert.strictEqual(vigia.observar({ faulted: false }, 0), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true }, 1000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true }, 15000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: false, faultsCleared: 1 }, 16000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true, faultsCleared: 1 }, 17000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true, faultsCleared: 1 }, 36999), 'seguir');
});

test('vigia: a marca presa além do prazo pede reinício, no máximo duas vezes, e depois avisa uma vez só', () => {
  const vigia = new VigiaDaMarcaDeFalha(OPCOES_DA_VIGIA);
  assert.strictEqual(vigia.observar({ faulted: true }, 0), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true }, 20000), 'reiniciar');
  vigia.registrarReinicio();
  assert.strictEqual(vigia.observar({ faulted: true }, 21000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true }, 41000), 'reiniciar');
  vigia.registrarReinicio();
  assert.strictEqual(vigia.observar({ faulted: true }, 42000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true }, 62000), 'esgotado');
  assert.strictEqual(vigia.observar({ faulted: true }, 90000), 'seguir');
});

test('vigia: uma limpeza que a ponte fez enquanto a marca seguia ligada reinicia a contagem do prazo', () => {
  const vigia = new VigiaDaMarcaDeFalha(OPCOES_DA_VIGIA);
  assert.strictEqual(vigia.observar({ faulted: true, faultsCleared: 0 }, 0), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true, faultsCleared: 1 }, 19000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true, faultsCleared: 1 }, 30000), 'seguir');
  assert.strictEqual(vigia.observar({ faulted: true, faultsCleared: 1 }, 39000), 'reiniciar');
});

test('recuperação por dentro: a marca cede dentro do prazo, o Nova não reinicia nada e não mostra aviso', async () => {
  const { servico, comandos, eventos, estado, relogio } = montar();
  const { escrever, gravacoes } = gravadorDeControle(servico);
  await servico.setCameraEnabled(true, escrever);
  const emitidosAntes = eventos.length;
  try {
    estado.faulted = true;
    await servico.recuperacao.passo();
    relogio.agora = 10000;
    await servico.recuperacao.passo();
    estado.faulted = false;
    relogio.agora = 25000;
    await servico.recuperacao.passo();
    relogio.agora = 90000;
    await servico.recuperacao.passo();
  } finally {
    await servico.setCameraEnabled(false, async () => {});
  }
  assert.deepStrictEqual(reinicios(comandos), []);
  assert.strictEqual(comandos.some((comando) => /kickstart|mediaserverd/.test(comando)), false);
  assert.strictEqual(eventos.length, emitidosAntes);
  assert.strictEqual(gravacoes.length, 1);
});

test('último recurso: a marca presa além do prazo reinicia o serviço de mídia uma vez, avisa na tela e a injeção segue de pé', async () => {
  const ssh = (comando, estado) => {
    if (comando !== COMANDO_DO_REINICIO) return null;
    Object.assign(estado, { faulted: false, faultsCleared: 0, enabled: true });
    return { ok: true, stdout: '' };
  };
  const { servico, comandos, eventos, estado, relogio } = montar({ ssh });
  const { escrever, gravacoes } = gravadorDeControle(servico);
  await servico.setCameraEnabled(true, escrever);
  let erro;
  try {
    estado.faulted = true;
    await servico.recuperacao.passo();
    relogio.agora = 19999;
    await servico.recuperacao.passo();
    assert.deepStrictEqual(reinicios(comandos), []);
    relogio.agora = 20000;
    await servico.recuperacao.passo();
    assert.deepStrictEqual(reinicios(comandos), [COMANDO_DO_REINICIO]);
    relogio.agora = 60000;
    await servico.recuperacao.passo();
    erro = servico.error;
  } finally {
    await servico.setCameraEnabled(false, async () => {});
  }
  assert.deepStrictEqual(reinicios(comandos), [COMANDO_DO_REINICIO]);
  assert.deepStrictEqual(statusEmitidos(eventos).slice(0, 2), [AVISOS.reiniciando, 'Pronto']);
  assert.strictEqual(erro, '');
  assert.strictEqual(gravacoes.length, 1);
});

test('último recurso: se a ponte volta sem a injeção ligada, o Nova grava o controle de novo', async () => {
  const ssh = (comando, estado) => {
    if (comando !== COMANDO_DO_REINICIO) return null;
    Object.assign(estado, { faulted: false, enabled: false });
    return { ok: true, stdout: '' };
  };
  const { servico, estado, relogio } = montar({ ssh });
  const { escrever, gravacoes } = gravadorDeControle(servico);
  await servico.setCameraEnabled(true, escrever);
  try {
    estado.faulted = true;
    await servico.recuperacao.passo();
    relogio.agora = 20000;
    await servico.recuperacao.passo();
  } finally {
    await servico.setCameraEnabled(false, async () => {});
  }
  assert.strictEqual(gravacoes.length, 2);
});

test('último recurso: sem permissão (sudo -n recusa) o Nova avisa com o caminho manual, guarda o aviso no erro e não tenta de novo', async () => {
  const ssh = (comando) => (comando === COMANDO_DO_REINICIO ? { ok: false, error: 'sudo: a password is required' } : null);
  const { servico, comandos, eventos, estado, relogio } = montar({ ssh });
  await servico.setCameraEnabled(true, async () => {});
  let erro;
  try {
    estado.faulted = true;
    await servico.recuperacao.passo();
    relogio.agora = 20000;
    await servico.recuperacao.passo();
    for (const instante of [40000, 80000, 160000]) {
      relogio.agora = instante;
      await servico.recuperacao.passo();
    }
    erro = servico.error;
  } finally {
    await servico.setCameraEnabled(false, async () => {});
  }
  assert.deepStrictEqual(statusEmitidos(eventos).slice(0, 2), [AVISOS.reiniciando, AVISOS.semPermissao]);
  assert.strictEqual(reinicios(comandos).length, 1);
  assert.strictEqual(erro, AVISOS.semPermissao);
  assert.match(AVISOS.semPermissao, /Conectar em PHONE CONTROL/);
});

test('último recurso: reinício que não traz a ponte de volta no prazo avisa, e depois de dois reinícios a câmera avisa que não cedeu', async () => {
  const { servico, comandos, eventos, estado, relogio } = montar();
  await servico.setCameraEnabled(true, async () => {});
  let erro;
  try {
    estado.faulted = true;
    await servico.recuperacao.passo();
    for (const instante of [20000, 100000, 120000, 200000, 300000]) {
      relogio.agora = instante;
      await servico.recuperacao.passo();
    }
    erro = servico.error;
  } finally {
    await servico.setCameraEnabled(false, async () => {});
  }
  assert.strictEqual(reinicios(comandos).length, 2);
  assert.deepStrictEqual(statusEmitidos(eventos).slice(0, 5), [AVISOS.reiniciando, AVISOS.naoVoltou, AVISOS.reiniciando, AVISOS.naoVoltou, AVISOS.esgotado]);
  assert.strictEqual(erro, AVISOS.esgotado);
});

test('último recurso: durante o reinício a mídia segura o último quadro válido em vez do quadro preto', async () => {
  const ssh = (comando, estado) => {
    if (comando !== COMANDO_DO_REINICIO) return null;
    Object.assign(estado, { faulted: false });
    return { ok: true, stdout: '' };
  };
  const { servico, estado, relogio } = montar({ ssh });
  await servico.setCameraEnabled(true, async () => {});
  const media = servico.media;
  media.idleFrame = Buffer.from('preto');
  media.latestFrame = QUADRO;
  media.frameAt = -60000;
  const durante = [];
  relogio.aoEsperar = () => durante.push(media.quadroParaEntregar());
  try {
    assert.deepStrictEqual(media.quadroParaEntregar(), media.idleFrame);
    estado.faulted = true;
    await servico.recuperacao.passo();
    relogio.agora = 20000;
    await servico.recuperacao.passo();
    assert.deepStrictEqual(media.quadroParaEntregar(), media.idleFrame);
  } finally {
    await servico.setCameraEnabled(false, async () => {});
  }
  assert.ok(durante.length > 0);
  assert.ok(durante.every((quadro) => quadro.equals(QUADRO)));
});

test('UsbMedia: segurando o último quadro, a rota do quadro devolve a imagem velha em vez do quadro parado', async () => {
  const media = new UsbMedia({ now: () => 100000, idleFrame: Buffer.from('preto') });
  const porta = await media.listen();
  try {
    media.latestFrame = QUADRO;
    media.frameAt = 0;
    assert.deepStrictEqual((await pedir(porta, media.framePath)).corpo, Buffer.from('preto'));
    media.segurarUltimoQuadro(true);
    assert.deepStrictEqual((await pedir(porta, media.framePath)).corpo, QUADRO);
    media.segurarUltimoQuadro(false);
    assert.deepStrictEqual((await pedir(porta, media.framePath)).corpo, Buffer.from('preto'));
    media.clearSource();
    media.segurarUltimoQuadro(true);
    assert.deepStrictEqual((await pedir(porta, media.framePath)).corpo, Buffer.from('preto'));
  } finally {
    await media.close();
  }
});

async function transmitindo(opcoes) {
  const montagem = montar(opcoes);
  const { servico } = montagem;
  assert.strictEqual((await servico.start()).ok, true);
  const controle = gravadorDeControle(servico);
  await servico.setCameraEnabled(true, controle.escrever);
  assert.deepStrictEqual(servico.frame(QUADRO), { ok: true });
  return { ...montagem, ...controle };
}

test('USB: o iPhone some por alguns segundos, o túnel cai e a sessão segue; ao voltar o Nova religa o túnel e regrava o controle', async () => {
  const usb = { caido: false };
  const ssh = (comando) => (usb.caido && comando.startsWith('cat ') ? { ok: false, error: 'sem aparelho' } : null);
  const sessao = await transmitindo({ ssh });
  const { servico, relogio, tuneis, gravacoes, lancamentos } = sessao;
  const media = servico.media;
  media.frameAt = -60000;
  const quadrosDurante = [];
  relogio.aoEsperar = () => {
    quadrosDurante.push(media.quadroParaEntregar());
    if (relogio.esperas === 3) usb.caido = false;
  };
  try {
    assert.strictEqual(tuneis().length, 1);
    const socketAntes = gravacoes[0].socket;
    usb.caido = true;
    tuneis()[0].emit('exit', 255);
    await ate(() => !servico.recuperacao.religando);
    assert.strictEqual(servico.running, true);
    assert.strictEqual(servico.cameraEnabled, true);
    assert.strictEqual(servico.media, media);
    assert.strictEqual(tuneis().length, 2);
    assert.strictEqual(gravacoes.length, 2);
    assert.match(gravacoes[1].socket, /^\/var\/tmp\/\.nb-[0-9a-f]{8}\.sock$/);
    assert.notStrictEqual(gravacoes[1].socket, socketAntes);
    assert.strictEqual(gravacoes[1].url, gravacoes[0].url);
    assert.ok(quadrosDurante.length >= 3);
    assert.ok(quadrosDurante.every((quadro) => quadro.equals(QUADRO)));
    assert.strictEqual(lancamentos.filter((l) => l.arquivo === 'ssh-falso').length, 2);
  } finally {
    await servico.stop();
    await servico.setCameraEnabled(false, async () => {});
  }
});

test('USB: se o iPhone não volta dentro do prazo a sessão termina com o aviso de sempre', async () => {
  const ssh = (comando) => (comando.startsWith('cat ') && ssh.caido ? { ok: false, error: 'sem aparelho' } : null);
  const sessao = await transmitindo({ ssh });
  const { servico, relogio, tuneis, eventos } = sessao;
  try {
    ssh.caido = true;
    tuneis()[0].emit('exit', 255);
    await ate(() => !servico.running);
    assert.strictEqual(servico.error, FALHA_DO_TUNEL);
    assert.ok(relogio.agora >= 60000);
    assert.strictEqual(tuneis().length, 1);
    assert.strictEqual(eventos.at(-1)[1].finished, true);
  } finally {
    await servico.setCameraEnabled(false, async () => {});
  }
});

test('USB: o túnel que cai sem câmera injetada nem transmissão em curso continua derrubando a sessão como antes', async () => {
  const { servico } = montar();
  const chamadas = [];
  servico._fail = async (erro, token) => { chamadas.push([erro.message, token]); };
  servico.recuperacao.religarTunel = async () => { chamadas.push('religou'); };
  servico.generation = 7;
  await servico._aoCairOTunel(new Error('caiu'), 7);
  assert.deepStrictEqual(chamadas, [['caiu', 7]]);
  servico.cameraEnabled = true;
  await servico._aoCairOTunel(new Error('caiu'), 7);
  assert.deepStrictEqual(chamadas, [['caiu', 7], 'religou']);
});
