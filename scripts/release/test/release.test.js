'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ehMudancaRelevante, haMudancaRelevante } = require('../mudancas');
const { lerVersao, proximaVersao } = require('../versao');
const { itensQueFaltam, copiarInsumos, OBRIGATORIOS } = require('../insumos');
const { decidir } = require('../decisao');
const { executarRelease } = require('../orquestrar');
const { lerOpcoes, criarRegistro, tomarATrava } = require('../diario');
const { criarPassos } = require('../passos');
const { NOME_DA_TAREFA, comandoDaTarefa, scriptDeRegistro } = require('../registrar-tarefa');
const { montarInsumosDoWindows, instalacaoPadrao, ITENS_DA_INSTALACAO } = require('../montar-insumos-windows');

function comPasta(corpo) {
  return async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-release-teste-'));
    try {
      await corpo(pasta);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  };
}

test('só mudança no código do app conta; docs, testes, markdown e provas não', () => {
  assert.strictEqual(ehMudancaRelevante('app/electron/main.js'), true);
  assert.strictEqual(ehMudancaRelevante('app/dist/assets/index-Dun7lr2S.js'), true);
  assert.strictEqual(ehMudancaRelevante('app/package-lock.json'), true);
  assert.strictEqual(ehMudancaRelevante('app\\electron\\main.js'), true);
  assert.strictEqual(ehMudancaRelevante('docs/adr/0102.md'), false);
  assert.strictEqual(ehMudancaRelevante('app/README.md'), false);
  assert.strictEqual(ehMudancaRelevante('app/electron/services/test/atualizador-mac.test.js'), false);
  assert.strictEqual(ehMudancaRelevante('app/test/android-tools.test.js'), false);
  assert.strictEqual(ehMudancaRelevante('app/electron/services/test/celular-fisico-iphone.palco.js'), false);
  assert.strictEqual(ehMudancaRelevante('scripts/prova/roteiros/394/pacotes.js'), false);
  assert.strictEqual(ehMudancaRelevante('scripts/release/diario.js'), false);
  assert.strictEqual(ehMudancaRelevante('interface/aplicar-patches.py'), false);
  assert.strictEqual(haMudancaRelevante(['docs/a.md', 'app/electron/main.js']), true);
  assert.strictEqual(haMudancaRelevante(['docs/a.md', 'test/x.js']), false);
  assert.strictEqual(haMudancaRelevante([]), false);
});

test('a próxima versão é o maior entre o app e as tags, mais um no último número', () => {
  assert.deepStrictEqual(lerVersao('v1.2.3'), [1, 2, 3]);
  assert.strictEqual(lerVersao('v1.2.3-prova.1'), null);
  assert.strictEqual(lerVersao('rascunho'), null);
  assert.strictEqual(proximaVersao({ versaoDoApp: '1.1.15', tagsDosReleases: [] }), '1.1.16');
  assert.strictEqual(proximaVersao({ versaoDoApp: '1.1.15', tagsDosReleases: ['v1.1.16', 'v1.1.17', 'v1.1.9'] }), '1.1.18');
  assert.strictEqual(proximaVersao({ versaoDoApp: '1.2.0', tagsDosReleases: ['v1.1.40'] }), '1.2.1');
  assert.strictEqual(proximaVersao({ versaoDoApp: '1.1.15', tagsDosReleases: ['v1.1.16-rascunho-mac', 'latest'] }), '1.1.16');
  assert.throws(() => proximaVersao({ versaoDoApp: 'x', tagsDosReleases: [] }), /Nenhuma versão válida/);
});

