'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarAparelho } = require('../camera/regressao/aparelho-da-regressao');
const { guardarOPacote, instalarOPacoteDaPr, restaurarOPacote, CASA_NO_IPHONE } = require('../camera/regressao/preparo');
const { capturaDe, toqueDe, toquesSemCoordenada } = require('../camera/regressao/toques');
const TOQUES = require('../camera/regressao/toques.json');

const PRONTO = saida => ({ codigo: 0, saida, erro: '' });

function montar(responder, extras = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-aparelho-'));
  const chamadas = [];
  const executar = async (programa, args, opcoes = {}) => {
    chamadas.push({ programa, args, opcoes });
    return responder(programa, args, opcoes);
  };
  const aparelho = criarAparelho({ executar, casa: '/casa', pasta, pastaDoIphoneAuto: '/auto', pastaDasFerramentas: '/ferr', toques: TOQUES, senhaDoSudo: () => 'segredo\n', arquivoDaPagina: path.join(pasta, 'safari.jsonl'), ...extras });
  return { aparelho, chamadas, pasta };
}

test('o modelo vem do aparelho por ssh e só aceita nome de iPhone', async () => {
  const { aparelho, chamadas } = montar(() => PRONTO('iPhone10,2\n'));
  assert.equal(await aparelho.modelo(), 'iPhone10,2');
  assert.deepEqual(chamadas[0].args.slice(0, 2), ['-p', '2222']);
  assert.match(chamadas[0].args.at(-1), /sysctl -n hw\.machine$/);
  assert.match(chamadas[0].args.join(' '), /UserKnownHostsFile=\/casa\/\.ssh\/known_hosts_iphone/);
  const estranho = montar(() => PRONTO('Mac14,2\n'));
  await assert.rejects(estranho.aparelho.modelo(), /modelo do aparelho não reconhecido: Mac14,2/);
});

const ONDE_FICA_NO_IPHONE = { sysctl: '/var/jb/usr/sbin', cat: '/var/jb/usr/bin', ls: '/var/jb/usr/bin', mkdir: '/var/jb/usr/bin', 'dpkg-deb': '/var/jb/usr/bin', uiopen: '/var/jb/usr/bin', killall: '/var/jb/usr/bin' };

const caminhoEPrograma = linha => {
  const achado = /^PATH=(\S+) (\S+)/.exec(linha);
  return { caminho: achado[1].split(':'), programa: achado[2] };
};

test('todo comando mandado ao iPhone sem sudo acha o programa no PATH do jailbreak rootless (sysctl em /var/jb/usr/sbin)', async () => {
  const respostas = { sysctl: 'iPhone10,2\n', cat: '{}', ls: 'IMG_0001.HEIC\n', mkdir: '', 'dpkg-deb': '0.1-42\n', uiopen: '', killall: '' };
  const { aparelho, chamadas } = montar((programa, args) => PRONTO(respostas[caminhoEPrograma(args.at(-1)).programa] ?? ''));
  await aparelho.modelo();
  await aparelho.listarMidia();
  await aparelho.trazerMidiaNova([], /\.heic$/i).catch(() => null);
  await aparelho.abrirPagina('modo=ciclos');
  await aparelho.fechar('WhatsApp');
  const amostras = [];
  aparelho.comecarAAmostrar(amostras);
  await aparelho.pararDeAmostrar();
  await aparelho.noIphone('mkdir -p /var/mobile/.nova-prova-camera');
  await aparelho.noIphone('dpkg-deb -f x.deb Version');
  const linhas = chamadas.filter(({ programa }) => programa === 'ssh').map(({ args }) => caminhoEPrograma(args.at(-1)));
  assert.deepEqual([...new Set(linhas.map(({ programa }) => programa))].sort(), Object.keys(ONDE_FICA_NO_IPHONE).sort());
  for (const { caminho, programa } of linhas) assert.ok(caminho.includes(ONDE_FICA_NO_IPHONE[programa]), `${programa} fica em ${ONDE_FICA_NO_IPHONE[programa]}, fora do PATH ${caminho.join(':')}`);
});

