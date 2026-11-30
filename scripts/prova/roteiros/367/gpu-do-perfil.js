'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raiz = path.resolve(argumento('arvore') || process.env.NOVA_LOTE_RAIZ || process.cwd());
const servicos = path.join(raiz, 'app', 'electron', 'services');
const ABERTURAS = 3;

const APARELHOS = {
  desktop: { id: 'desktop' },
  iphone: { id: 'iphone-15', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' },
  android: { id: 'pixel-8', ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' },
};
const PLATAFORMA_SALVA = { desktop: 'windows', iphone: 'ios', android: 'android' };
const GPUS_DO_ANDROID = ['Adreno (TM) 750', 'Adreno (TM) 740', 'Mali-G715 MC10', 'Mali-G720 MC12', 'Mali-G68 MC4'];
const GPUS_DO_WINDOWS = ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce RTX 4070', 'NVIDIA GeForce RTX 3080', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) RX 6700 XT', 'NVIDIA GeForce GTX 1660 Super'];
const GPUS_PERMITIDAS = { desktop: GPUS_DO_WINDOWS, iphone: ['Apple GPU'], android: GPUS_DO_ANDROID };
const IDENTIDADE = { fuso: 'America/Sao_Paulo', deslocamento: 180, latitude: -23.55, longitude: -46.63, rotuloGmt: 'GMT-0300 (Brasilia Standard Time)', idioma: 'pt-BR', idiomas: ['pt-BR', 'pt'] };

const LER_A_GPU = () => {
  const gl = document.createElement('canvas').getContext('webgl');
  return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
};

function perfilDaAbertura(nome, modo, pasta) {
  const perfil = require(path.join(servicos, 'global-spoof-perfil'));
  if (modo === 'temporario') return perfil.criarPerfilTemporario({ ...APARELHOS[nome] });
  return perfil.carregarPerfilSalvo({ getPath: () => pasta }, 'profile_01');
}

async function abrir(nome, modo, pasta) {
  const { chromium } = createRequire(path.join(raiz, 'app', 'package.json'))('playwright-core');
  const { ehCelular } = require(path.join(servicos, 'global-spoof-identidade'));
  const { valoresDoDisfarce, montarScriptDaPagina } = require(path.join(servicos, 'global-spoof-pagina'));
  const perfil = perfilDaAbertura(nome, modo, pasta);
  const contexto = { perfil, device: APARELHOS[nome], celular: ehCelular(perfil), identidade: IDENTIDADE, camera: { largura: 1280, altura: 720 } };
  const navegador = await chromium.launch({ executablePath: process.env.NOVA_PROVA_CHROMIUM, headless: true });
  const pagina = await navegador.newPage();
  await pagina.addInitScript(montarScriptDaPagina(valoresDoDisfarce(contexto)));
  await pagina.goto('about:blank');
  const naPagina = await pagina.evaluate(LER_A_GPU);
  await navegador.close();
  console.log(JSON.stringify({ naPagina, gravada: perfil.webglRenderer }));
}

function umaAbertura(nome, modo, pasta) {
  const feito = spawnSync(process.execPath, [__filename, '--arvore', raiz, '--abrir', nome, '--modo', modo, '--pasta', pasta], { encoding: 'utf8' });
  if (feito.status !== 0) throw new Error(`${nome} ${modo}: ${String(feito.stderr).slice(-800)}`);
  return JSON.parse(feito.stdout.trim().split('\n').pop());
}

function aberturasDe(nome, modo) {
  const pasta = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'nova-prova-gpu-'));
  try {
    fs.writeFileSync(path.join(pasta, 'farm_profiles.json'), JSON.stringify([{ id: 'profile_01', name: 'Antigo', platform: PLATAFORMA_SALVA[nome] }]));
    return Array.from({ length: ABERTURAS }, () => umaAbertura(nome, modo, pasta));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

function conferir(nome, modo) {
  const vistas = aberturasDe(nome, modo);
  const gpus = vistas.map((aberta) => aberta.naPagina);
  console.log(`${nome} (${modo}): ${gpus.join(' | ')}`);
  assert.strictEqual(new Set(gpus).size, 1, `${nome} ${modo}: a GPU mudou entre aberturas`);
  assert.ok(GPUS_PERMITIDAS[nome].includes(gpus[0]), `${nome} ${modo}: ${gpus[0]} não é de ${nome}`);
  assert.deepStrictEqual(vistas.map((aberta) => aberta.gravada), gpus);
}

function rodarNoApp(args, env) {
  const feito = spawnSync(process.execPath, args, { cwd: path.join(raiz, 'app'), env, encoding: 'utf8' });
  if (feito.status !== 0) throw new Error(`${args[0]}: ${String(feito.stderr || feito.error).slice(-800)}`);
  return feito.stdout;
}

function instalarChromium(navegadores) {
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: navegadores };
  rodarNoApp([path.join(raiz, 'app', 'node_modules', 'playwright-core', 'cli.js'), 'install', '--no-shell', 'chromium'], env);
  return rodarNoApp(['-e', "process.stdout.write(require('playwright-core').chromium.executablePath())"], env);
}

function conferirTodos() {
  for (const nome of Object.keys(APARELHOS)) {
    conferir(nome, 'temporario');
    conferir(nome, 'salvo');
  }
}

function conferirComChromiumProprio() {
  const navegadores = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'nova-prova-gpu-navegadores-'));
  try {
    process.env.NOVA_PROVA_CHROMIUM = instalarChromium(navegadores);
    conferirTodos();
  } finally {
    fs.rmSync(navegadores, { recursive: true, force: true });
  }
}

async function principal() {
  if (argumento('abrir')) return abrir(argumento('abrir'), argumento('modo'), argumento('pasta'));
  if (process.env.NOVA_PROVA_CHROMIUM) conferirTodos();
  else conferirComChromiumProprio();
  console.log('OK: a GPU que a página vê é a mesma em cada abertura e é do aparelho imitado');
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exit(1);
});