test('os insumos faltantes são listados por plataforma e a pasta é copiada inteira', comPasta(async (pasta) => {
  const origem = path.join(pasta, 'insumos');
  assert.deepStrictEqual(itensQueFaltam(origem, 'windows'), OBRIGATORIOS.windows);
  OBRIGATORIOS.windows.forEach((item) => {
    const arquivo = path.join(origem, ...item.split('/'));
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, item);
  });
  assert.deepStrictEqual(itensQueFaltam(origem, 'windows'), []);
  assert.deepStrictEqual(itensQueFaltam(origem, 'mac'), OBRIGATORIOS.mac.filter((item) => item !== 'nova-cam-spoofer.apk'));
  assert.throws(() => itensQueFaltam(origem, 'linux'), /Plataforma desconhecida/);
  const destino = path.join(pasta, 'app', 'resources');
  fs.mkdirSync(destino, { recursive: true });
  fs.writeFileSync(path.join(destino, 'velho.txt'), 'x');
  copiarInsumos(origem, destino);
  assert.strictEqual(fs.existsSync(path.join(destino, 'velho.txt')), false);
  assert.strictEqual(fs.readFileSync(path.join(destino, 'cloudflared.exe'), 'utf8'), 'cloudflared.exe');
}));

test('a decisão constrói no primeiro release, com mudança relevante ou quando uma plataforma volta', () => {
  const completo = { windows: true, mac: true };
  const ultimo = { versao: '1.1.16', commit: 'a', plataformas: { windows: true, mac: true } };
  assert.strictEqual(decidir({ ultimo: null, arquivosAlterados: [], insumosCompletos: completo }).construir, true);
  assert.strictEqual(decidir({ ultimo, arquivosAlterados: ['docs/a.md'], insumosCompletos: completo }).construir, false);
  assert.strictEqual(decidir({ ultimo, arquivosAlterados: ['app/electron/main.js'], insumosCompletos: completo }).construir, true);
  const semMac = { ...ultimo, plataformas: { windows: true, mac: false } };
  assert.strictEqual(decidir({ ultimo: semMac, arquivosAlterados: [], insumosCompletos: { windows: true, mac: false } }).construir, false);
  assert.match(decidir({ ultimo: semMac, arquivosAlterados: [], insumosCompletos: completo }).motivo, /sem mac/);
});

function passosFalsos(sobrescrever = {}) {
  const chamadas = [];
  const passos = {
    chamadas,
    prepararFonte: async () => ({ commit: 'c'.repeat(40), versaoDoApp: '1.1.15' }),
    ultimoRelease: async () => null,
    tagsDosReleases: async () => [],
    arquivosAlterados: async () => [],
    itensFaltando: async () => [],
    construir: async (plataforma, dados) => {
      chamadas.push(['construir', plataforma, dados.versao]);
      return [`${plataforma}.arquivo`];
    },
    publicar: async (dados) => chamadas.push(['publicar', dados.rascunho, dados.plataformas, dados.versao]),
    ...sobrescrever,
  };
  return passos;
}

test('sem mudança relevante o job não constrói nem publica', async () => {
  const passos = passosFalsos({
    ultimoRelease: async () => ({ versao: '1.1.16', commit: 'a', plataformas: { windows: true, mac: true } }),
    arquivosAlterados: async () => ['docs/a.md', 'scripts/prova/x.js'],
  });
  const mensagens = [];
  const resultado = await executarRelease({ passos, registrar: (m) => mensagens.push(m) });
  assert.strictEqual(resultado.resultado, 'nada');
  assert.deepStrictEqual(passos.chamadas, []);
  assert.match(mensagens.join('\n'), /nada a fazer/);
});

test('com insumos completos publica um release de verdade com as duas plataformas', async () => {
  const passos = passosFalsos();
  const resultado = await executarRelease({ passos, registrar: () => null });
  assert.deepStrictEqual(resultado.publicadas, ['windows', 'mac']);
  assert.deepStrictEqual(passos.chamadas.filter((c) => c[0] === 'publicar'), [['publicar', false, ['windows', 'mac'], '1.1.16']]);
});

