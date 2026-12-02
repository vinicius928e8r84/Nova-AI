'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const argumento = (nome) => {
  const indice = process.argv.indexOf(`--${nome}`);
  return indice > 0 ? process.argv[indice + 1] : undefined;
};

const NUMERO = 444;
const PARTE = argumento('parte');
const raizDoHead = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const raizDaMain = path.resolve(argumento('main') || process.env.NOVA_PROVA_MAIN || path.join(path.dirname(raizDoHead), 'main'));
const TEMPO_DO_ELETRON_EM_MS = 420000;
const BOTAO_AGENTICO = 'MODO AGÊNTICO';
const PAINEL_DE_LOG = 'SUBSISTEMA OCIOSO';
const TEXTOS_DAS_CONFIGURACOES = ['Central de Controle', 'Configuração do Nova'];
const TEXTOS_DO_AGENTE_FILHO = ['Agente Filho', 'Chave de API do Sub-Agente'];
const OUVINTES_DO_ENXAME = ['onSwarmLog', 'onSwarmStatus', 'onSwarmTaskResult'];
const ERRO_DO_AGENTE_QUE_SAIU = /swarm|antigravity|agentic|child-agent|nova-self|execute-ui-command/i;
const VIDEO_DE_TESTE = path.join(raizDoHead, 'test', 'cam-live', 'fixtures', 'clip.mp4');
const NOME_DO_VIDEO = `video-curto-${NUMERO}`;
const AVISO_DE_SALVO = 'Download salvo em: pasta Nova_Downloads';
const ERRO_DA_CHAVE_DA_VOZ = 'Please configure your Gemini API Key in Settings';
const VOZ_CONECTADA = ['LÓGICA ATIVA', 'CONEXÃO VISUAL ATIVA'];
const mostra = (tela, texto) => tela.toLocaleUpperCase('pt-BR').includes(texto.toLocaleUpperCase('pt-BR'));


