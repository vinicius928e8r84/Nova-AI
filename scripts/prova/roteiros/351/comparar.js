'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MARCA_DO_CHROME_DO_SPOOF = 'nova_webcam_hijack';
const PRAZO_DE_CADA_ABERTURA = 180000;
const PORTA_DA_MAIN = 9770;
const PORTA_DO_HEAD = 9780;
const LIMITE_DO_VERMELHO = 200;
const LIMITE_DO_RESTO = 40;
const TEXTO_DO_ID = /\b[0-9a-f]{64}\b|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));

function abrirEColher(raiz, porta) {
  const saida = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nova-prova-g6-saida-')), 'colhido.json');
  const feito = spawnSync(process.execPath, [path.join(__dirname, 'executar.js'), raiz, saida, String(porta)], {
    encoding: 'utf8',
    timeout: PRAZO_DE_CADA_ABERTURA,
    windowsHide: true,
    env: { ...process.env, NODE_PATH: path.join(raizDoHead, 'app', 'node_modules'), NOVA_LOTE_RAIZ: raizDoHead },
  });
  if (feito.status !== 0 || !fs.existsSync(saida)) throw new Error(`a abertura em ${raiz} falhou (${feito.status}): ${String(feito.stderr).slice(-1500)}`);
  return JSON.parse(fs.readFileSync(saida, 'utf8'));
}

const semIds = (valor) => JSON.parse(JSON.stringify(valor).replace(TEXTO_DO_ID, 'ID'));

const eObjeto = (valor) => Boolean(valor) && typeof valor === 'object';

function diferencas(caminho, antes, depois) {
  if (JSON.stringify(antes) === JSON.stringify(depois)) return [];
  if (!(eObjeto(antes) && eObjeto(depois))) return [{ caminho, antes, depois }];
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  return [...chaves].flatMap((chave) => diferencas(`${caminho}.${chave}`, antes[chave], depois[chave]));
}

const eVermelho = ([vermelho, verde, azul]) => vermelho >= LIMITE_DO_VERMELHO && verde <= LIMITE_DO_RESTO && azul <= LIMITE_DO_RESTO;
const eContagemDeVozesDoSistema = ({ caminho }) => caminho === 'sonda.vozes.quantidade';
const eNivelDoConsole = ({ caminho }) => /^sonda\.console\.\d+\.0$/.test(caminho);

function conferirACamera(nome, colhido) {
  assert.strictEqual(colhido.aberto, true, `${nome}: o spoof não abriu: ${colhido.erro}`);
  assert.ok(eVermelho(colhido.camera.pixel), `${nome}: o getUserMedia não entregou o vídeo falso (pixel ${colhido.camera.pixel})`);
  assert.strictEqual(colhido.camera.estado, 'live');
}

function tabelaDeWindow(main, head) {
  const nomesDaMain = new Set(main.janela);
  const nomesDoHead = new Set(head.janela);
  const soNaMain = main.janela.filter((nome) => !nomesDoHead.has(nome));
  const soNoHead = head.janela.filter((nome) => !nomesDaMain.has(nome));
  console.log(`propriedades próprias de window: main ${main.janela.length}, head ${head.janela.length}`);
  console.log(`só na main (${soNaMain.length}): ${soNaMain.join(' ')}`);
  console.log(`só no head (${soNoHead.length}): ${soNoHead.join(' ')}`);
  console.log(`rastro do disfarce na janela: main ${main.sonda.rastroNaJanela.join(' ')}`);
  console.log(`rastro do disfarce na janela: head ${head.sonda.rastroNaJanela.join(' ')}`);
  return { soNaMain, soNoHead };
}

function comparar() {
  const orfaos = spawnSync(process.platform === 'win32' ? 'powershell' : 'pgrep', process.platform === 'win32'
    ? ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -like '*${MARCA_DO_CHROME_DO_SPOOF}*' } | ForEach-Object { $_.ProcessId }`]
    : ['-f', '--', MARCA_DO_CHROME_DO_SPOOF], { encoding: 'utf8' });
  assert.strictEqual(String(orfaos.stdout || '').trim(), '', 'já há Chrome do CAM spoof aberto');
  const main = abrirEColher(raizDaMain, PORTA_DA_MAIN);
  const head = abrirEColher(raizDoHead, PORTA_DO_HEAD);
  conferirACamera('main', main);
  conferirACamera('head', head);
  console.log(`getUserMedia na main: ${main.camera.largura}x${main.camera.altura} pixel ${main.camera.pixel} rótulo ${main.camera.rotulo}`);
  console.log(`getUserMedia no head: ${head.camera.largura}x${head.camera.altura} pixel ${head.camera.pixel} rótulo ${head.camera.rotulo}`);
  const { soNaMain, soNoHead } = tabelaDeWindow(main, head);
  assert.deepStrictEqual(soNoHead, [], 'o head criou propriedades novas em window');
  assert.ok(soNaMain.length >= 40, 'o head deveria deixar de vazar as globais do script');
  const { rastroNaJanela: _a, ...sondaDaMain } = main.sonda;
  const { rastroNaJanela: _b, ...sondaDoHead } = head.sonda;
  const achadas = diferencas('sonda', semIds(sondaDaMain), semIds(sondaDoHead));
  const alemDoNivelDoConsole = achadas.filter((achada) => !eNivelDoConsole(achada) && !eContagemDeVozesDoSistema(achada));
  const niveis = achadas.filter(eNivelDoConsole).map(({ antes, depois }) => `${antes}=>${depois}`);
  console.log(`mudanças de nível do console: ${[...new Set(niveis)].join(', ') || 'nenhuma'} (${niveis.length})`);
  console.log(`outras diferenças na sonda (nome, aridade, mascaramento do toString, valores, ruídos, dispositivos, câmera): ${alemDoNivelDoConsole.length}`);
  for (const achada of alemDoNivelDoConsole.slice(0, 20)) console.log(`  ${achada.caminho}: ${JSON.stringify(achada.antes)} => ${JSON.stringify(achada.depois)}`);
  assert.deepStrictEqual(alemDoNivelDoConsole, [], 'a sonda difere além do nível do console');
  console.log('ok: main e head iguais, só mudam o nível do console e as propriedades de window que sumiram');
}

comparar();
