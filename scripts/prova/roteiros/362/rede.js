'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { conferir, esperar, fotografarATela, noIphone, pastaDaEvidencia, semOProxyDoIphone, terminar } = require('./comum');
const { garantirOPacote, prepararAsPastas } = require('./no-pacote');
const { agirNaTela } = require('./toque-vnc');

const ESPERA_DO_PRONTO_EM_MS = 90000;
const ESPERA_DA_PAGINA_EM_MS = 9000;
const ESPERA_DO_FIM_EM_MS = 40000;
const ESPERA_DO_FECHAMENTO_EM_MS = 20000;
const PASSOS_DO_AVISO = JSON.parse(process.env.NOVA_LOTE1_PASSOS_AVISO || '[{"toque":[327,620]},{"toque":[511,818]},{"toque":[311,952]}]');

const abrirNoIphone = endereco => noIphone(`uiopen "${endereco}"`).ok;

function subirOApp(pacote, pasta) {
  const env = { ...process.env, HOME: path.join(pasta, 'casa'), TMPDIR: path.join(pasta, 'tmp'), NOVA_SMOKE_TEST: '1', NOVA_SMOKE_DIR: path.join(pasta, 'dados'), NOVA_USER_DATA: path.join(pasta, 'dados'), NOVA_IOS_PORT: '18778', NOVA_LOTE1_PASTA: pasta, NOVA_LOTE1_CONDUTOR: path.join(__dirname, 'rede-no-app.js') };
  delete env.ELECTRON_RUN_AS_NODE;
  return spawn(pacote.executavel, ['--use-mock-keychain'], { env, stdio: 'ignore' });
}

async function esperarOArquivo(arquivo, prazo) {
  const limite = Date.now() + prazo;
  while (Date.now() < limite && !fs.existsSync(arquivo)) await esperar(500);
  return fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : null;
}

async function olharNoSafari(endereco, destino) {
  conferir(`o Safari do iPhone recebe o endereço (${path.basename(destino, '.png')})`, abrirNoIphone(endereco), 'uiopen');
  await esperar(ESPERA_DA_PAGINA_EM_MS);
  return fotografarATela(destino);
}

async function provarNoSafari(pronto, evidencia) {
  await semOProxyDoIphone(async () => {
    await olharNoSafari(`${pronto.http}?lote1=${Date.now()}`, path.join(evidencia, 'safari-1-aviso-do-certificado.png'));
    await agirNaTela(PASSOS_DO_AVISO, indice => fotografarATela(path.join(evidencia, `safari-aviso-passo-${indice + 1}.png`)));
    await esperar(ESPERA_DA_PAGINA_EM_MS);
    fotografarATela(path.join(evidencia, 'safari-2-depois-de-aceitar.png'));
  });
}

function conferirOServidor(servidor) {
  const naRede = via => servidor.pedidos.filter(pedido => pedido.via === via && pedido.iphone && pedido.deFora);
  conferir('o iPhone pediu a porta 8898 pela rede local e a ponte respondeu com o redirecionamento', naRede('http').length > 0, `${naRede('http').length} pedido(s)`);
  conferir('o Safari recusou o certificado antes de aceitar (a ponte viu o aperto de mão falhar)', servidor.errosDeTls.some(erro => erro.deFora), `${servidor.errosDeTls.length} erro(s) de TLS`);
  conferir('depois de aceitar o certificado o iPhone abriu a página da ponte em https', naRede('https').length > 0, `${naRede('https').length} pedido(s)`);
}

function fecharOApp(app) {
  return new Promise(resolver => {
    if (app.exitCode !== null) return resolver();
    const limite = setTimeout(() => app.kill(), ESPERA_DO_FECHAMENTO_EM_MS);
    app.once('close', () => {
      clearTimeout(limite);
      resolver();
    });
  });
}

async function provarARedeLocal() {
  const pacote = garantirOPacote();
  const pasta = prepararAsPastas();
  const evidencia = pastaDaEvidencia();
  const app = subirOApp(pacote, pasta);
  try {
    const pronto = await esperarOArquivo(path.join(pasta, 'pronto.json'), ESPERA_DO_PRONTO_EM_MS);
    conferir('o Nova empacotado liga a ponte da câmera', Boolean(pronto), pronto ? 'ligada' : 'não ligou');
    if (!pronto) return;
    await provarNoSafari(pronto, evidencia);
    fs.writeFileSync(path.join(pasta, 'fim'), '1');
    const servidor = await esperarOArquivo(path.join(pasta, 'servidor.json'), ESPERA_DO_FIM_EM_MS);
    conferir('o Nova entregou o diário do servidor', Boolean(servidor), 'servidor.json');
    if (servidor) conferirOServidor(servidor);
  } finally {
    await fecharOApp(app);
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

terminar(provarARedeLocal);