test('plataforma sem insumos vai para rascunho e a outra sai de verdade', async () => {
  const passos = passosFalsos({ itensFaltando: async (plataforma) => (plataforma === 'mac' ? ['ios-tools/bin/iproxy'] : []) });
  const resultado = await executarRelease({ passos, registrar: () => null });
  assert.deepStrictEqual(resultado.publicadas, ['windows']);
  assert.deepStrictEqual(resultado.rascunhos, ['mac']);
  assert.deepStrictEqual(passos.chamadas.filter((c) => c[0] === 'publicar'), [['publicar', false, ['windows'], '1.1.16'], ['publicar', true, ['mac'], '1.1.16']]);
});

test('falha numa plataforma publica a outra e termina com erro dizendo qual falhou', async () => {
  const passos = passosFalsos({
    construir: async (plataforma) => {
      if (plataforma === 'mac') throw new Error('ssh caiu');
      return ['windows.arquivo'];
    },
  });
  const mensagens = [];
  await assert.rejects(executarRelease({ passos, registrar: (m) => mensagens.push(m) }), /mac: ssh caiu/);
  assert.deepStrictEqual(passos.chamadas.filter((c) => c[0] === 'publicar'), [['publicar', false, ['windows'], '1.1.16']]);
  assert.match(mensagens.join('\n'), /FALHA em mac: ssh caiu/);
});

test('--forcar constrói mesmo sem mudança relevante e --versao escolhe a versão e marca como pré-release', async () => {
  const passos = passosFalsos({
    ultimoRelease: async () => ({ versao: '1.1.16', commit: 'a', plataformas: { windows: true, mac: true } }),
    tagsDosReleases: async () => ['v1.1.16'],
  });
  const resultado = await executarRelease({ passos, registrar: () => null, forcar: true, plataformas: ['windows'] });
  assert.strictEqual(resultado.versao, '1.1.17');
  assert.deepStrictEqual(passos.chamadas.filter((c) => c[0] === 'construir'), [['construir', 'windows', '1.1.17']]);
  const pedida = await executarRelease({ passos, registrar: () => null, forcar: true, plataformas: ['windows'], versao: '1.1.17-prova.1' });
  assert.strictEqual(pedida.versao, '1.1.17-prova.1');
});

test('as opções da linha de comando e o log por execução', comPasta(async (pasta) => {
  assert.deepStrictEqual(lerOpcoes([]).plataformas, ['windows', 'mac']);
  const opcoes = lerOpcoes(['--ref', 'agent/x', '--so', 'mac', '--forcar']);
  assert.strictEqual(opcoes.ref, 'agent/x');
  assert.deepStrictEqual(opcoes.plataformas, ['mac']);
  assert.strictEqual(opcoes.forcar, true);
  assert.throws(() => lerOpcoes(['--so', 'linux']), /Plataforma desconhecida/);
  assert.throws(() => lerOpcoes(['--nada']), /Opção desconhecida/);
  const { arquivo, registrar } = criarRegistro(path.join(pasta, 'logs'), () => new Date('2026-12-01T10:00:00Z'));
  const escrito = console.log;
  console.log = () => null;
  try {
    registrar('primeira');
  } finally {
    console.log = escrito;
  }
  assert.match(path.basename(arquivo), /^2026-12-01T10-00-00-000Z\.log$/);
  assert.match(fs.readFileSync(arquivo, 'utf8'), /primeira/);
}));

test('uma segunda execução ao mesmo tempo é recusada e uma trava velha é reaproveitada', comPasta(async (pasta) => {
  const arquivo = path.join(pasta, 'diario.lock');
  const soltar = tomarATrava(arquivo);
  assert.throws(() => tomarATrava(arquivo), /Já há um release em andamento/);
  soltar();
  assert.strictEqual(fs.existsSync(arquivo), false);
  fs.writeFileSync(arquivo, '999999999');
  tomarATrava(arquivo)();
}));

