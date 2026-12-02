'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { devolverOAparelho, diferencas, instalarOHead, pacotesTocados, preverificar } = require('../prova-do-iphone');
const { CONFERIR_O_PACOTE, GUARDAR, GUARDAR_SO_A_CONFIGURACAO, IMPRESSAO, PID_DO_PROCESSO } = require('../scripts-do-aparelho');

const pronto = { codigo: 0, saida: '', erro: '' };

const versaoDoCaminho = remoto => /-(main|head|anterior)\.deb$/.exec(remoto)[1];

function instalarNoFalso({ estado, falhaNoHead }, remoto) {
  estado.instalacoes.push(remoto);
  estado.versao = versaoDoCaminho(remoto).replace('anterior', 'antes');
  return estado.versao === 'head' && falhaNoHead ? { codigo: 1, saida: '', erro: 'dpkg: erro' } : pronto;
}

function reiniciarNoFalso({ estado }) {
  estado.pid += 1;
  return pronto;
}

function reiniciarAMidiaNoFalso({ estado }, argv) {
  estado.recargas.push(argv.join(' '));
  if (!estado.midiaPresa) estado.pidDaMidia += 1;
  return pronto;
}

const comSaida = saida => ({ ...pronto, saida });

const respostaDoProxy = ({ estado, respostaDoHead }, argv) => ({ ...comSaida(`resposta ${estado.versao === 'head' ? respostaDoHead : 'igual'}\n`), codigo: argv[2] === 'check' ? 5 : 0 });

const springBoardDoFalso = ({ estado }) => comSaida(`${estado.pid} /System/Library/CoreServices/SpringBoard.app/SpringBoard\n`);

const RESPONDEDORES = [
  [argv => argv[2] === CONFERIR_O_PACOTE, ({ estado }) => comSaida(`hash-${estado.versao}\n`)],
  [argv => argv[2] === IMPRESSAO, ({ estado }) => comSaida(estado.versao === 'ausente' ? 'pacote ausente com.aquiles.novaproxy\n' : `versao ${estado.versao}\n`)],
  [argv => argv[0] === '/var/jb/usr/bin/dpkg' && argv[1] === '-P', ({ estado }, argv) => { estado.remocoes.push(argv[2]); estado.versao = 'ausente'; return pronto; }],
  [argv => argv[0] === '/var/jb/usr/bin/dpkg', (contexto, argv) => instalarNoFalso(contexto, argv[2])],
  [argv => argv[0] === '/var/jb/usr/bin/dpkg-deb', (_, argv) => comSaida(`v-${versaoDoCaminho(argv[2])}\n`)],
  [argv => argv[0] === '/var/jb/usr/bin/dpkg-query', ({ estado }) => comSaida(`v-${estado.versao.replace('antes', 'anterior')}\n`)],
  [argv => argv[0] === 'killall', reiniciarNoFalso],
  [argv => argv[0] === '/var/jb/bin/launchctl', reiniciarAMidiaNoFalso],
  [argv => argv[2] === PID_DO_PROCESSO, ({ estado }, argv) => comSaida(`${estado.pidDaMidia} /usr/sbin/${argv[4]}\n`)],
  [argv => argv.join(' ').startsWith('sh -c ps'), springBoardDoFalso],
  [argv => argv[0] === '/var/jb/usr/bin/novaproxy', respostaDoProxy],
];

function criarAparelhoFalso({ respostaDoHead = 'igual', falhaNoHead = false, ausente = false, midiaPresa = false } = {}) {
  const contexto = { estado: { versao: ausente ? 'ausente' : 'antes', pid: 100, pidDaMidia: 500, midiaPresa, instalacoes: [], remocoes: [], recargas: [] }, respostaDoHead, falhaNoHead };
  const chamadas = [];
  const ssh = async (argv, opcoes = {}) => {
    chamadas.push({ argv, opcoes });
    const achado = RESPONDEDORES.find(([serve]) => serve(argv));
    return achado ? achado[1](contexto, argv) : pronto;
  };
  return { estado: contexto.estado, chamadas, aparelho: { ssh, pasta: '/var/mobile/.nova-lote', paraOAparelho: async () => pronto, doAparelho: async () => pronto } };
}

function criarContexto(aparelho) {
  const guardados = [];
  const maquina = { caminho: path.posix };
  return { aparelho, maquina, pasta: '/tmp/lote', espera: 0, debs: { main: '/tmp/lote/pacotes-main', head: '/tmp/lote/pacotes-pr-5' }, evidencia: { guardarArquivo: async (de, para) => guardados.push([de, para]) }, guardados };
}

async function provarOIphone(contexto, nomes) {
  const { itens, guardados } = await instalarOHead(contexto, nomes);
  return [...itens, ...await devolverOAparelho(contexto, guardados)];
}

