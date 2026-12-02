'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const {
  AcompanhanteTermico,
  ARQUIVO_DO_ESTADO_TERMICO,
  TEMPOS,
  cameraAbertaNoEstado,
  comandoParaGravarControle,
  estadoTermicoPorTempo,
  gravadorPorSsh,
} = require('../cam-live-iphone-termico');
const { RecuperacaoDaCamera } = require('../cam-live-iphone-recuperacao');

const ABERTA = { sessions: [{ running: true, video: true }] };
const FECHADA = { sessions: [{ running: false, video: false }] };
const SEM_SESSAO = { sessions: [] };

function acompanhante(opcoes = {}) {
  const gravacoes = [];
  const gravar = async (controle) => {
    if (opcoes.falha) throw new Error('ssh caiu');
    gravacoes.push(controle);
  };
  return { gravacoes, acompanhante: new AcompanhanteTermico({ gravar, tempos: opcoes.tempos }) };
}

test('curva: 0 antes dos 35 s, 1 de 35 s a 254 s, 2 a partir dos 255 s', () => {
  const casos = [[0, 0], [1, 0], [34.9, 0], [35, 1], [60, 1], [254.9, 1], [255, 2], [600, 2], [86400, 2]];
  for (const [segundos, esperado] of casos) assert.strictEqual(estadoTermicoPorTempo(segundos), esperado, `${segundos} s`);
});

test('curva: tempo inválido ou negativo fica em 0', () => {
  for (const invalido of [-5, NaN, undefined, null]) assert.strictEqual(estadoTermicoPorTempo(invalido), 0);
});

test('câmera aberta: só vale sessão com running verdadeiro; estado sem sessões ou quebrado conta como fechada', () => {
  assert.strictEqual(cameraAbertaNoEstado(ABERTA), true);
  assert.strictEqual(cameraAbertaNoEstado({ sessions: [{ running: false }, { running: true }] }), true);
  for (const estado of [FECHADA, SEM_SESSAO, {}, null, undefined, { sessions: 'x' }, { sessions: [null] }, { sessions: [{ running: 'true' }] }]) {
    assert.strictEqual(cameraAbertaNoEstado(estado), false);
  }
});

test('comando: grava o arquivo ao lado e troca por mv, com o JSON do controle entre aspas simples', () => {
  const comando = comandoParaGravarControle({ enabled: true, thermalState: 1, validForSeconds: 90 });
  assert.strictEqual(
    comando,
    'umask 022; printf %s \'{"enabled":true,"thermalState":1,"validForSeconds":90}\' > /var/tmp/nova-thermal-control.json.nova-next && mv /var/tmp/nova-thermal-control.json.nova-next /var/tmp/nova-thermal-control.json',
  );
});

test('gravador: manda o comando ao iPhone e recusa a resposta que não veio ok', async () => {
  const enviados = [];
  const gravar = gravadorPorSsh(() => ({ iosSsh: async (comando) => { enviados.push(comando); return { ok: true }; } }));
  await gravar({ enabled: false });
  assert.strictEqual(enviados.length, 1);
  assert.match(enviados[0], /printf %s '\{"enabled":false\}'/);
  const recusado = gravadorPorSsh(() => ({ iosSsh: async () => ({ ok: false }) }));
  await assert.rejects(recusado({ enabled: false }), /estado térmico/);
  const semResposta = gravadorPorSsh(() => ({ iosSsh: async () => null }));
  await assert.rejects(semResposta({ enabled: false }), /estado térmico/);
});

test('sessão: sobe a 1 aos 35 s e a 2 aos 255 s da câmera aberta e volta a 0 depois que ela fecha', async () => {
  const { gravacoes, acompanhante: termico } = acompanhante();
  const linha = [];
  for (let segundos = 0; segundos <= 700; segundos += 5) {
    const estado = segundos < 600 ? ABERTA : FECHADA;
    await termico.observar(estado, segundos * 1000);
    linha.push([segundos, gravacoes[gravacoes.length - 1].thermalState]);
  }
  const lido = (segundos) => linha.find(([instante]) => instante === segundos)[1];
  assert.strictEqual(lido(0), 0);
  assert.strictEqual(lido(30), 0);
  assert.strictEqual(lido(35), 1);
  assert.strictEqual(lido(250), 1);
  assert.strictEqual(lido(255), 2);
  assert.strictEqual(lido(595), 2);
  assert.strictEqual(lido(600), 2);
  assert.strictEqual(lido(605), 0);
  assert.strictEqual(lido(700), 0);
  assert.ok(gravacoes.every((controle) => controle.enabled === true && controle.validForSeconds === 90));
});