test('os insumos do Windows saem da instalação, sem os navegadores, e a falta de um item é dita', comPasta(async (pasta) => {
  const instalacao = path.join(pasta, 'instalada');
  const recursos = path.join(instalacao, 'resources');
  fs.mkdirSync(path.join(recursos, 'browsers'), { recursive: true });
  assert.throws(() => montarInsumosDoWindows({ instalacao, destino: path.join(pasta, 'saida') }), /não tem: bin, platform-tools/);
  ['bin', 'platform-tools', 'scrcpy'].forEach((pastaDeFerramentas) => fs.mkdirSync(path.join(recursos, pastaDeFerramentas), { recursive: true }));
  ['cloudflared.exe', 'nova-cam-spoofer.apk', 'bin/ffmpeg.exe', 'bin/adb.exe'].forEach((item) => fs.writeFileSync(path.join(recursos, ...item.split('/')), item));
  assert.deepStrictEqual(montarInsumosDoWindows({ instalacao, destino: path.join(pasta, 'saida') }), ITENS_DA_INSTALACAO);
  assert.strictEqual(fs.existsSync(path.join(pasta, 'saida', 'browsers')), false);
  assert.strictEqual(fs.readFileSync(path.join(pasta, 'saida', 'bin', 'adb.exe'), 'utf8'), 'bin/adb.exe');
  assert.throws(() => montarInsumosDoWindows({}), /Uso:/);
}));

test('o último release vem do maior tag publicado e o que falta vem dos arquivos dele', comPasta(async (pasta) => {
  const linhas = [
    { tag: 'v1.1.16', rascunho: false, preRelease: false, arquivos: ['latest.yml', 'latest-mac.yml'] },
    { tag: 'v1.1.17', rascunho: false, preRelease: false, arquivos: ['latest.yml'] },
    { tag: 'v1.1.18', rascunho: true, preRelease: false, arquivos: ['latest.yml'] },
    { tag: 'v1.1.19-rascunho-mac', rascunho: true, preRelease: false, arquivos: [] },
  ].map((linha) => JSON.stringify(linha)).join('\n');
  const comandos = [];
  const executar = async ({ comando, args }) => {
    comandos.push([comando, ...args]);
    if (comando === 'gh') return { saida: linhas };
    return { saida: `${'d'.repeat(40)}\n` };
  };
  const passos = criarPassos({ repositorio: 'o/r', pastas: { cache: pasta, config: pasta }, registrar: () => null, executar });
  const ultimo = await passos.ultimoRelease();
  assert.deepStrictEqual(ultimo, { versao: '1.1.17', commit: 'd'.repeat(40), plataformas: { windows: true, mac: false } });
  assert.deepStrictEqual(await passos.tagsDosReleases(), ['v1.1.16', 'v1.1.17', 'v1.1.18', 'v1.1.19-rascunho-mac']);
  assert.ok(comandos.some((c) => c.join(' ').includes('rev-list -n 1 v1.1.17')));
}));

test('publicar cria o release como rascunho com os arquivos e só então o torna público', comPasta(async (pasta) => {
  const comandos = [];
  const executar = async ({ comando, args }) => {
    comandos.push([comando, ...args]);
    return { saida: '' };
  };
  const passos = criarPassos({ repositorio: 'o/r', pastas: { cache: pasta, config: pasta }, registrar: () => null, executar });
  const artefatos = { windows: ['w1', 'w2'], mac: ['m1'] };
  await passos.publicar({ versao: '1.1.16', commit: 'abc', notas: 'n', rascunho: false, plataformas: ['windows', 'mac'], artefatos });
  assert.deepStrictEqual(comandos[0].slice(0, 4), ['gh', 'release', 'create', 'v1.1.16']);
  assert.ok(comandos[0].includes('--draft'));
  assert.strictEqual(comandos[0][comandos[0].indexOf('--title') + 1], 'Encenario 1.1.16');
  assert.deepStrictEqual(comandos[0].slice(-3), ['w1', 'w2', 'm1']);
  assert.deepStrictEqual(comandos[1].slice(0, 4), ['gh', 'release', 'edit', 'v1.1.16']);
  assert.ok(comandos[1].includes('--draft=false'));
  comandos.length = 0;
  await passos.publicar({ versao: '1.1.16', commit: 'abc', notas: 'n', rascunho: true, plataformas: ['mac'], artefatos });
  assert.strictEqual(comandos.length, 1);
  assert.strictEqual(comandos[0][3], 'v1.1.16-rascunho-mac');
  assert.strictEqual(comandos[0][comandos[0].indexOf('--title') + 1], 'Encenario 1.1.16 (rascunho: mac)');
}));