function pastaDeTrabalho() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-${PARTE}`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return { pasta, criada: !process.env.NOVA_LOTE_DADOS && base };
}

const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raizDoHead, 'app', 'node_modules', 'electron'));

function ambienteDoApp(dados, extra) {
  const casa = path.join(dados, 'casa');
  const temporaria = path.join(dados, 'tmp');
  fs.mkdirSync(temporaria, { recursive: true });
  fs.mkdirSync(casa, { recursive: true });
  const ambiente = { ...process.env, HOME: casa, USERPROFILE: casa, TMPDIR: temporaria, TEMP: temporaria, TMP: temporaria, ...extra };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  delete ambiente.GEMINI_API_KEY;
  return { ambiente, casa };
}

function rodarOEletron(args, ambiente) {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(eletron(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: ambiente });
    const saida = [];
    filho.stdout.on('data', (pedaco) => saida.push(pedaco));
    filho.stderr.on('data', (pedaco) => saida.push(pedaco));
    const prazo = setTimeout(() => filho.kill(), TEMPO_DO_ELETRON_EM_MS);
    filho.on('error', rejeitar);
    filho.on('close', (codigo) => {
      clearTimeout(prazo);
      if (codigo === 0) return resolver();
      rejeitar(new Error(`o Electron saiu com ${codigo}: ${Buffer.concat(saida).toString('utf8').slice(-2500)}`));
    });
  });
}

async function verNoApp({ lado, raiz, pasta, extra = {}, video = '' }) {
  const dados = path.join(pasta, `${lado}-dados`);
  const saida = path.join(pasta, `${lado}-saida`);
  const { ambiente, casa } = ambienteDoApp(dados, extra);
  const args = [path.join(__dirname, 'condutor.js'), '--raiz', raiz, '--dados', dados, '--saida', saida, '--parte', PARTE, '--video', video, '--use-mock-keychain'];
  await rodarOEletron(args, ambiente);
  return { diario: JSON.parse(fs.readFileSync(path.join(saida, 'diario.json'), 'utf8')), casa };
}

function semErroDoAgente(lado, erros) {
  const doAgente = erros.filter((erro) => ERRO_DO_AGENTE_QUE_SAIU.test(erro));
  assert.deepStrictEqual(doAgente, [], `${lado}: erro do console cita o agente que saiu: ${JSON.stringify(doAgente)}`);
}

async function provarTelaInicial(pasta) {
  const { diario: main } = await verNoApp({ lado: 'main', raiz: raizDaMain, pasta });
  const { diario: head } = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  assert.ok(main.menu.length > 0, 'main: a tela inicial não mostrou o menu');
  assert.ok(head.menu.length > 0, 'head: a tela inicial não mostrou o menu');
  assert.ok(mostra(main.textoDaTelaInicial, BOTAO_AGENTICO), `main: a tela inicial não mostrou ${BOTAO_AGENTICO}; a conferência do head não provaria nada`);
  assert.ok(mostra(main.textoDaTelaInicial, PAINEL_DE_LOG), `main: a tela inicial não mostrou o painel de log (${PAINEL_DE_LOG}); a conferência do head não provaria nada`);
  assert.ok(!mostra(head.textoDaTelaInicial, BOTAO_AGENTICO), `head: a tela inicial ainda mostra ${BOTAO_AGENTICO}`);
  assert.ok(!mostra(head.textoDaTelaInicial, PAINEL_DE_LOG), `head: a tela inicial ainda mostra o painel de log (${PAINEL_DE_LOG})`);
  const ouvintesNoHead = OUVINTES_DO_ENXAME.filter((chave) => head.chavesDoPreload.includes(chave));
  assert.deepStrictEqual(ouvintesNoHead, [], `head: o preload ainda expõe ${ouvintesNoHead.join(', ')}`);
  semErroDoAgente('head', head.errosDaAbertura);
  console.log(`main: menu ${main.menu.length} linhas; tela inicial com "${BOTAO_AGENTICO}" e "${PAINEL_DE_LOG}"`);
  console.log(`head: menu ${head.menu.length} linhas; tela inicial sem "${BOTAO_AGENTICO}" e sem "${PAINEL_DE_LOG}"; preload sem ${OUVINTES_DO_ENXAME.join(', ')}; erros do console na abertura ${JSON.stringify(head.errosDaAbertura)}`);
  return `no app inteiro (main.js real, dados temporários) a tela inicial da main tem o botão ${BOTAO_AGENTICO} e o painel de log, e a do head não tem nenhum dos dois`;
}

function conferirConfiguracoes(lado, diario) {
  assert.strictEqual(diario.clicouEmAjustes, true, `${lado}: não achei o botão Ajustes na tela inicial`);
  for (const texto of TEXTOS_DAS_CONFIGURACOES) assert.ok(mostra(diario.textoDasConfiguracoes, texto), `${lado}: Configurações não abriu (sem "${texto}" na tela)`);
  assert.strictEqual(diario.clicouNaSecaoApi, true, `${lado}: não achei a seção API em Configurações`);
}

async function provarConfiguracoes(pasta) {
  const { diario: main } = await verNoApp({ lado: 'main', raiz: raizDaMain, pasta });
  const { diario: head } = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  conferirConfiguracoes('main', main);
  conferirConfiguracoes('head', head);
  const faltamNaMain = TEXTOS_DO_AGENTE_FILHO.filter((texto) => !mostra(main.textoDaSecaoApi, texto));
  assert.deepStrictEqual(faltamNaMain, [], `main: a seção API não mostrou ${faltamNaMain.join(', ')}; a conferência do head não provaria nada`);
  const sobrasNoHead = TEXTOS_DO_AGENTE_FILHO.filter((texto) => mostra(head.textoDaSecaoApi, texto));
  assert.deepStrictEqual(sobrasNoHead, [], `head: a seção API de Configurações ainda mostra ${sobrasNoHead.join(', ')}`);
  semErroDoAgente('head', head.errosDasConfiguracoes);
  console.log(`main e head: Ajustes abre Configurações com ${TEXTOS_DAS_CONFIGURACOES.map((texto) => `"${texto}"`).join(' e ')}`);
  console.log(`main: a seção API mostra ${TEXTOS_DO_AGENTE_FILHO.map((texto) => `"${texto}"`).join(' e ')}`);
  console.log(`head: a seção API de Configurações sem ${TEXTOS_DO_AGENTE_FILHO.map((texto) => `"${texto}"`).join(' nem ')}; erros do console ao abrir ${JSON.stringify(head.errosDasConfiguracoes)}`);
  return 'no app inteiro (main.js real, dados temporários) o botão Ajustes abre Configurações na main e no head, e a seção API do head não mostra o agente filho nem a chave do Sub-Agente, que a da main mostra';
}

function servirOVideo() {
  const pedidos = [];
  const servidor = http.createServer((pedido, resposta) => {
    pedidos.push(`${pedido.method} ${pedido.url}`);
    if (pedido.url !== `/${NOME_DO_VIDEO}.mp4`) {
      resposta.writeHead(404);
      return resposta.end();
    }
    const tamanho = fs.statSync(VIDEO_DE_TESTE).size;
    resposta.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': tamanho, 'Accept-Ranges': 'none' });
    if (pedido.method === 'HEAD') return resposta.end();
    fs.createReadStream(VIDEO_DE_TESTE).pipe(resposta);
  });
  return new Promise((resolver) => servidor.listen(0, '127.0.0.1', () => resolver({ servidor, pedidos, endereco: `http://127.0.0.1:${servidor.address().port}/${NOME_DO_VIDEO}.mp4` })));
}