test('sessão: o valor lido pelo app fica dentro da faixa de 5 s em volta de 35 s e de 255 s da câmera real', async () => {
  const { gravacoes, acompanhante: termico } = acompanhante();
  const mudancas = [];
  let anterior = null;
  for (let segundos = 0; segundos <= 400; segundos += 5) {
    await termico.observar(ABERTA, segundos * 1000);
    const atual = gravacoes[gravacoes.length - 1].thermalState;
    if (atual !== anterior) mudancas.push([segundos, atual]);
    anterior = atual;
  }
  assert.deepStrictEqual(mudancas, [[0, 0], [35, 1], [255, 2]]);
});

test('sessão: só grava quando o valor muda ou a cada 30 s para renovar a validade', async () => {
  const { gravacoes, acompanhante: termico } = acompanhante();
  for (let segundos = 0; segundos < 30; segundos += 5) await termico.observar(FECHADA, segundos * 1000);
  assert.strictEqual(gravacoes.length, 1);
  await termico.observar(FECHADA, 30000);
  assert.strictEqual(gravacoes.length, 2);
  await termico.observar(FECHADA, 35000);
  assert.strictEqual(gravacoes.length, 2);
});

test('sessão: câmera que pisca por menos de 10 s (troca de câmera) não zera a curva; a que some por 10 s zera', async () => {
  const { gravacoes, acompanhante: termico } = acompanhante();
  await termico.observar(ABERTA, 0);
  await termico.observar(ABERTA, 40000);
  assert.strictEqual(gravacoes[gravacoes.length - 1].thermalState, 1);
  await termico.observar(FECHADA, 45000);
  await termico.observar(ABERTA, 50000);
  await termico.observar(ABERTA, 260000);
  assert.strictEqual(gravacoes[gravacoes.length - 1].thermalState, 2);
  await termico.observar(FECHADA, 265000);
  await termico.observar(FECHADA, 275000);
  assert.strictEqual(gravacoes[gravacoes.length - 1].thermalState, 0);
  await termico.observar(ABERTA, 280000);
  await termico.observar(ABERTA, 300000);
  assert.strictEqual(gravacoes[gravacoes.length - 1].thermalState, 0);
  await termico.observar(ABERTA, 316000);
  assert.strictEqual(gravacoes[gravacoes.length - 1].thermalState, 1);
});

test('sessão: a gravação que falha não conta como feita e a próxima leitura tenta de novo', async () => {
  let falhar = true;
  const gravacoes = [];
  const gravar = async (controle) => {
    if (falhar) throw new Error('ssh caiu');
    gravacoes.push(controle);
  };
  const termico = new AcompanhanteTermico({ gravar });
  await assert.rejects(termico.observar(ABERTA, 0), /ssh caiu/);
  falhar = false;
  await termico.observar(ABERTA, 5000);
  assert.deepStrictEqual(gravacoes, [{ enabled: true, thermalState: 0, validForSeconds: 90 }]);
});

test('encerrar: devolve o estado real do iPhone (enabled false) uma vez só e recomeça a contagem na próxima sessão', async () => {
  const { gravacoes, acompanhante: termico } = acompanhante();
  await termico.observar(ABERTA, 0);
  await termico.observar(ABERTA, 300000);
  assert.strictEqual(gravacoes[gravacoes.length - 1].thermalState, 2);
  await termico.encerrar();
  assert.deepStrictEqual(gravacoes[gravacoes.length - 1], { enabled: false });
  const total = gravacoes.length;
  await termico.encerrar();
  assert.strictEqual(gravacoes.length, total);
  await termico.observar(ABERTA, 310000);
  assert.strictEqual(gravacoes[gravacoes.length - 1].thermalState, 0);
});

test('encerrar: sem nada gravado antes não escreve nada no iPhone', async () => {
  const { gravacoes, acompanhante: termico } = acompanhante();
  await termico.encerrar();
  assert.deepStrictEqual(gravacoes, []);
});

function servicoFalso(estados) {
  const comandos = [];
  const servico = {
    mobile: { iosSsh: async (comando) => { comandos.push(comando); return { ok: true, stdout: '' }; } },
    _readState: async () => estados.shift(),
  };
  return { servico, comandos };
}

