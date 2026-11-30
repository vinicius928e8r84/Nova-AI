'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pixelsDiferentes } = require('../329/imagem');

const MODULO_DO_CORTE = path.join('app', 'dist', 'cam-live-eventos.js');
const TEMPO_DO_LADO = 480000;
const TOLERANCIA_DE_PIXELS = 0.0002;

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

function conferirAsDuasArvores() {
  if (fs.existsSync(path.join(raizDaMain, MODULO_DO_CORTE))) throw new Error(`${raizDaMain} já tem o corte: não é a main de antes`);
  if (!fs.existsSync(path.join(raizDoHead, MODULO_DO_CORTE))) throw new Error(`${raizDoHead} não tem o corte`);
}

function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-358-'));
  const pasta = path.join(base, 'prova-358');
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

function casaIsolada(casa) {
  if (process.platform !== 'win32') return { HOME: casa };
  return { USERPROFILE: casa, APPDATA: path.join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(casa, 'AppData', 'Local') };
}

function montarOApp(pasta, raiz) {
  const app = path.join(pasta, 'app');
  fs.mkdirSync(app, { recursive: true });
  const { name, version } = JSON.parse(fs.readFileSync(path.join(raiz, 'app', 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name, version, main: 'condutor.js' }));
  fs.copyFileSync(path.join(__dirname, 'condutor.js'), path.join(app, 'condutor.js'));
  return app;
}