test('o toque chama o iphone.sh com a captura do modelo lido e as coordenadas como texto', async () => {
  const { aparelho, chamadas } = montar(() => PRONTO('iPhone10,1\n'));
  await aparelho.modelo();
  await aparelho.tocar(375, 1100);
  const toque = chamadas.at(-1);
  assert.deepEqual([toque.programa, ...toque.args], ['bash', '/auto/iphone.sh', 'tap', '375', '1100']);
  assert.equal(toque.opcoes.env.IPHONE_SHOT_LARGURA, '750');
  assert.equal(toque.opcoes.env.IPHONE_SHOT_ALTURA, '1334');
});

test('fechar um app manda killall com o nome do processo; sem processo aberto (saída 1) segue, outro erro vira exceção', async () => {
  const { aparelho, chamadas } = montar(() => PRONTO(''));
  await aparelho.fechar('WhatsApp');
  assert.equal(chamadas[0].programa, 'ssh');
  assert.match(chamadas[0].args.at(-1), /^PATH=\S*\/var\/jb\/usr\/bin\S* killall 'WhatsApp'$/);
  const fechado = montar(() => ({ codigo: 1, saida: '', erro: 'No matching processes were found' }));
  await fechado.aparelho.fechar('TikTok');
  const semSsh = montar(() => ({ codigo: 255, saida: '', erro: 'ssh: connect to host 127.0.0.1 port 2222: Connection refused' }));
  await assert.rejects(semSsh.aparelho.fechar('Instagram'), /killall Instagram saiu com 255: ssh: connect to host/);
});

test('comando que sai com erro vira exceção com o final da mensagem', async () => {
  const { aparelho } = montar(() => ({ codigo: 3, saida: '', erro: 'linha 1\nlinha 2\nlinha 3\nlinha 4' }));
  await assert.rejects(aparelho.abrir('com.apple.camera'), /iphone\.sh abrir com\.apple\.camera saiu com 3: linha 2 \| linha 3 \| linha 4/);
});

test('o sudo manda a senha só pela entrada, nunca nos argumentos', async () => {
  const { aparelho, chamadas } = montar(() => PRONTO(''));
  await aparelho.comoRoot('dpkg -i x.deb');
  assert.equal(chamadas[0].opcoes.entrada, 'segredo\n');
  assert.ok(!chamadas[0].args.join(' ').includes('segredo'));
  assert.match(chamadas[0].args.at(-1), /sudo -S -p '' dpkg -i x\.deb$/);
});

test('a mídia nova é a última que não estava na lista de antes e bate com o padrão; vem por scp', async () => {
  const respostas = [PRONTO('/var/mobile/Media/DCIM/100APPLE:\nIMG_0001.HEIC\nIMG_0002.HEIC\nIMG_0003.MOV\n'), PRONTO('/var/mobile/Media/DCIM/100APPLE/IMG_0002.HEIC\n'), PRONTO('')];
  const { aparelho, chamadas, pasta } = montar(() => respostas.shift());
  const local = await aparelho.trazerMidiaNova(['IMG_0001.HEIC'], /\.heic$/i);
  assert.equal(local, path.join(pasta, 'IMG_0002.HEIC'));
  assert.equal(chamadas[2].programa, 'scp');
  assert.equal(chamadas[2].args.at(-2), 'mobile@127.0.0.1:/var/mobile/Media/DCIM/100APPLE/IMG_0002.HEIC');
});

test('sem mídia nova, devolve nulo e não copia nada', async () => {
  const { aparelho, chamadas } = montar(() => PRONTO('IMG_0001.HEIC\n'));
  assert.equal(await aparelho.trazerMidiaNova(['IMG_0001.HEIC'], /\.heic$/i), null);
  assert.equal(chamadas.length, 1);
});

