'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const raiz = path.resolve(process.env.NOVA_LOTE_RAIZ || process.cwd());
const iphoneSh = path.join(raiz, 'iphone', 'automacao-de-prova', 'iphone.sh');
const venvInstalado = process.env.IPHONE_AUTO_VENV || path.join(os.homedir(), '.local', 'share', 'iphone-auto', 'venv');
const FOCO = ['621', '900'];
const DISPARO = ['621', '1950'];
const FAIXAS = { abrir_ate_o_foco: [2000, 4500], espera_do_foco: [600, 1900], duracao: [60, 140] };
const SEQUENCIAS = 3;

const naoDeu = motivo => { console.log(`NÃO DEU | câmera com ritmo de mão | ${motivo}`); process.exit(1); };
const conferencias = [];
const conferir = (nome, passou, detalhe) => { conferencias.push(passou); console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`); };

function rodarUmaSequencia(arquivoDoRitmo) {
  const inicio = Date.now();
  const ambiente = { ...process.env, IPHONE_AUTO_RITMO: arquivoDoRitmo, IPHONE_AUTO_VENV: venvInstalado };
  const resultado = spawnSync('bash', [iphoneSh, 'camera', ...FOCO, ...DISPARO], { env: ambiente, encoding: 'utf8', timeout: 90000 });
  if (resultado.status !== 0) naoDeu(`o iphone.sh camera saiu com ${resultado.status}: ${String(resultado.stderr || resultado.error).trim()}`);
  return { gasto: Date.now() - inicio, ritmo: JSON.parse(fs.readFileSync(arquivoDoRitmo, 'utf8')) };
}

if (!fs.existsSync(iphoneSh)) naoDeu(`${iphoneSh} não existe`);
if (!fs.existsSync(path.join(venvInstalado, 'bin', 'python'))) naoDeu(`sem o venv da ferramenta em ${venvInstalado} (instale a ferramenta em ~/.local/share/iphone-auto ou defina IPHONE_AUTO_VENV)`);
const pasta = fs.mkdtempSync(path.join(process.env.NOVA_LOTE_DADOS || os.tmpdir(), 'prova-camera-humana-'));
const arquivoDoRitmo = path.join(pasta, 'ritmo.json');
const corridas = [];
for (let i = 0; i < SEQUENCIAS; i += 1) corridas.push(rodarUmaSequencia(arquivoDoRitmo));

corridas.forEach(({ gasto, ritmo }, i) => {
  for (const [nome, [menor, maior]] of Object.entries(FAIXAS)) conferir(`sequência ${i + 1}: ${nome}`, ritmo[nome] >= menor && ritmo[nome] <= maior, `${ritmo[nome]} ms na faixa ${menor} a ${maior}`);
  const minimo = ritmo.abrir_ate_o_foco + ritmo.espera_do_foco;
  conferir(`sequência ${i + 1}: tempo gasto`, gasto >= minimo, `${gasto} ms, ao menos os dois intervalos (${minimo} ms)`);
});
for (const nome of Object.keys(FAIXAS)) {
  const seguidos = corridas.slice(1).every(({ ritmo }, i) => ritmo[nome] !== corridas[i].ritmo[nome]);
  conferir(`${nome} muda de uma sequência para a outra`, seguidos, corridas.map(({ ritmo }) => ritmo[nome]).join(', '));
}
process.exit(conferencias.every(Boolean) ? 0 : 1);