const controlesGravados = (comandos) => comandos
  .map((comando) => /printf %s '(.*?)' >/.exec(comando))
  .filter(Boolean)
  .map((achado) => JSON.parse(achado[1]));

test('vigia da câmera: cada leitura do estado da ponte alimenta a curva e fechar a injeção devolve o estado real', async () => {
  const relogio = { agora: 0 };
  const estados = [{ ...ABERTA }, { ...ABERTA }, { ...ABERTA }, { ...ABERTA }];
  const { servico, comandos } = servicoFalso(estados);
  const recuperacao = new RecuperacaoDaCamera(servico, { agora: () => relogio.agora });
  recuperacao.acompanhar(true, async () => {});
  try {
    for (const instante of [0, 40000, 260000]) {
      relogio.agora = instante;
      await recuperacao.passo();
    }
  } finally {
    recuperacao.acompanhar(false);
  }
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepStrictEqual(controlesGravados(comandos).map((controle) => controle.thermalState), [0, 1, 2, undefined]);
  assert.deepStrictEqual(controlesGravados(comandos).pop(), { enabled: false });
});

test('vigia da câmera: o iPhone que recusa a gravação térmica não impede a vigia da marca de falha de reiniciar o serviço de mídia', async () => {
  const relogio = { agora: 0 };
  const estado = { ...ABERTA, faulted: true, hooksReady: true, enabled: true, faultsCleared: 0 };
  const comandos = [];
  const servico = {
    status: '',
    error: '',
    _emit() {},
    _rotuloDoStatus: () => 'AO VIVO',
    _readState: async () => estado,
    mobile: {
      iosSsh: async (comando) => {
        comandos.push(comando);
        if (/printf/.test(comando)) throw new Error('ssh caiu');
        estado.faulted = false;
        return { ok: true, stdout: '' };
      },
    },
  };
  const esperar = async (ms) => { relogio.agora += ms; };
  const recuperacao = new RecuperacaoDaCamera(servico, { agora: () => relogio.agora, esperar });
  recuperacao.acompanhar(true, async () => {});
  try {
    await recuperacao.passo();
    relogio.agora = 25000;
    await recuperacao.passo();
  } finally {
    recuperacao.parar();
  }
  assert.strictEqual(comandos.filter((comando) => /kickstart/.test(comando)).length, 1);
});

const PASTA_DO_TWEAK = path.join(__dirname, '..', '..', '..', '..', 'iphone', 'modelo');
const lerDoTweak = (relativo) => fs.readFileSync(path.join(PASTA_DO_TWEAK, relativo), 'utf8');

test('contrato com o tweak: o mesmo arquivo, as mesmas chaves e o prazo da renovação cabe na validade', () => {
  assert.ok(lerDoTweak('termico/Controle.m').includes(`@"${ARQUIVO_DO_ESTADO_TERMICO}"`));
  const decisao = lerDoTweak('termico/Decisao.m');
  for (const chave of ['enabled', 'thermalState', 'validForSeconds']) assert.ok(decisao.includes(`@"${chave}"`), chave);
  const controle = JSON.parse(comandoParaGravarControle({ enabled: true, thermalState: 1, validForSeconds: 90 }).match(/printf %s '(.*)' >/)[1]);
  assert.deepStrictEqual(Object.keys(controle).sort(), ['enabled', 'thermalState', 'validForSeconds']);
  assert.ok(TEMPOS.renovacaoMs * 2 < TEMPOS.validadeSegundos * 1000);
});

test('contrato com o tweak: só TikTok, Instagram e WhatsApp, num dylib à parte do spoof de modelo', () => {
  const filtro = lerDoTweak('NovaThermal.plist');
  const bundles = [...filtro.matchAll(/<string>([^<]+)<\/string>/g)].map((achado) => achado[1]);
  assert.deepStrictEqual(bundles, ['com.zhiliaoapp.musically', 'com.burbn.instagram', 'net.whatsapp.WhatsApp']);
  const modelo = lerDoTweak('NovaModel.plist');
  assert.ok(!bundles.some((bundle) => modelo.includes(bundle)));
  const makefile = lerDoTweak('Makefile');
  assert.match(makefile, /^TWEAK_NAME = NovaModel NovaThermal$/m);
  assert.match(makefile, /^NovaThermal_FILES = termico\/Tweak\.m termico\/Controle\.m termico\/Decisao\.m$/m);
});