test('pacotesTocados: só os pacotes cujas pastas a PR mexeu', () => {
  assert.deepEqual(pacotesTocados(['iphone/camera/Tweak.x', 'iphone/README.md', 'app/main.js']), ['camera']);
  assert.deepEqual(pacotesTocados(['iphone/proxy/tool/main.m', 'iphone/modelo/Tweak.m']), ['proxy', 'modelo']);
  assert.deepEqual(pacotesTocados(['app/main.js']), []);
});

test('diferencas: compara código de saída, saída e erro comando a comando', () => {
  const igual = { comando: 'a b c', codigo: 0, saida: 'x', erro: '' };
  assert.deepEqual(diferencas([igual], [{ ...igual }]), []);
  assert.deepEqual(diferencas([igual], [{ ...igual, saida: 'y' }]), ['comando 1 (a b c) respondeu diferente']);
  assert.deepEqual(diferencas([igual], [{ ...igual, codigo: 1 }]), ['comando 1 (a b c) respondeu diferente']);
  const falhou = { ...igual, codigo: 1, erro: 'sem conexão' };
  assert.deepEqual(diferencas([falhou], [falhou]), ['comando 1 (a b c) saiu com 1 na main e no head, e o esperado é 0']);
  const falhaPrevista = { ...falhou, codigo: 5, esperado: 5 };
  assert.deepEqual(diferencas([falhaPrevista], [{ ...falhaPrevista }]), []);
  assert.deepEqual(diferencas([{ ...falhaPrevista, codigo: 0 }], [{ ...falhaPrevista, codigo: 0 }]), ['comando 1 (a b c) saiu com 0 na main e no head, e o esperado é 5']);
  assert.deepEqual(diferencas([igual], []), ['comando 1 (a b c) respondeu diferente']);
});

test('preverificar: o iPhone que não responde ao ssh vira motivo, sem exceção', async () => {
  const mudo = { ssh: async () => ({ codigo: 255, saida: '', erro: 'Connection refused' }), pasta: '/x' };
  assert.deepEqual(await preverificar(mudo), { ok: false, detalhe: 'o iPhone não respondeu ao ssh: Connection refused' });
  const vivo = { ssh: async () => ({ codigo: 0, saida: 'iPhone10,2\n', erro: '' }), pasta: '/x' };
  assert.deepEqual(await preverificar(vivo), { ok: true, detalhe: 'iPhone10,2' });
  const ocupado = { ...vivo, ssh: async argv => (argv[0] === 'mkdir' ? { ...pronto, codigo: 1 } : pronto) };
  assert.match((await preverificar(ocupado)).detalhe, /nenhuma reserva existente foi alterada/);
});

test('provarOIphone: instala a main e o head, compara, respring e devolve o estado anterior (impressão igual)', async () => {
  const { aparelho, estado } = criarAparelhoFalso();
  const itens = await provarOIphone(criarContexto(aparelho), ['proxy']);
  assert.equal(itens[0].detalhe, '6 comandos iguais à main; instalou v-head (build hash-head) no lugar da v-main (build hash-main)');
  assert.deepEqual(itens.map(item => [item.nome, item.estado]), [
    ['iPhone proxy: o pacote do head instala e os comandos respondem igual à main', 'passou'],
    ['iPhone: o respring volta com o head instalado', 'passou'],
    ['iPhone proxy: volta ao estado anterior', 'passou'],
  ]);
  assert.deepEqual(estado.instalacoes.map(remoto => path.posix.basename(remoto)), ['proxy-main.deb', 'proxy-head.deb', 'com.aquiles.novaproxy-anterior.deb']);
  assert.equal(estado.versao, 'antes');
  assert.equal(estado.pid, 101);
});

test('provarOIphone: aparelho sem o pacote instalado (iPhone limpo): não guarda .deb, prova main e head e volta removendo o pacote', async () => {
  const { aparelho, estado, chamadas } = criarAparelhoFalso({ ausente: true });
  const contexto = criarContexto(aparelho);
  const itens = await provarOIphone(contexto, ['proxy']);
  assert.deepEqual(itens.map(item => [item.nome, item.estado]), [
    ['iPhone proxy: o pacote do head instala e os comandos respondem igual à main', 'passou'],
    ['iPhone: o respring volta com o head instalado', 'passou'],
    ['iPhone proxy: volta ao estado anterior', 'passou'],
  ]);
  assert.match(itens[2].detalhe, /o pacote não estava instalado: foi removido/);
  assert.deepEqual(estado.instalacoes.map(remoto => path.posix.basename(remoto)), ['proxy-main.deb', 'proxy-head.deb']);
  assert.deepEqual(estado.remocoes, ['com.aquiles.novaproxy']);
  assert.equal(estado.versao, 'ausente');
  assert.deepEqual(contexto.guardados, []);
  assert.ok(chamadas.some(({ argv }) => argv[2] === GUARDAR_SO_A_CONFIGURACAO));
  assert.ok(!chamadas.some(({ argv }) => argv[2] === GUARDAR));
});

