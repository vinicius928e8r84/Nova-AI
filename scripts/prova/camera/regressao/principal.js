'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { rodar } = require('../../processo');
const { comandoSobATrava, lerArgumentos } = require('./argumentos');
const { criarAparelho, iniciarAPagina } = require('./aparelho-da-regressao');
const { casaDoUsuario } = require('./casa');
const preparo = require('./preparo');
const { rodarProva } = require('./rodar');
const limites = require('./limites.json');
const toques = require('./toques.json');

const PASTA_DAS_FERRAMENTAS = path.join(__dirname, '..');
const HOMEBREW = '/opt/homebrew/bin';
const USO = 'uso: node scripts/prova/camera/regressao/principal.js [--modo regressao|calibrar] [--app camera|safari|instagram|tiktok|whatsapp]... [--pacote camera.deb] [--manter]';

function dataParaNomeDePasta() {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

function guardarReserva(casa, guardado) {
  const reserva = path.join(casa, 'Nova-AI-reservas', `${dataParaNomeDePasta()}-prova-camera`);
  fs.mkdirSync(reserva, { recursive: true });
  fs.copyFileSync(guardado.anterior, path.join(reserva, 'anterior.deb'));
  fs.copyFileSync(guardado.impressaoAntes, path.join(reserva, 'impressao-antes.txt'));
  return reserva;
}

async function desenharGrade(entrada, saida, passo) {
  const resposta = await rodar('python3', ['-I', path.join(__dirname, 'grade.py'), entrada, saida, String(passo)]);
  if (resposta.codigo !== 0) throw new Error(`grade.py saiu com ${resposta.codigo}: ${resposta.erro.trim()}`);
}

function montarDependencias(args, casa, pasta) {
  const arquivoDaPagina = path.join(pasta, 'safari.jsonl');
  const aparelho = criarAparelho({
    executar: rodar,
    casa,
    pasta,
    pastaDoIphoneAuto: process.env.IPHONE_AUTO_PASTA || path.join(casa, '.local', 'share', 'iphone-auto'),
    pastaDasFerramentas: PASTA_DAS_FERRAMENTAS,
    toques,
    senhaDoSudo: () => fs.readFileSync(path.join(casa, '.config', 'iphone-sudo'), 'utf8'),
    arquivoDaPagina,
  });
  const pararAPagina = iniciarAPagina({ iniciar: spawn, casa, pastaDasFerramentas: PASTA_DAS_FERRAMENTAS, arquivoDaPagina });
  const ligarAInjecao = () => require('./nova-no-mac').ligarAInjecao(casa);
  return { deps: { args, aparelho, preparo, pasta, toques, limites, desenharGrade, ligarAInjecao, reservar: async guardado => guardarReserva(casa, guardado) }, pararAPagina };
}

async function principal(argv) {
  if (process.platform !== 'darwin') {
    console.log('não se aplica: o iPhone desta prova é o 8 Plus do Mac, na porta 2222 que o app usa');
    return 0;
  }
  let args;
  try {
    args = lerArgumentos(argv);
  } catch (erro) {
    console.error(`${erro.message}\n${USO}`);
    return 2;
  }
  const sobATrava = comandoSobATrava(process.env, process.execPath, __filename, argv);
  if (sobATrava) return spawnSync(sobATrava.comando, sobATrava.args, { stdio: 'inherit', env: sobATrava.env }).status ?? 1;
  process.env.PATH = `${HOMEBREW}:${process.env.PATH}`;
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'prova-camera-regressao-'));
  const { deps, pararAPagina } = montarDependencias(args, casaDoUsuario(), pasta);
  try {
    const { codigo, linhas, manterPasta } = await rodarProva(deps);
    console.log(linhas.join('\n'));
    if (manterPasta) console.log(`pasta com as capturas e os arquivos da rodada: ${pasta}`);
    else fs.rmSync(pasta, { recursive: true, force: true });
    return codigo;
  } finally {
    pararAPagina();
  }
}

principal(process.argv.slice(2)).then(codigo => process.exit(codigo), erro => {
  console.error(`FALHOU | a prova parou | ${erro.message}`);
  process.exit(1);
});