test('a página abre por uiopen em localhost, limpa o resultado de antes e espera a linha chegar', async () => {
  const { aparelho, chamadas, pasta } = montar(() => PRONTO(''));
  const arquivo = path.join(pasta, 'safari.jsonl');
  fs.writeFileSync(arquivo, 'resultado velho\n');
  await aparelho.abrirPagina('modo=ciclos&vezes=1');
  assert.equal(fs.readFileSync(arquivo, 'utf8'), '');
  assert.match(chamadas[0].args.at(-1), /uiopen 'http:\/\/localhost:8765\/pagina-de-prova\.html\?modo=ciclos&vezes=1'$/);
  setTimeout(() => fs.writeFileSync(arquivo, '{"eventos":[]}\n'), 50);
  assert.equal(await aparelho.aguardarPagina(5000), '{"eventos":[]}\n');
  assert.equal(await montar(() => PRONTO('')).aparelho.aguardarPagina(10), '');
});

test('o vigia junta as leituras do estado e a parada ainda faz uma última leitura', async () => {
  let numero = 0;
  const { aparelho } = montar(() => PRONTO(JSON.stringify({ pid: 7, emittedVideo: ++numero })));
  const amostras = [];
  aparelho.comecarAAmostrar(amostras);
  await aparelho.esperar(20);
  await aparelho.pararDeAmostrar();
  assert.ok(amostras.length >= 2);
  assert.ok(amostras.every(leitura => leitura.pid === 7));
});

function aparelhoDePreparo(impressoes, { existentes = ['/', '/var', '/var/mobile'] } = {}) {
  const eventos = [];
  const pastas = new Set(existentes);
  const arquivos = new Set();
  const registrar = nome => async (...args) => {
    eventos.push([nome, ...args]);
    return '';
  };
  const mkdirP = destino => {
    for (let pasta = destino; pasta !== '/'; pasta = path.dirname(pasta)) pastas.add(pasta);
  };
  const executarNoIphone = comando => {
    const achado = /^mkdir -p (\S+) && \{ \[ ! -e (\S+) \] \|\|/.exec(comando);
    if (achado) {
      mkdirP(achado[1]);
      if (arquivos.has(achado[2])) throw new Error('já há reserva de outra rodada');
      return '';
    }
    const simples = /^mkdir (\S+)$/.exec(comando);
    if (simples && !pastas.has(path.dirname(simples[1]))) throw new Error(`mkdir: ${simples[1]}: No such file or directory`);
    return '';
  };
  const aparelho = {
    noIphone: async comando => {
      eventos.push(['noIphone', comando]);
      return executarNoIphone(comando);
    },
    para: async (local, remoto) => {
      eventos.push(['para', local, remoto]);
      if (!pastas.has(path.dirname(remoto))) throw new Error(`scp: ${remoto}: No such file or directory`);
    },
    de: registrar('de'),
    esperar: async () => null,
    comoRoot: async comando => {
      eventos.push(['comoRoot', comando]);
      return comando.includes('IMPRESSAO') ? impressoes.shift() : '';
    },
  };
  return { aparelho, eventos, arquivos };
}

test('guardar: pasta própria com mkdir -p, os três scripts no aparelho, GUARDAR e IMPRESSAO como root, anterior.deb de volta', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-preparo-'));
  const { aparelho, eventos } = aparelhoDePreparo(['0.1-41\nsha256 a\n']);
  const guardado = await guardarOPacote(aparelho, pasta);
  assert.match(eventos[0][1], /^mkdir -p \/var\/mobile\/\.nova-prova-camera && /);
  assert.equal(CASA_NO_IPHONE, '/var/mobile/.nova-prova-camera');
  assert.equal(eventos.filter(([nome]) => nome === 'para').length, 3);
  assert.match(eventos.find(([nome, comando]) => nome === 'comoRoot' && comando.includes('GUARDAR.sh'))[1], /GUARDAR\.sh com\.aquiles\.obsgraph-bridge .* \/var\/tmp\/obs-graph-bridge-control\.json$/);
  assert.equal(guardado.versao, '0.1-41');
  assert.equal(fs.readFileSync(path.join(pasta, 'impressao-antes.txt'), 'utf8'), '0.1-41\nsha256 a\n');
  assert.ok(fs.existsSync(path.join(pasta, 'GUARDAR.sh')));
  assert.deepEqual(eventos.at(-1), ['de', `${CASA_NO_IPHONE}/com.aquiles.obsgraph-bridge-anterior.deb`, path.join(pasta, 'anterior.deb')]);
});