test('provarOIphone: se a remoção do pacote que não existia antes falha, o item falha e a reserva fica no aparelho', async () => {
  const { aparelho } = criarAparelhoFalso({ ausente: true });
  const ssh = aparelho.ssh;
  aparelho.ssh = async (argv, opcoes) => (argv[1] === '-P' ? { codigo: 1, saida: '', erro: 'dpkg: erro' } : ssh(argv, opcoes));
  const itens = await provarOIphone(criarContexto(aparelho), ['proxy']);
  assert.equal(itens.at(-1).estado, 'falhou');
  assert.equal(itens.at(-1).reservaPendente, true);
  assert.match(itens.at(-1).detalhe, /devolver proxy saiu com 1/);
});

test('provarOIphone: comando que responde diferente no head reprova o pacote e ainda devolve o aparelho', async () => {
  const { aparelho, estado } = criarAparelhoFalso({ respostaDoHead: 'mudou' });
  const itens = await provarOIphone(criarContexto(aparelho), ['proxy']);
  assert.equal(itens[0].estado, 'falhou');
  assert.match(itens[0].detalhe, /comando 1 \(\/var\/jb\/usr\/bin\/novaproxy proxy status\) respondeu diferente/);
  assert.match(itens[0].head, /resposta mudou/);
  assert.match(itens[0].main, /resposta igual/);
  assert.equal(estado.versao, 'antes');
});

test('provarOIphone: se o head não instala, a prova para, o pacote anterior volta e o item diz o motivo', async () => {
  const { aparelho, estado } = criarAparelhoFalso({ falhaNoHead: true });
  const itens = await provarOIphone(criarContexto(aparelho), ['camera']);
  assert.equal(itens[0].estado, 'falhou');
  assert.match(itens[0].detalhe, /instalar camera \(head\) saiu com 1: dpkg: erro/);
  assert.equal(itens.at(-1).nome, 'iPhone camera: volta ao estado anterior');
  assert.equal(itens.at(-1).estado, 'passou');
  assert.equal(estado.versao, 'antes');
});

test('provarOIphone: o pacote que o aparelho diz ter instalado tem de ser o do deb', async () => {
  const { aparelho } = criarAparelhoFalso();
  const original = aparelho.ssh;
  aparelho.ssh = async (argv, opcoes) => (argv[0] === '/var/jb/usr/bin/dpkg-query' ? { ...pronto, saida: 'v-velha\n' } : original(argv, opcoes));
  const itens = await provarOIphone(criarContexto(aparelho), ['camera']);
  assert.equal(itens[0].estado, 'falhou');
  assert.match(itens[0].detalhe, /o deb é da versão "v-main" e o aparelho ficou com "v-velha"/);
});

test('provarOIphone: o aparelho que não volta igual é reprovado em "volta ao estado anterior"', async () => {
  const { aparelho, estado } = criarAparelhoFalso();
  const original = aparelho.ssh;
  let impressoes = 0;
  const contaImpressao = argv => argv[2] === IMPRESSAO && ++impressoes === 2;
  aparelho.ssh = async (argv, opcoes) => {
    const resposta = await original(argv, opcoes);
    return contaImpressao(argv) ? { ...resposta, saida: 'versao diferente\n' } : resposta;
  };
  const itens = await provarOIphone(criarContexto(aparelho), ['camera']);
  assert.equal(itens.at(-1).estado, 'falhou');
  assert.match(itens.at(-1).detalhe, /difere da de antes/);
  assert.equal(itens.at(-1).reservaPendente, true);
  assert.equal(estado.versao, 'antes');
});

test('provarOIphone: guarda o pacote anterior na evidência antes de mexer', async () => {
  const { aparelho } = criarAparelhoFalso();
  const contexto = criarContexto(aparelho);
  await provarOIphone(contexto, ['camera']);
  assert.deepEqual(contexto.guardados, [['/tmp/lote/camera-anterior.deb', 'iphone/camera-anterior.deb']]);
});

test('instalarOHead: deixa o pacote do head instalado e só devolverOAparelho põe o anterior de volta', async () => {
  const { aparelho, estado } = criarAparelhoFalso();
  const contexto = criarContexto(aparelho);
  const { itens, guardados } = await instalarOHead(contexto, ['camera']);
  assert.deepEqual(itens.map(item => item.estado), ['passou', 'passou']);
  assert.equal(estado.versao, 'head');
  assert.deepEqual(estado.instalacoes.map(remoto => path.posix.basename(remoto)), ['camera-main.deb', 'camera-head.deb']);
  const devolvidos = await devolverOAparelho(contexto, guardados);
  assert.deepEqual(devolvidos.map(item => [item.nome, item.estado]), [['iPhone camera: volta ao estado anterior', 'passou']]);
  assert.equal(estado.versao, 'antes');
});

