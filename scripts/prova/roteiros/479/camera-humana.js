'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const iphoneSh = path.join(raiz, 'iphone', 'automacao-de-prova', 'iphone.sh');
const venvInstalado = process.env.IPHONE_AUTO_VENV || path.join(os.userInfo().homedir, '.local', 'share', 'iphone-auto', 'venv');
const FOCO = ['621', '900'];
const DISPARO = ['621', '1950'];
const FAIXAS = { abrir_ate_o_foco: [2000, 4500], espera_do_foco: [600, 1900], duracao: [60, 140] };
const SEQUENCIAS = 3;

function naoDeu(motivo) {
  console.log(`NÃO DEU | câmera com ritmo de mão | ${motivo}`);
  process.exit(1);
}

function faltaDaFerramenta() {
  if (!fs.existsSync(iphoneSh)) return `${iphoneSh} não existe`;
  if (!fs.existsSync(path.join(venvInstalado, 'bin', 'python'))) return `sem o venv da ferramenta em ${venvInstalado} (instale a ferramenta em ~/.local/share/iphone-auto ou defina IPHONE_AUTO_VENV)`;
  return null;
}

function rodarUmaSequencia(arquivoDoRitmo) {
  const inicio = Date.now();
  const ambiente = { ...process.env, IPHONE_AUTO_RITMO: arquivoDoRitmo, IPHONE_AUTO_VENV: venvInstalado };
  const resultado = spawnSync('bash', [iphoneSh, 'camera', ...FOCO, ...DISPARO], { env: ambiente, encoding: 'utf8', timeout: 90000 });
  if (resultado.status !== 0) naoDeu(`o iphone.sh camera saiu com ${resultado.status}: ${String(resultado.stderr || resultado.error).trim()}`);
  return { gasto: Date.now() - inicio, ritmo: JSON.parse(fs.readFileSync(arquivoDoRitmo, 'utf8')) };
}

function rodarAsSequencias() {
  const pasta = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'prova-camera-humana-'));
  const arquivoDoRitmo = path.join(pasta, 'ritmo.json');
  return Array.from({ length: SEQUENCIAS }, () => rodarUmaSequencia(arquivoDoRitmo));
}

function conferenciasDaSequencia({ gasto, ritmo }, numero) {
  const dasFaixas = Object.entries(FAIXAS).map(([nome, [menor, maior]]) => ({
    nome: `sequência ${numero}: ${nome}`,
    passou: ritmo[nome] >= menor && ritmo[nome] <= maior,
    detalhe: `${ritmo[nome]} ms na faixa ${menor} a ${maior}`,
  }));
  const minimo = ritmo.abrir_ate_o_foco + ritmo.espera_do_foco;
  return [...dasFaixas, { nome: `sequência ${numero}: tempo gasto`, passou: gasto >= minimo, detalhe: `${gasto} ms, ao menos os dois intervalos (${minimo} ms)` }];
}

function conferenciasDaMudanca(corridas) {
  return Object.keys(FAIXAS).map(nome => ({
    nome: `${nome} muda de uma sequência para a outra`,
    passou: corridas.slice(1).every(({ ritmo }, i) => ritmo[nome] !== corridas[i].ritmo[nome]),
    detalhe: corridas.map(({ ritmo }) => ritmo[nome]).join(', '),
  }));
}

function main() {
  const falta = faltaDaFerramenta();
  if (falta) naoDeu(falta);
  const corridas = rodarAsSequencias();
  const conferencias = [...corridas.flatMap((corrida, i) => conferenciasDaSequencia(corrida, i + 1)), ...conferenciasDaMudanca(corridas)];
  for (const { nome, passou, detalhe } of conferencias) console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
  process.exit(conferencias.every(({ passou }) => passou) ? 0 : 1);
}

main();