test('a tarefa agendada atualiza o clone, roda o job só se ele existe e devolve o código de saída', () => {
  const comando = comandoDaTarefa({ fonte: 'C:/pasta com espaco/fonte', node: 'C:/node.exe' });
  assert.match(comando, /fetch origin main/);
  assert.match(comando, /checkout --detach FETCH_HEAD/);
  assert.match(comando, /Test-Path .*diario.js/);
  assert.ok(comando.includes('exit $LASTEXITCODE'));
  const script = scriptDeRegistro({ fonte: 'C:/fonte', node: 'C:/node.exe', horario: '06:30', usuario: 'quem' });
  assert.match(script, new RegExp(NOME_DA_TAREFA));
  assert.match(script, /-Daily -At '06:30'/);
  assert.match(script, /-StartWhenAvailable/);
  assert.match(script, /-LogonType Interactive/);
  assert.match(script, /-UserId 'quem'/);
});

test('o build do Mac baixa, confere e assina o Encenario-AppleSilicon-<versão>.zip, e o script do Mac procura o Encenario.app', comPasta(async (pasta) => {
  const crypto = require('crypto');
  const { gerarParDeChaves } = require('../../../app/electron/services/atualizador-mac-assinatura');
  const chave = path.join(pasta, 'chave.pem');
  fs.writeFileSync(chave, gerarParDeChaves().privateKey);
  const conteudo = { 'Encenario-AppleSilicon-1.2.3.zip': 'zip', 'latest-mac.yml': 'yml' };
  const soma = (texto) => crypto.createHash('sha256').update(texto).digest('hex');
  const executar = async ({ args, saidaParaArquivo }) => {
    if (saidaParaArquivo) {
      const nome = Object.keys(conteudo).find((candidato) => args.join(' ').includes(candidato));
      fs.writeFileSync(saidaParaArquivo, conteudo[nome]);
      return { saida: '' };
    }
    return { saida: Object.entries(conteudo).map(([nome, texto]) => `SHA256 ${soma(texto)}  ${nome}`).join('\n') };
  };
  const passos = criarPassos({ repositorio: 'o/r', pastas: { cache: pasta, config: pasta }, arquivoDaChavePrivada: chave, registrar: () => null, executar });
  const arquivos = await passos.construir('mac', { versao: '1.2.3', commit: 'c' });
  assert.deepStrictEqual(arquivos.map((arquivo) => path.basename(arquivo)), ['Encenario-AppleSilicon-1.2.3.zip', 'Encenario-AppleSilicon-1.2.3.zip.sig', 'latest-mac.yml']);
  const script = fs.readFileSync(path.join(__dirname, '..', 'construir-mac.sh'), 'utf8');
  assert.match(script, /"\$saida\/mac-arm64\/Encenario\.app\/Contents\//);
  assert.match(script, /shasum -a 256 "Encenario-AppleSilicon-\$versao\.zip"/);
}));

test('os insumos do Windows saem da instalação em Programs\\Nova AI, de quem atualizou, ou em Programs\\Encenario, da instalação limpa', () => {
  const programas = path.join('C:', 'Programs');
  const antiga = path.join(programas, 'Nova AI');
  const nova = path.join(programas, 'Encenario');
  assert.strictEqual(instalacaoPadrao({ programas, existe: (pasta) => pasta === antiga }), antiga);
  assert.strictEqual(instalacaoPadrao({ programas, existe: (pasta) => pasta === nova }), nova);
  assert.strictEqual(instalacaoPadrao({ programas, existe: () => false }), antiga);
});
