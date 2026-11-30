'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { CASA, conferir, esperar, fotografarATela, noIphone, pastaDaEvidencia, semOProxyDoIphone, terminar } = require('./comum');
const { garantirOPacote, prepararAsPastas } = require('./no-pacote');
const { agirNaTela } = require('./toque-vnc');

const ESPERA_DO_PRONTO_EM_MS = 90000;
const ESPERA_DA_PAGINA_EM_MS = 9000;
const ESPERA_DO_FIM_EM_MS = 40000;
const ESPERA_DO_ENCAMINHAMENTO_EM_MS = 2500;
const ESPERA_DO_FECHAMENTO_EM_MS = 20000;
const PASSOS_DO_AVISO = JSON.parse(process.env.NOVA_LOTE1_PASSOS_AVISO || '[{"toque":[327,620]},{"toque":[511,818]},{"toque":[311,952]}]');
const TEXTO_DA_MENSAGEM = 'prova do lote';
const MODELO_ESCOLHIDO = 'Claude 4.5 Opus';
const PASSOS_DO_PWA = JSON.parse(process.env.NOVA_LOTE1_PASSOS_PWA || `[{"toque":[105,864]},{"toque":[207,910]},{"toque":[177,797]},{"texto":"${TEXTO_DA_MENSAGEM}"},{"toque":[529,508]}]`);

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

function encaminharAPortaDoAcessoRemoto(porta) {
  const opcoes = ['-p', '2222', '-i', path.join(CASA, '.ssh', 'id_ed25519'), '-o', 'IdentitiesOnly=yes', '-o', `UserKnownHostsFile=${path.join(CASA, '.ssh', 'known_hosts_iphone')}`, '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes'];
  return spawn('ssh', [...opcoes, '-N', '-R', `${porta}:127.0.0.1:${porta}`, 'mobile@127.0.0.1'], { stdio: 'ignore' });
}

async function provarOPwaPeloUsb(enderecoDoQr, evidencia) {
  const link = new URL(enderecoDoQr);
  const encaminhamento = encaminharAPortaDoAcessoRemoto(link.port);
  try {
    await esperar(ESPERA_DO_ENCAMINHAMENTO_EM_MS);
    link.hostname = '127.0.0.1';
    await olharNoSafari(link.href, path.join(evidencia, 'safari-3-pwa-pelo-usb.png'));
    await agirNaTela(PASSOS_DO_PWA, indice => fotografarATela(path.join(evidencia, `safari-pwa-passo-${indice + 1}.png`)));
  } finally {
    encaminhamento.kill();
  }
}

async function provarNoSafari(pronto, evidencia) {
  await semOProxyDoIphone(async () => {
    await olharNoSafari(`${pronto.http}?lote1=${Date.now()}`, path.join(evidencia, 'safari-1-aviso-do-certificado.png'));
    await agirNaTela(PASSOS_DO_AVISO, indice => fotografarATela(path.join(evidencia, `safari-aviso-passo-${indice + 1}.png`)));
    await esperar(ESPERA_DA_PAGINA_EM_MS);
    fotografarATela(path.join(evidencia, 'safari-2-depois-de-aceitar.png'));
    await olharNoSafari(pronto.pwa, path.join(evidencia, 'safari-3-link-do-qr-na-rede.png'));
    await provarOPwaPeloUsb(pronto.pwa, evidencia);
  });
}

function conferirOServidor(servidor) {
  const doIphone = servidor.pedidos.filter(pedido => pedido.iphone);
  const naRede = via => doIphone.filter(pedido => pedido.via === via && pedido.deFora);
  conferir('o iPhone pediu a porta 8898 pela rede local e a ponte respondeu com o redirecionamento', naRede('http').length > 0, `${naRede('http').length} pedido(s)`);
  conferir('o Safari recusou o certificado antes de aceitar (a ponte viu o aperto de mão falhar)', servidor.errosDeTls.some(erro => erro.deFora), `${servidor.errosDeTls.length} erro(s) de TLS`);
  conferir('depois de aceitar o certificado o iPhone abriu a página da ponte em https', naRede('https').length > 0, `${naRede('https').length} pedido(s)`);
  const noAcesso = doIphone.filter(pedido => pedido.via === 'acesso-remoto');
  conferir('o PWA do acesso remoto abriu no Safari do iPhone pelo encaminhamento USB, com o endereço do QR trocado por 127.0.0.1', noAcesso.some(pedido => pedido.caminho === '/'), `${noAcesso.length} pedido(s)`);
  const nomes = servidor.eventosDoCelular.map(item => item.evento);
  conferir('o celular se autenticou com o token do QR (o Nova recebeu client-connected)', nomes.includes('client-connected'), nomes.join(','));
  conferir('o modelo trocado no PWA do iPhone chegou ao Nova', servidor.eventosDoCelular.some(item => item.evento === 'model-select' && item.modelo === MODELO_ESCOLHIDO), MODELO_ESCOLHIDO);
  const mensagem = servidor.eventosDoCelular.find(item => item.evento === 'mobile-message');
  conferir('uma mensagem digitada no PWA do iPhone chegou ao Nova', Boolean(mensagem) && mensagem.tamanhoDaMensagem === TEXTO_DA_MENSAGEM.length, mensagem ? `${mensagem.tamanhoDaMensagem} caracteres` : 'não chegou');
  const peloEnderecoDaRede = noAcesso.filter(pedido => pedido.deFora);
  conferir('o link do QR com o endereço da rede local não abre no iPhone: o acesso remoto escuta só em 127.0.0.1', servidor.acessoRemotoEscutaEm === '127.0.0.1' && peloEnderecoDaRede.length === 0, `escuta em ${servidor.acessoRemotoEscutaEm}, ${peloEnderecoDaRede.length} pedido(s) pela rede`);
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
    conferir('o Nova empacotado liga a ponte da câmera e o acesso remoto', Boolean(pronto), pronto ? 'ligados' : 'não ligaram');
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