function verNaArvore(lado, raiz, trabalho) {
  const pasta = path.join(trabalho, lado);
  const eletron = require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  const app = montarOApp(pasta, raiz);
  const casa = path.join(pasta, 'casa');
  fs.mkdirSync(casa, { recursive: true });
  const env = {
    ...process.env, ...casaIsolada(casa),
    NOVA_PROVA_RAIZ: raiz, NOVA_PROVA_DADOS: path.join(pasta, 'dados'), NOVA_PROVA_SAIDA: pasta,
    NOVA_PROVA_FIXTURES: path.join(raizDoHead, 'test', 'cam-live', 'fixtures'), NOVA_PROVA_PAGINA: path.join(__dirname, 'pagina.js'), NOVA_PROVA_USB: path.join(__dirname, 'usb.js'), NOVA_PROVA_PAINEIS: path.join(__dirname, 'paineis.js'), NOVA_PROVA_INTERACAO: path.join(__dirname, 'interacao.js'),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NOVA_SMOKE_TEST;
  const feito = spawnSync(eletron, [app, '--use-mock-keychain'], { cwd: app, env, encoding: 'utf8', timeout: TEMPO_DO_LADO });
  fs.writeFileSync(path.join(pasta, 'app.log'), `${feito.stdout || ''}${feito.stderr || ''}`);
  const erro = path.join(pasta, 'erro.txt');
  if (fs.existsSync(erro)) throw new Error(`${lado}: ${fs.readFileSync(erro, 'utf8').slice(0, 1500)}`);
  if (feito.status !== 0) throw new Error(`${lado}: o Electron saiu com ${feito.status} ${feito.error || ''}`);
  return JSON.parse(fs.readFileSync(path.join(pasta, 'diario.json'), 'utf8'));
}

const ehObjeto = (valor) => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap((chave) => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

const soOEstado = (diario) => diario.passos.map(({ passo, estado }) => ({ passo, estado }));
const doRecebido = ({ recebido, audio }) => ({ codec: recebido.codec, largura: recebido.largura, altura: recebido.altura, chegou: recebido.quadros > 0, audio });

function compararUmaImagem(pasta, passo, arquivo) {
  const caminho = (lado) => path.join(pasta, lado, 'prints', arquivo);
  return { passo, ...pixelsDiferentes(caminho('main'), caminho('head')) };
}

function compararAsImagens(pasta, main) {
  const achados = main.passos.flatMap(({ passo }) => [compararUmaImagem(pasta, `${passo} (janela)`, `${passo}.comparada.png`), compararUmaImagem(pasta, `${passo} (quadro da prévia)`, `${passo}.quadro.png`)]);
  achados.push(compararUmaImagem(pasta, 'quadro enviado ao codificador do RTMP', 'rtmp-enviado.png'));
  achados.push(compararUmaImagem(pasta, 'quadro JPEG que chegou ao iPhone de prova pelo USB', 'usb-recebido.png'));
  return achados;
}

const foraDaTolerancia = (achado) => achado.diferentes > achado.total * TOLERANCIA_DE_PIXELS;
const descreverAchado = (achado) => `${achado.passo}: ${achado.diferentes} de ${achado.total} pixels diferentes`;

function resumoDoPasso({ passo, estado, quadro }) {
  const itens = estado.itens.map((item) => `${item.nome}${item.visivel ? '' : '(oculto)'}${item.travado ? '(travado)' : ''}${item.giro ? `(${item.giro}°)` : ''}`).join(', ');
  const erros = Object.keys(estado.erros).length ? ` erros=${JSON.stringify(estado.erros)}` : '';
  return `${passo}: ${itens} | sel=${estado.selecionado}${erros} | quadro ${quadro.slice(0, 12)}`;
}

function exigirORtmp(main, head) {
  for (const [lado, diario] of [['main', main], ['head', head]]) {
    const { ffmpeg, recebido } = diario.rtmp;
    console.log(`RTMP ${lado}: ffmpeg saiu com ${ffmpeg}, ffprobe ${JSON.stringify(recebido)}, áudio ${JSON.stringify(diario.rtmp.audio)}`);
    if (!(recebido.quadros > 0)) throw new Error(`RTMP ${lado}: o ffmpeg local não recebeu quadros de vídeo`);
  }
  const diferencas = diferencasEntre(doRecebido(main.rtmp), doRecebido(head.rtmp));
  if (diferencas.length) throw new Error(`o RTMP da main e o do head diferem:\n${diferencas.join('\n')}`);
}

const contagemDosEnvios = (envios) => ({ avcc: envios['camlive:avcc'], aasc: envios['camlive:aasc'], pacotesDeVideo: envios['camlive:packet'] > 0, pacotesDeAudio: envios['camlive:apacket'] > 0 });

function doUsb({ semIphone, usb, codificadores, canais }) {
  const { quadros, pcm, sha256DoQuadro, ...recebido } = usb.recebido;
  return { codificadores, pedidos: canais.pedidos, envios: contagemDosEnvios(canais.envios), semIphone, usb: { ...recebido, chegaramQuadros: quadros > 0, chegouSom: pcm > 0, noAr: usb.noAr, parado: usb.parado } };
}

function exigirOUsb(main, head) {
  for (const [lado, diario] of [['main', main], ['head', head]]) {
    const { recebido, noAr } = diario.usb;
    console.log(`USB ${lado}: sem iPhone ${JSON.stringify(diario.semIphone.erro)}; pedido ${JSON.stringify(recebido.pedido)}, ${recebido.quadros} quadros JPEG, ${recebido.pcm} blocos de PCM ${JSON.stringify(recebido.primeiroPcm)}, avisos ${recebido.avisos.join(' > ')}, no ar ${JSON.stringify(noAr)}`);
    console.log(`codificadores ${lado}: ${JSON.stringify(diario.codificadores)}`);
  }
  const diferencas = diferencasEntre(doUsb(main), doUsb(head));
  if (diferencas.length) throw new Error(`os codificadores ou o USB da main e do head diferem:\n${diferencas.join('\n')}`);
}

function informarORecebido(pasta, main, head) {
  if (!main.rtmp.quadroExtraido || !head.rtmp.quadroExtraido) return;
  console.log(`quadro decodificado do RTMP (só informativo, o H.264 tem perda): ${descreverAchado(compararUmaImagem(pasta, 'main contra head', 'rtmp-recebido.png'))}`);
}

function exigirAMesmaImagem(pasta, main) {
  const achados = compararAsImagens(pasta, main).filter((achado) => achado.diferentes > 0);
  achados.forEach((achado) => console.log(`imagem ${descreverAchado(achado)}`));
  const grandes = achados.filter(foraDaTolerancia);
  if (grandes.length) throw new Error(`a imagem da main e a do head diferem:\n${grandes.map(descreverAchado).join('\n')}`);
  return achados.length;
}

function compararOsLados(pasta) {
  const main = verNaArvore('main', raizDaMain, pasta);
  const head = verNaArvore('head', raizDoHead, pasta);
  head.passos.forEach((passo) => console.log(resumoDoPasso(passo)));
  console.log(`console com erro: main ${main.console.length}, head ${head.console.length}`);
  const diferencas = diferencasEntre(soOEstado(main), soOEstado(head));
  if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
  exigirORtmp(main, head);
  exigirOUsb(main, head);
  const comRuido = exigirAMesmaImagem(pasta, main);
  informarORecebido(pasta, main, head);
  console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead}), ${head.passos.length} passos com o mesmo estado, a mesma imagem da janela e o mesmo quadro da prévia com o relógio parado, o mesmo quadro enviado ao RTMP local, os mesmos codificadores escolhidos, a mesma recusa do USB sem iPhone e a mesma transmissão pelo USB até o aviso de ao vivo, com o mesmo quadro JPEG recebido (${comRuido} imagens com até ${TOLERANCIA_DE_PIXELS * 100}% de pixels diferentes); evidência em ${pasta}`);
}

function principal() {
  conferirAsDuasArvores();
  const { pasta, criada } = pastaDeTrabalho();
  try {
    compararOsLados(pasta);
  } finally {
    if (criada && !process.env.NOVA_PROVA_GUARDAR) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal();