test('guardar com a pasta-mãe do lote ausente funciona: a pasta da prova não depende de /var/mobile/.nova-lote', async () => {
  const { aparelho } = aparelhoDePreparo(['0.1-41\nsha256 a\n'], { existentes: ['/', '/var', '/var/mobile'] });
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-preparo-'));
  await assert.doesNotReject(guardarOPacote(aparelho, pasta));
  assert.ok(!CASA_NO_IPHONE.includes('.nova-lote'));
});

test('o mkdir simples na pasta de dentro do lote falharia sem a pasta-mãe (o defeito que a pasta própria evita)', async () => {
  const { aparelho } = aparelhoDePreparo([]);
  await assert.rejects(aparelho.noIphone('mkdir /var/mobile/.nova-lote/prova-camera'), /No such file or directory/);
});

test('guardar recusa e não copia nada quando já há reserva de outra rodada na pasta', async () => {
  const { aparelho, eventos, arquivos } = aparelhoDePreparo(['0.1-41\n']);
  arquivos.add(`${CASA_NO_IPHONE}/com.aquiles.obsgraph-bridge-anterior.deb`);
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'teste-preparo-'));
  await assert.rejects(guardarOPacote(aparelho, pasta), /já há reserva de outra rodada/);
  assert.equal(eventos.filter(([nome]) => nome === 'para' || nome === 'comoRoot').length, 0);
});

test('restaurar com impressão igual apaga a reserva; com impressão diferente a deixa no aparelho', async () => {
  const igual = aparelhoDePreparo(['0.1-41\nsha256 a\n']);
  const resultado = await restaurarOPacote(igual.aparelho, { impressao: '0.1-41\nsha256 a\n' });
  assert.deepEqual(resultado, { restaurou: true, versaoDepois: '0.1-41' });
  const comandos = igual.eventos.map(([, comando]) => comando);
  assert.match(comandos[0], /dpkg -i .*-anterior\.deb$/);
  assert.ok(comandos.some(comando => /launchctl kickstart -k system\/com\.apple\.mediaserverd/.test(comando)));
  assert.match(comandos.at(-1), /^rm -rf \/var\/mobile\/\.nova-prova-camera$/);
  const diferente = aparelhoDePreparo(['0.1-99\nsha256 b\n']);
  const falha = await restaurarOPacote(diferente.aparelho, { impressao: '0.1-41\nsha256 a\n' });
  assert.deepEqual(falha, { restaurou: false, versaoDepois: '0.1-99' });
  assert.ok(!diferente.eventos.some(([, comando]) => /rm -rf/.test(comando)));
});

test('instalar o pacote da PR copia, confere a versão, instala e reinicia o serviço de mídia', async () => {
  const { aparelho, eventos } = aparelhoDePreparo([], { existentes: ['/', '/var', '/var/mobile', CASA_NO_IPHONE] });
  aparelho.noIphone = async comando => {
    eventos.push(['noIphone', comando]);
    return '0.1-42\n';
  };
  assert.equal(await instalarOPacoteDaPr(aparelho, '/tmp/camera.deb'), '0.1-42');
  assert.deepEqual(eventos.map(([nome]) => nome), ['para', 'noIphone', 'comoRoot', 'comoRoot']);
});

test('toqueDe só devolve ponto quando o valor é um par de números', () => {
  const toques = { m: { captura: [10, 20], toques: { a: [1, 2], b: null, c: [1], d: ['1', '2'] } } };
  assert.deepEqual(toqueDe(toques, 'm', 'a'), { x: 1, y: 2 });
  for (const nome of ['b', 'c', 'd', 'inexistente']) assert.equal(toqueDe(toques, 'm', nome), null);
  assert.equal(toqueDe(toques, 'outro', 'a'), null);
  assert.deepEqual(toquesSemCoordenada(toques, 'm', ['a', 'b', 'c']), ['b', 'c']);
  assert.deepEqual(capturaDe(toques, 'm'), [10, 20]);
  assert.equal(capturaDe(toques, 'outro'), null);
});
