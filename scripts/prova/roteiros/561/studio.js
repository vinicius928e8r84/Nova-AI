'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { TAMANHOS, conferir } = require('./conferir');

const NUMERO = 561;
const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const TEMPO_DO_ELETRON_EM_MS = 360000;
const SEM_CAIXA_DE_AREIA = process.platform === 'linux' ? ['--no-sandbox'] : [];
const semTela = () => process.platform === 'linux' && !process.env.DISPLAY;
const eletron = () => process.env.NOVA_PROVA_ELECTRON || require(path.join(raiz, 'app', 'node_modules', 'electron'));

function pastaDaProva() {
  const base = process.env.NOVA_LOTE_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), `nova-prova-${NUMERO}-`));
  const pasta = path.join(base, `prova-${NUMERO}-studio`);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

function comandoDoEletron(args) {
  const completos = [...args, '--use-mock-keychain', ...SEM_CAIXA_DE_AREIA];
  return semTela() ? ['xvfb-run', ['-a', eletron(), ...completos]] : [eletron(), completos];
}

function percorrerOStudio(pasta) {
  const saida = path.join(pasta, 'fotos');
  const args = [path.join(__dirname, 'condutor.js'), '--dist', path.join(raiz, 'app', 'dist'), '--dados', path.join(pasta, 'dados'), '--saida', saida];
  const ambiente = { ...process.env };
  delete ambiente.ELECTRON_RUN_AS_NODE;
  const [programa, argumentos] = comandoDoEletron(args);
  const feito = spawnSync(programa, argumentos, { encoding: 'utf8', env: ambiente, timeout: TEMPO_DO_ELETRON_EM_MS, windowsHide: true });
  if (feito.status !== 0) throw new Error(`o Electron saiu com ${feito.status}: ${String(feito.stderr || feito.error || '').slice(-2500)}`);
  return JSON.parse(fs.readFileSync(path.join(saida, 'diario.json'), 'utf8'));
}

function principal() {
  const pasta = pastaDaProva();
  const diario = percorrerOStudio(pasta);
  const falhas = conferir(diario);
  if (falhas.length) {
    console.error(`FALHOU:\n- ${falhas.join('\n- ')}\ndiário em ${path.join(pasta, 'fotos', 'diario.json')}`);
    process.exit(1);
  }
  for (const medido of diario.tamanhos) console.log(`${medido.largura}×${medido.altura}: abriu por "${medido.abertura.botao}" em ${JSON.stringify(medido.abertura.estado.caixa)}, botões ${medido.abertura.estado.botoes.join(', ')}; foto ${medido.foto}`);
  console.log(`PASSOU: em ${TAMANHOS.map(({ largura, altura }) => `${largura}×${altura}`).join(' e ')} o Encenario Studio abre em janela por cima do painel no palco de vídeo (brasa), com "Núcleo Pro ativo" uma vez só e o mesmo gerador; ← Painel, Esc, Minimizar e Fechar voltam ao painel, Maximizar ocupa a janela e Restaurar volta ao tamanho de abertura`);
}

try {
  principal();
} catch (erro) {
  console.error(erro && erro.stack ? erro.stack : erro);
  process.exit(1);
}
