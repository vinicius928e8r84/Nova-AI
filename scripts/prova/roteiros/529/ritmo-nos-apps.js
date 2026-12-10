'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');

const RAIZ = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const CASA = os.userInfo().homedir;
const IPHONE_SH = path.join(RAIZ, 'iphone', 'automacao-de-prova', 'iphone.sh');
const VENV = process.env.IPHONE_AUTO_VENV || path.join(CASA, '.local', 'share', 'iphone-auto', 'venv');
const PAGINAS = path.join(RAIZ, 'scripts', 'prova', 'camera');
const CHAVE = path.join(CASA, '.ssh', 'id_ed25519');
const HOSTS = path.join(CASA, '.ssh', 'known_hosts_iphone');
const PORTA_DA_PAGINA = 8765;
const SEQUENCIAS = 3;
const FAIXAS = { abrir_ate_o_foco: [2000, 4500], espera_do_foco: [600, 1900], duracao: [60, 140] };
const FAIXA_DO_BOTAO = [4600, 7000];
const FOLGA_DA_DURACAO_MS = 40;
const FOLGA_DO_INTERVALO_MS = 150;
const ESPERA_DA_FOTO_MS = 4000;
const ESPERA_DA_PAGINA_MS = 15000;
const SSH = ['-p', '2222', '-i', CHAVE, '-o', 'IdentitiesOnly=yes', '-o', `UserKnownHostsFile=${HOSTS}`, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5'];

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));
const falhas = [];

