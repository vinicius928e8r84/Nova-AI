'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { montarOPrefixo } = require('./pacotes-do-msys2');

const RECEITA = path.join('distribuicao', 'empacotar-ferramentas-windows.sh');
const FERRAMENTA = 'idevicesetlocation.exe';
const COORDENADA_DE_TESTE = ['--', '-23.5505', '-46.6333'];
const RECUSA_DO_APARELHO = /simulatelocation service|developer disk image/i;

const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const gitBash = () => process.env.NOVA_GIT_BASH || path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'bash.exe');
const caminhoPosix = caminho => caminho.replace(/^([A-Za-z]):/, (_, letra) => `/${letra.toLowerCase()}`).replace(/\\/g, '/');

function rodar(programa, args, opcoes = {}) {
  const feito = spawnSync(programa, args, { encoding: 'utf8', windowsHide: true, timeout: 300000, ...opcoes });
  return { codigo: feito.status, saida: `${feito.stdout || ''}${feito.stderr || ''}${feito.error ? feito.error.message : ''}`.trim() };
}

function rodarAReceita(raiz, prefixo, recursos) {
  const destino = path.join(recursos, 'ios-tools');
  const env = { ...process.env, MINGW_PREFIX: caminhoPosix(prefixo), NOVA_INSTALAR_PACOTES: '0' };
  const feito = rodar(gitBash(), [caminhoPosix(path.join(raiz, RECEITA)), caminhoPosix(destino)], { env });
  if (feito.codigo !== 0) throw new Error(`a receita de ${raiz} saiu com ${feito.codigo}: ${feito.saida.slice(-1500)}`);
  return fs.readdirSync(path.join(destino, 'bin')).sort();
}

const ferramentaDoApp = (raiz, recursos) => require(path.join(raiz, 'app', 'electron', 'services', 'tool-paths')).gpsTool('idevicesetlocation', { resourcesPath: recursos });

function udidDoIphone(recursos) {
  const feito = rodar(path.join(recursos, 'ios-tools', 'bin', 'idevice_id.exe'), ['-l']);
  const udid = feito.saida.split(/\s+/).find(Boolean);
  if (feito.codigo !== 0 || !udid) throw new Error(`o idevice_id do pacote não achou o iPhone: ${feito.saida}`);
  return udid;
}

function oQueOAparelhoDisse(passo, resposta) {
  if (resposta.ok) return `${passo}: feito`;
  if (RECUSA_DO_APARELHO.test(resposta.err)) return `${passo}: chegou ao iPhone, que recusou o serviço de localização simulada (${resposta.err.split('\n')[0]})`;
  throw new Error(`${passo}: a ferramenta não chegou ao iPhone: ${resposta.err}`);
}

async function rodarContraOIphone(caminhoDaFerramenta, recursos) {
  const { rodarIdevicesetlocation } = require(path.join(raizDoHead, 'app', 'electron', 'services', 'celular-gps'));
  const servico = { idevicesetlocationPath: () => caminhoDaFerramenta };
  const udid = udidDoIphone(recursos);
  const definir = await rodarIdevicesetlocation(servico, udid, COORDENADA_DE_TESTE);
  const desfazer = await rodarIdevicesetlocation(servico, udid, ['reset']);
  return [oQueOAparelhoDisse('definir a coordenada de teste', definir), oQueOAparelhoDisse('desfazer (reset)', desfazer)];
}

async function provar(pasta) {
  const { prefixo, pacotes } = await montarOPrefixo(pasta);
  console.log(`pacotes do MSYS2 ucrt64 (sha256 do banco conferido): ${pacotes.length}`);
  const recursos = { main: path.join(pasta, 'main'), head: path.join(pasta, 'head') };
  const naMain = rodarAReceita(raizDaMain, prefixo, recursos.main);
  const noHead = rodarAReceita(raizDoHead, prefixo, recursos.head);
  console.log(`main: ${naMain.length} arquivos, ${naMain.includes(FERRAMENTA) ? 'com' : 'sem'} ${FERRAMENTA}; o app acha: ${ferramentaDoApp(raizDaMain, recursos.main)}`);
  const caminho = ferramentaDoApp(raizDoHead, recursos.head);
  console.log(`head: ${noHead.length} arquivos, ${noHead.includes(FERRAMENTA) ? 'com' : 'sem'} ${FERRAMENTA}; o app acha: ${caminho ? path.relative(pasta, caminho) : null}`);
  if (!noHead.includes(FERRAMENTA) || !caminho) throw new Error(`o pacote do head não leva o ${FERRAMENTA}`);
  for (const linha of await rodarContraOIphone(caminho, recursos.head)) console.log(linha);
}

async function principal() {
  if (process.platform !== 'win32') {
    console.log('a receita do pacote do iPhone é só do Windows: nada a provar nesta plataforma');
    return 0;
  }
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'prova-399-'));
  try {
    await provar(pasta);
    return 0;
  } catch (erro) {
    console.error(`FALHOU: ${erro.message}`);
    return 1;
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

principal().then(codigo => { process.exitCode = codigo; });
