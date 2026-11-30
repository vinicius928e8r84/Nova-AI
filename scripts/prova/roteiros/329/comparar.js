'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pixelsDiferentes } = require('./imagem');

const MODULO_DO_CORTE = path.join('app', 'dist', 'cam-live-fontes.js');
const FASES = ['fontes', 'volta'];
const TEMPO_DA_FASE = 360000;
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
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-329-'));
  const pasta = path.join(base, 'prova-329');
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

function rodarAFase(lado, raiz, pasta, fase) {
  const eletron = require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));
  const app = montarOApp(pasta, raiz);
  const casa = path.join(pasta, 'casa');
  fs.mkdirSync(casa, { recursive: true });
  const env = {
    ...process.env, ...casaIsolada(casa),
    NOVA_PROVA_RAIZ: raiz, NOVA_PROVA_DADOS: path.join(pasta, 'dados'), NOVA_PROVA_SAIDA: pasta, NOVA_PROVA_FASE: fase,
    NOVA_PROVA_FIXTURES: path.join(raizDoHead, 'test', 'cam-live', 'fixtures'), NOVA_PROVA_PAGINA: path.join(__dirname, 'pagina.js'),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NOVA_SMOKE_TEST;
  const feito = spawnSync(eletron, [app, '--use-mock-keychain'], { cwd: app, env, encoding: 'utf8', timeout: TEMPO_DA_FASE });
  fs.writeFileSync(path.join(pasta, `app-${fase}.log`), `${feito.stdout || ''}${feito.stderr || ''}`);
  const erro = path.join(pasta, `erro-${fase}.txt`);
  if (fs.existsSync(erro)) throw new Error(`${lado}, fase ${fase}: ${fs.readFileSync(erro, 'utf8').slice(0, 1500)}`);
  if (feito.status !== 0) throw new Error(`${lado}, fase ${fase}: o Electron saiu com ${feito.status} ${feito.error || ''}`);
  return JSON.parse(fs.readFileSync(path.join(pasta, `diario-${fase}.json`), 'utf8'));
}

function verNaArvore(lado, raiz, trabalho) {
  const pasta = path.join(trabalho, lado);
  return FASES.map((fase) => rodarAFase(lado, raiz, pasta, fase));
}

const ehObjeto = (valor) => valor !== null && typeof valor === 'object';

function diferencasEntre(main, head, caminho = '') {
  if (JSON.stringify(main) === JSON.stringify(head)) return [];
  if (!ehObjeto(main) || !ehObjeto(head)) return [`${caminho}: main ${JSON.stringify(main)}, head ${JSON.stringify(head)}`];
  const chaves = [...new Set([...Object.keys(main), ...Object.keys(head)])];
  return chaves.flatMap((chave) => diferencasEntre(main[chave], head[chave], `${caminho}.${chave}`));
}

const semConsoleNemHash = (fases) => fases.map(({ fase, passos }) => ({ fase, passos: passos.map(({ passo, estado, imagem }) => ({ passo, estado, imagem: { ...imagem, sha256: undefined } })) }));

function compararAsImagens(pasta, main, head) {
  const achados = [];
  main.forEach((fase, indiceDaFase) => fase.passos.forEach((passo, indice) => {
    if (passo.imagem.sha256 === head[indiceDaFase].passos[indice].imagem.sha256) return;
    const arquivo = (lado) => path.join(pasta, lado, `prints-${fase.fase}`, `${passo.passo}.comparada.png`);
    achados.push({ passo: passo.passo, ...pixelsDiferentes(arquivo('main'), arquivo('head')) });
  }));
  return achados;
}

const foraDaTolerancia = (achado) => achado.diferentes > achado.total * TOLERANCIA_DE_PIXELS;
const descreverAchado = (achado) => `${achado.passo}: ${achado.diferentes} de ${achado.total} pixels diferentes`;

function resumoDoPasso({ passo, estado, imagem }) {
  const capturas = estado.capturas.map((captura) => `${captura.tipo}:${captura.erro || (captura.trilhas || []).join('+')}`).join(' ');
  const erros = Object.keys(estado.erros).length ? ` erros=${JSON.stringify(estado.erros)}` : '';
  return `${passo}: ${estado.itens.map((item) => `${item.nome}${item.visivel ? '' : '(oculto)'}${item.travado ? '(travado)' : ''}`).join(', ')} | sel=${estado.selecionado} | capturas=[${capturas}]${erros} | imagem ${imagem.sha256.slice(0, 12)}${imagem.previaMascarada ? ' (prévia ao vivo fora da comparação)' : ''}`;
}

function mostrarOHead(main, head) {
  head.flatMap((fase) => fase.passos).forEach((passo) => console.log(resumoDoPasso(passo)));
  const errosDoConsole = (fases) => fases.flatMap((fase) => fase.console).length;
  console.log(`console com erro: main ${errosDoConsole(main)}, head ${errosDoConsole(head)}`);
}

function exigirOMesmoEstado(main, head) {
  const diferencas = diferencasEntre(semConsoleNemHash(main), semConsoleNemHash(head));
  if (diferencas.length) throw new Error(`a main e o head diferem:\n${diferencas.join('\n')}`);
}

function exigirAMesmaImagem(pasta, main, head) {
  const achados = compararAsImagens(pasta, main, head);
  achados.forEach((achado) => console.log(`imagem ${descreverAchado(achado)}`));
  const grandes = achados.filter(foraDaTolerancia);
  if (grandes.length) throw new Error(`a imagem da main e a do head diferem:\n${grandes.map(descreverAchado).join('\n')}`);
  return achados;
}

function compararOsLados(pasta) {
  const main = verNaArvore('main', raizDaMain, pasta);
  const head = verNaArvore('head', raizDoHead, pasta);
  mostrarOHead(main, head);
  exigirOMesmoEstado(main, head);
  const achados = exigirAMesmaImagem(pasta, main, head);
  const passos = head.flatMap((fase) => fase.passos).length;
  console.log(`IGUAIS: main (${raizDaMain}) e head (${raizDoHead}), ${passos} passos com o mesmo estado e a mesma imagem da janela (${achados.length} com até ${TOLERANCIA_DE_PIXELS * 100}% de pixels diferentes; os textos da janela são comparados à parte, sem tolerância); evidência em ${pasta}`);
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