function comAMesmaVersao(aparelho) {
  const original = aparelho.ssh;
  aparelho.ssh = async (argv, opcoes) => {
    const resposta = await original(argv, opcoes);
    return ['/var/jb/usr/bin/dpkg-deb', '/var/jb/usr/bin/dpkg-query'].includes(argv[0]) ? { ...resposta, saida: '0.1-41\n' } : resposta;
  };
}

test('conferência: com a main e o head na mesma versão, o item mostra o build de cada um, tirado dos arquivos instalados', async () => {
  const { aparelho, chamadas } = criarAparelhoFalso();
  comAMesmaVersao(aparelho);
  const { itens } = await instalarOHead(criarContexto(aparelho), ['camera']);
  assert.equal(itens[0].estado, 'passou');
  assert.equal(itens[0].detalhe, '0 comandos iguais à main; instalou 0.1-41 (build hash-head) no lugar da 0.1-41 (build hash-main)');
  const conferida = chamadas.find(({ argv }) => argv[2] === CONFERIR_O_PACOTE);
  assert.deepEqual(conferida.argv.slice(4), ['com.aquiles.obsgraph-bridge', '/var/mobile/.nova-lote/camera-main.deb', '/var/mobile/.nova-lote/camera-main.deb.conferencia']);
  assert.equal(conferida.opcoes.sudo, true);
});

test('conferência: arquivo instalado diferente do deb reprova mesmo com o número da versão igual', async () => {
  const { aparelho } = criarAparelhoFalso();
  comAMesmaVersao(aparelho);
  const comAMesma = aparelho.ssh;
  aparelho.ssh = async (argv, opcoes) => {
    const resposta = await comAMesma(argv, opcoes);
    const doHead = argv[2] === CONFERIR_O_PACOTE && argv[5].endsWith('camera-head.deb');
    return doHead ? { codigo: 4, saida: '', erro: 'o arquivo /var/jb/Library/MobileSubstrate/DynamicLibraries/ObsGraphBridge.dylib instalado difere do deb\n' } : resposta;
  };
  const { itens } = await instalarOHead(criarContexto(aparelho), ['camera']);
  assert.equal(itens[0].estado, 'falhou');
  assert.match(itens[0].detalhe, /conferir os arquivos de camera contra o deb saiu com 4: o arquivo .*ObsGraphBridge.dylib instalado difere do deb/);
});

test('camera: depois de cada dpkg -i o mediaserverd é reiniciado, para o head medido ser o código carregado e não só o arquivo em disco', async () => {
  const { aparelho, estado, chamadas } = criarAparelhoFalso();
  const itens = await provarOIphone(criarContexto(aparelho), ['camera']);
  assert.deepEqual(itens.map(item => item.estado), ['passou', 'passou', 'passou']);
  assert.equal(estado.recargas.length, 3);
  assert.equal(estado.recargas[0], '/var/jb/bin/launchctl kickstart -k system/com.apple.mediaserverd');
  assert.equal(estado.pidDaMidia, 503);
  const recarga = chamadas.find(({ argv }) => argv[0] === '/var/jb/bin/launchctl');
  assert.equal(recarga.opcoes.sudo, true);
  const ordem = chamadas.map(({ argv }) => argv[0]).filter(programa => ['/var/jb/usr/bin/dpkg', '/var/jb/bin/launchctl'].includes(programa));
  assert.deepEqual(ordem, ['/var/jb/usr/bin/dpkg', '/var/jb/bin/launchctl', '/var/jb/usr/bin/dpkg', '/var/jb/bin/launchctl', '/var/jb/usr/bin/dpkg', '/var/jb/bin/launchctl']);
});

test('camera: o mediaserverd que não volta com outro pid reprova a instalação e o aparelho ainda é devolvido', async () => {
  const { aparelho, estado } = criarAparelhoFalso({ midiaPresa: true });
  const itens = await provarOIphone(criarContexto(aparelho), ['camera']);
  assert.equal(itens[0].estado, 'falhou');
  assert.match(itens[0].detalhe, /recarregar camera: o mediaserverd não voltou com outro pid \(antes 500\)/);
  assert.equal(itens.at(-1).nome, 'iPhone camera: volta ao estado anterior');
  assert.equal(estado.versao, 'antes');
});

test('proxy: pacote sem recarga não reinicia processo nenhum', async () => {
  const { aparelho, estado } = criarAparelhoFalso();
  await provarOIphone(criarContexto(aparelho), ['proxy']);
  assert.deepEqual(estado.recargas, []);
});