function pastaDoYtDlp(raiz) {
  const pasta = path.join(raiz, 'app', 'node_modules', 'youtube-dl-exec', 'bin');
  const executavel = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  assert.ok(fs.existsSync(path.join(pasta, executavel)), `o yt-dlp não está em ${pasta} (o postinstall do youtube-dl-exec não rodou na instalação do head)`);
  return pasta;
}

function arquivosBaixados(casa) {
  const pasta = path.join(casa, 'Downloads', 'Nova Downloads');
  return fs.existsSync(pasta) ? fs.readdirSync(pasta).map((nome) => path.join(pasta, nome)) : [];
}

function conferirODownload(diario, casa) {
  assert.strictEqual(diario.clicouNoBaixador, true, 'head: não achei BAIXADOR NOVA no menu');
  assert.ok(mostra(diario.textoDoBaixador, 'URL de Destino'), 'head: a tela do baixador não abriu (sem "URL de Destino")');
  assert.strictEqual(diario.preencheuOEndereco, true, 'head: não achei o campo de URL do baixador');
  assert.strictEqual(diario.clicouEmBaixar, true, 'head: o botão INICIAR DOWNLOAD não estava habilitado');
  assert.strictEqual(diario.download.status, 'COMPLETE', `head: o download terminou em ${diario.download.status}: ${diario.download.texto.slice(-800)}`);
  assert.ok(mostra(diario.download.texto, AVISO_DE_SALVO), `head: a tela não mostrou "${AVISO_DE_SALVO}"`);
  const baixados = arquivosBaixados(casa);
  const original = fs.readFileSync(VIDEO_DE_TESTE);
  const igual = baixados.find((arquivo) => fs.readFileSync(arquivo).equals(original));
  assert.ok(igual, `head: nenhum arquivo em ${path.join(casa, 'Downloads', 'Nova Downloads')} é o vídeo de teste: ${JSON.stringify(baixados)}`);
  return igual;
}

