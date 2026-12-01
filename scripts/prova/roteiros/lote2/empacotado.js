'use strict';

const fs = require('fs');
const path = require('path');
const { abrirOEletron, achado, conferir, doApp, esperar, executar, naoDeu, portaEmUso, prepararOAmbiente, terminar } = require('./comum');

const PORTA_DO_SHIM = 9333;
const TENTATIVAS_DO_FECHAMENTO = 10;

function processosDoChrome(recursos) {
  const comando = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ForEach-Object { $_.ExecutablePath }`;
  const saida = executar('powershell.exe', ['-NoProfile', '-Command', comando]).saida;
  return saida.split(/\r?\n/).filter(linha => linha.startsWith(recursos)).length;
}

async function chromesQueSobraram(recursos, antes) {
  let sobraram = processosDoChrome(recursos) - antes;
  for (let tentativa = 1; sobraram > 0 && tentativa < TENTATIVAS_DO_FECHAMENTO; tentativa++) {
    await esperar(1000);
    sobraram = processosDoChrome(recursos) - antes;
  }
  return sobraram;
}

function provarOPython(recursos) {
  const embutido = path.join(recursos, 'python', 'python.exe');
  if (!fs.existsSync(embutido)) return naoDeu('Python embutido é encontrado e usado', 'a pasta de recursos do app instalado neste PC não traz python/python.exe (o app instalado é de uma versão antiga e não foi empacotado com o Python)');
  const achado = doApp('python-runtime').python({ platform: 'win32', roots: [recursos] });
  return conferir('Python embutido é encontrado e usado', achado === embutido, achado);
}

function provarOChromium(recursos) {
  const achado = doApp('platform-utils').findBundledChromiumExecutable([path.join(recursos, 'browsers')]);
  conferir('Chromium embutido é encontrado nos recursos do app instalado', Boolean(achado), achado ? path.basename(achado) : 'não achado');
}

async function provarOShim(pasta, recursos) {
  if (await portaEmUso(PORTA_DO_SHIM)) return naoDeu('o cdp-shim liga ao browser-manager real dentro do app', `a porta ${PORTA_DO_SHIM} já responde por outro navegador que não é do app, então o shim sobe em outra porta; feche esse navegador e rode de novo`);
  const saida = path.join(pasta, 'saida.json');
  const antes = processosDoChrome(recursos);
  const codigo = await abrirOEletron('empacotado-condutor.js', pasta, { NOVA_LOTE2_SAIDA: saida, NOVA_PROVA_RECURSOS_EMPACOTADOS: recursos });
  const resultado = fs.existsSync(saida) ? JSON.parse(fs.readFileSync(saida, 'utf8')) : { erro: 'sem resposta do app' };
  if (resultado.erro) {
    console.log(fs.readFileSync(path.join(pasta, 'app.log'), 'utf8').slice(-2000));
    return conferir('o cdp-shim liga ao browser-manager real dentro do app', false, resultado.erro.slice(0, 400));
  }
  conferir('o cdp-shim responde antes do navegador abrir', /not started/.test(resultado.antes), resultado.antes);
  if (resultado.peloHttp.conectou) conferir('o Playwright conecta pelo connectOverCDP("http://127.0.0.1:9333") do shim', true, JSON.stringify(resultado.peloHttp));
  else achado('Playwright com connectOverCDP("http://127.0.0.1:9333") não conecta pelo shim', JSON.stringify(resultado.peloHttp));
  conferir('o Playwright conecta pelo endereço ws do shim e o browser-manager real abre o Chromium', resultado.titulo === 'prova do lote 2', `título ${resultado.titulo}; navegador ${resultado.versaoDoNavegador}; ${resultado.tentativas} tentativa(s)`);
  conferir('o shim repassa o /json/version do Chromium depois de aberto', Boolean(resultado.depois) && !/not started/.test(resultado.depois), String(resultado.depois));
  conferir('o Chromium aberto pelo app é o embutido (chrome.exe da pasta de recursos)', resultado.executaveis > 0, `${resultado.executaveis} processo(s) chrome.exe da pasta de recursos; app saiu com ${codigo}`);
  const sobraram = await chromesQueSobraram(recursos, antes);
  conferir('fechar o app não deixa o Chromium embutido aberto', sobraram === 0, `${sobraram} processo(s) a mais, até ${TENTATIVAS_DO_FECHAMENTO} s depois de o app sair`);
}

async function provarOEmpacotado() {
  const pasta = prepararOAmbiente('empacotado');
  const recursos = process.env.NOVA_PROVA_RECURSOS_EMPACOTADOS;
  if (!recursos || !fs.existsSync(recursos)) return naoDeu('app empacotado', 'sem a pasta de recursos de um app instalado (NOVA_PROVA_RECURSOS_EMPACOTADOS)');
  provarOPython(recursos);
  provarOChromium(recursos);
  await provarOShim(pasta, recursos);
}

terminar(provarOEmpacotado);