function conferir(nome, passou, detalhe) {
  if (!passou) falhas.push(nome);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function naoDeu(app, motivo) {
  console.log(`NÃO DEU | ritmo de mão em ${app} | ${motivo}`);
  process.exit(1);
}

const noAparelho = comando => execFileSync('ssh', [...SSH, 'mobile@127.0.0.1', `PATH=/var/jb/usr/bin:/var/jb/bin:/usr/bin:/bin; ${comando}`]).toString().trim();
const contarFotos = () => Number(noAparelho('ls /var/mobile/Media/DCIM/*/ 2>/dev/null | wc -l'));

function faltaDaFerramenta() {
  if (!fs.existsSync(path.join(VENV, 'bin', 'python'))) return `sem o venv da ferramenta em ${VENV} (instale a ferramenta em ~/.local/share/iphone-auto ou defina IPHONE_AUTO_VENV)`;
  if (!fs.existsSync(CHAVE) || !fs.existsSync(HOSTS)) return `sem a chave ${CHAVE} ou a lista ${HOSTS} do iPhone`;
  return null;
}

const ambienteDoGesto = arquivoDoRitmo => ({
  ...process.env,
  HOME: CASA,
  IPHONE_AUTO_RITMO: arquivoDoRitmo,
  IPHONE_AUTO_VENV: VENV,
  IPHONE_SSH_HOST: '127.0.0.1',
  IPHONE_SSH_IDENTITY: CHAVE,
  IPHONE_SSH_KNOWN_HOSTS: HOSTS,
});

function rodarASequencia(app, argumentos, arquivoDoRitmo) {
  const inicio = Date.now();
  const resultado = spawnSync('bash', [IPHONE_SH, 'camera', ...argumentos.map(String)], { env: ambienteDoGesto(arquivoDoRitmo), encoding: 'utf8', timeout: 120000 });
  if (resultado.status !== 0) naoDeu(app, `o iphone.sh camera saiu com ${resultado.status}: ${String(resultado.stderr || resultado.error).trim()}`);
  return { gasto: Date.now() - inicio, ritmo: JSON.parse(fs.readFileSync(arquivoDoRitmo, 'utf8')) };
}

const nomesDoCaminho = quantos => Array.from({ length: quantos }, (_, i) => `ate_o_botao_${i + 1}`);

function faixasDoApp(botoes) {
  return { ...FAIXAS, ...Object.fromEntries(nomesDoCaminho(botoes).map(nome => [nome, FAIXA_DO_BOTAO])) };
}

function conferirORitmo(corrida, numero, faixas) {
  for (const [nome, [menor, maior]] of Object.entries(faixas)) {
    const valor = corrida.ritmo[nome];
    conferir(`sequência ${numero}: ${nome} da ferramenta`, valor >= menor && valor <= maior, `${valor} ms na faixa ${menor} a ${maior}`);
  }
  const intervalos = Object.keys(faixas).filter(nome => nome !== 'duracao');
  const minimo = intervalos.reduce((soma, nome) => soma + corrida.ritmo[nome], 0);
  conferir(`sequência ${numero}: tempo gasto`, corrida.gasto >= minimo, `${corrida.gasto} ms, ao menos a soma dos intervalos (${minimo} ms)`);
}

function conferirAMudanca(rotulo, valores) {
  const mudou = valores.slice(1).every((valor, i) => valor !== valores[i]);
  conferir(`${rotulo} muda de uma sequência para a outra`, mudou, valores.join(', '));
}

function fotoNaCamera() {
  let antes;
  return {
    antes: () => { antes = contarFotos(); },
    depois: async numero => {
      await esperar(ESPERA_DA_FOTO_MS);
      const depois = contarFotos();
      conferir(`sequência ${numero}: o disparo chegou à Câmera`, depois === antes + 1, `arquivos em DCIM: ${antes} antes, ${depois} depois`);
      return {};
    },
  };
}

function iniciarAPagina(pasta) {
  const saida = path.join(pasta, 'safari.jsonl');
  fs.writeFileSync(saida, '');
  const servidor = spawn('python3', ['-I', path.join(PAGINAS, 'servidor-da-pagina.py'), PAGINAS, String(PORTA_DA_PAGINA), saida], { stdio: 'ignore' });
  const tunel = spawn('ssh', [...SSH, '-o', 'ExitOnForwardFailure=yes', '-N', '-R', `${PORTA_DA_PAGINA}:127.0.0.1:${PORTA_DA_PAGINA}`, 'mobile@127.0.0.1'], { stdio: 'ignore' });
  process.on('exit', () => { tunel.kill(); servidor.kill(); });
  return saida;
}

async function resultadoDaPagina(saida, numero) {
  const limite = Date.now() + ESPERA_DA_PAGINA_MS;
  while (Date.now() < limite) {
    const linhas = fs.readFileSync(saida, 'utf8').split('\n').filter(Boolean);
    if (linhas.length >= numero) return JSON.parse(linhas[numero - 1]).eventos;
    await esperar(250);
  }
  return null;
}

function medidaDosToques(eventos) {
  const pronta = eventos.find(e => e.tipo === 'camera-pronta');
  const [foco, disparo] = eventos.filter(e => e.tipo === 'toque');
  if (!pronta || !disparo) return null;
  return { pronta, foco, disparo, intervalo: disparo.inicio - foco.fim };
}

function conferirOsToques(medida, ritmo, numero) {
  const { pronta, foco, disparo, intervalo } = medida;
  const [menor, maior] = FAIXAS.duracao;
  for (const [nome, toque] of [['foco', foco], ['disparo', disparo]]) {
    const duracao = toque.fim - toque.inicio;
    conferir(`sequência ${numero}: duração do toque de ${nome} medida no Safari`, duracao >= menor - FOLGA_DA_DURACAO_MS && duracao <= maior + FOLGA_DA_DURACAO_MS, `${duracao} ms`);
    conferir(`sequência ${numero}: o dedo do ${nome} deslizou no Safari`, toque.dx !== 0 || toque.dy !== 0, `${toque.dx}, ${toque.dy} px`);
  }
  const diferencaDoDisparo = Math.abs(disparo.fim - disparo.inicio - ritmo.duracao);
  conferir(`sequência ${numero}: duração do disparo no Safari bate com a da ferramenta`, diferencaDoDisparo <= FOLGA_DA_DURACAO_MS, `Safari ${disparo.fim - disparo.inicio} ms, ferramenta ${ritmo.duracao} ms`);
  conferir(`sequência ${numero}: espera do foco medida no Safari`, Math.abs(intervalo - ritmo.espera_do_foco) <= FOLGA_DO_INTERVALO_MS, `Safari ${intervalo} ms, ferramenta ${ritmo.espera_do_foco} ms`);
  conferir(`sequência ${numero}: o foco chegou depois da câmera pronta`, foco.t > pronta.t, `câmera pronta em ${pronta.t} ms, foco em ${foco.t} ms`);
}

function toquesNoSafari(pasta) {
  const saida = iniciarAPagina(pasta);
  return {
    pronta: esperar(2000),
    depois: async (numero, ritmo) => {
      const eventos = await resultadoDaPagina(saida, numero);
      if (!eventos) naoDeu('Safari', `a página não mandou o resultado da sequência ${numero} em ${ESPERA_DA_PAGINA_MS} ms (túnel na porta ${PORTA_DA_PAGINA} ou Safari fora da página)`);
      const medida = medidaDosToques(eventos);
      if (!medida) naoDeu('Safari', `a página não abriu a câmera ou não recebeu os dois toques: ${JSON.stringify(eventos)} (ponha Ajustes > Safari > Câmera em Permitir)`);
      conferirOsToques(medida, ritmo, numero);
      return { 'espera do foco medida no Safari': medida.intervalo };
    },
  };
}

const enderecoDaPagina = numero => `http://localhost:${PORTA_DA_PAGINA}/pagina-de-prova.html?modo=toques&sequencia=${numero}-${Date.now()}`;

const respostaDoAparelho = comando => { try { return noAparelho(comando); } catch { return ''; } };
const appsQueAPonteViu = () => { try { return JSON.parse(noAparelho('cat /var/tmp/obs-graph-bridge-status.json')).observedAppIDs || []; } catch { return []; } };

function capturar(arquivo) {
  const resultado = spawnSync('bash', [IPHONE_SH, 'shot', arquivo], { env: ambienteDoGesto(''), encoding: 'utf8', timeout: 60000 });
  return resultado.status === 0 && fs.existsSync(arquivo) ? arquivo : `sem captura (${String(resultado.stderr || resultado.error).trim()})`;
}

function cameraDoApp(app) {
  return pasta => {
    let viuAntes;
    return {
      antes: () => {
        respostaDoAparelho(`killall ${app.processo}`);
        viuAntes = appsQueAPonteViu().includes(app.bundle);
      },
      depois: async numero => {
        const captura = capturar(path.join(pasta, `depois-do-disparo-${numero}.png`));
        const pid = respostaDoAparelho(`ps -ax -o pid=,command= | grep '/${app.processo}$'`).split(/\s+/)[0];
        conferir(`sequência ${numero}: ${app.nome} aberto pela sequência`, Boolean(pid), `pid ${pid || 'nenhum'}; captura depois do disparo: ${captura}`);
        const viu = appsQueAPonteViu().includes(app.bundle);
        conferir(`sequência ${numero}: a câmera do ${app.nome} abriu (observedAppIDs da ponte)`, viu, `${viu ? 'na lista' : 'fora da lista'}${viuAntes ? ', já estava antes da sequência' : ''}`);
        if (!viu || !pid) console.log(`NÃO DEU | ritmo de mão em ${app.nome}, sequência ${numero} | a sequência não chegou à câmera do app: confira na captura ${captura} se o caminho ${app.alvo().slice(1).join(' ')} ou o disparo ${app.disparo.join(' ')} (coordenadas estimadas, quadro 1242x2208) acertou o botão`);
        return {};
      },
    };
  };
}

function deTerceiro(nome, bundle, caminho, disparo) {
  const app = { nome, processo: nome, bundle, foco: [621, 1000], disparo, alvo: () => [bundle, ...caminho] };
  return { ...app, chegada: cameraDoApp(app) };
}

const APPS = {
  camera: { nome: 'Câmera', foco: [621, 900], disparo: [621, 1950], alvo: () => [], chegada: fotoNaCamera },
  safari: { nome: 'Safari', foco: [621, 1000], disparo: [621, 1600], alvo: numero => [enderecoDaPagina(numero)], chegada: toquesNoSafari },
  instagram: deTerceiro('Instagram', 'com.burbn.instagram', [130, 330], [621, 1960]),
  tiktok: deTerceiro('TikTok', 'com.zhiliaoapp.musically', [621, 2130], [621, 1880]),
  whatsapp: deTerceiro('WhatsApp', 'net.whatsapp.WhatsApp', [870, 2140, 1000, 170], [621, 1930]),
};

async function rodarOApp(app) {
  const pasta = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), `ritmo-${app.nome}-`));
  const arquivoDoRitmo = path.join(pasta, 'ritmo.json');
  const chegada = app.chegada(pasta);
  const botoes = Math.max(0, app.alvo(0).length - 1) / 2;
  const corridas = [];
  await chegada.pronta;
  for (let numero = 1; numero <= SEQUENCIAS; numero++) {
    if (chegada.antes) chegada.antes();
    const corrida = rodarASequencia(app.nome, [...app.foco, ...app.disparo, ...app.alvo(numero)], arquivoDoRitmo);
    conferirORitmo(corrida, numero, faixasDoApp(botoes));
    corridas.push({ ...corrida, medidas: await chegada.depois(numero, corrida.ritmo) });
  }
  for (const nome of Object.keys(faixasDoApp(botoes))) conferirAMudanca(`${nome} da ferramenta`, corridas.map(c => c.ritmo[nome]));
  for (const nome of Object.keys(corridas[0].medidas)) conferirAMudanca(nome, corridas.map(c => c.medidas[nome]));
}

async function principal() {
  const app = APPS[process.argv[2]];
  if (!app) naoDeu(process.argv[2], `app desconhecido; use ${Object.keys(APPS).join(', ')}`);
  const falta = faltaDaFerramenta();
  if (falta) naoDeu(app.nome, falta);
  await rodarOApp(app);
  process.exit(falhas.length ? 1 : 0);
}

principal().catch(erro => naoDeu(process.argv[2], erro.stack));