async function provarBaixador(pasta) {
  const binarios = pastaDoYtDlp(raizDoHead);
  const { servidor, pedidos, endereco } = await servirOVideo();
  try {
    const extra = { PATH: `${binarios}${path.delimiter}${process.env.PATH || ''}` };
    const { diario, casa } = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta, extra, video: endereco });
    const baixado = conferirODownload(diario, casa);
    semErroDoAgente('head', diario.errosDoBaixador);
    assert.ok(!fs.existsSync(path.join(os.homedir(), 'Downloads', 'Nova Downloads', path.basename(baixado))), 'o vídeo de teste foi parar na pasta Downloads do dono');
    console.log(`head: BAIXADOR NOVA abriu, baixou ${endereco} (${fs.statSync(baixado).size} bytes, igual ao vídeo de teste) para ${baixado}; pedidos ao servidor ${JSON.stringify(pedidos)}`);
    console.log(`head: tela no fim "${diario.download.texto.match(/status:\s*complete/i)[0]}" e "${AVISO_DE_SALVO}"; erros do console no baixador ${JSON.stringify(diario.errosDoBaixador)}`);
    return 'no app inteiro (main.js real, dados e HOME temporários) o BAIXADOR NOVA do head baixa um vídeo curto de teste, servido em 127.0.0.1, para a pasta Downloads temporária, e a tela mostra COMPLETE';
  } finally {
    servidor.close();
  }
}

async function provarVoz(pasta) {
  const { diario } = await verNoApp({ lado: 'head', raiz: raizDoHead, pasta });
  assert.ok(!diario.chaveDoGemini, `head: o app do lote tem chave do Gemini (${JSON.stringify(diario.chaveDoGemini)}); a prova sem chave não vale`);
  assert.strictEqual(diario.contouOMicrofone, true, 'head: não consegui vigiar o pedido do microfone');
  assert.strictEqual(diario.clicouNaVoz, true, 'head: não achei o botão Potência de IA na tela inicial');
  assert.ok(diario.erroDaChave, `head: a voz não deu o erro da chave do Gemini; erros do console ${JSON.stringify(diario.errosDaVoz)}`);
  assert.ok(diario.erroDaChave.includes(ERRO_DA_CHAVE_DA_VOZ), `head: o erro da voz não diz para configurar a chave: ${diario.erroDaChave}`);
  assert.strictEqual(diario.pedidosDoMicrofone, 0, 'head: a voz pediu o microfone antes de ter a chave');
  const conectada = VOZ_CONECTADA.filter((texto) => mostra(diario.textoDepoisDaVoz, texto));
  assert.deepStrictEqual(conectada, [], `head: a tela diz que a voz conectou sem chave (${conectada.join(', ')})`);
  semErroDoAgente('head', diario.errosDaVoz);
  console.log(`head: get-gemini-token devolveu ${JSON.stringify(diario.chaveDoGemini)}; Potência de IA iniciou a conexão do Gemini Live, que parou com "${diario.erroDaChave}"`);
  console.log(`head: pedidos do microfone ${diario.pedidosDoMicrofone}; a tela não mostra ${VOZ_CONECTADA.join(' nem ')}; erros do console na voz ${JSON.stringify(diario.errosDaVoz)}`);
  return 'no app inteiro do head (main.js real, dados temporários, sem chave) o botão Potência de IA inicia a conexão da voz com o Gemini Live, que para antes do microfone com o erro pedindo a chave do Gemini nos Ajustes';
}

const PARTES = {
  'tela-inicial': provarTelaInicial,
  configuracoes: provarConfiguracoes,
  baixador: provarBaixador,
  voz: provarVoz,
};

async function principal() {
  assert.ok(PARTES[PARTE], `--parte deve ser uma de: ${Object.keys(PARTES).join(', ')}`);
  const { pasta, criada } = pastaDeTrabalho();
  try {
    const resumo = await PARTES[PARTE](pasta);
    if (resumo) console.log(`PASSOU: ${resumo}`);
  } finally {
    if (criada) fs.rmSync(criada, { recursive: true, force: true });
  }
}

principal().catch((erro) => {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exit(1);
});
