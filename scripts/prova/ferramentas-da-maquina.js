'use strict';

const PYMOBILEDEVICE3 = 'pymobiledevice3';
const CONSERTO_DO_PYMOBILEDEVICE3 = 'instale no Mac de prova com `python3 -m venv ~/.nova-prova && ~/.nova-prova/bin/pip install pymobiledevice3` (o lote acha ~/.nova-prova/bin/pymobiledevice3) ou defina NOVA_PYMOBILEDEVICE3 no ambiente do ssh do Mac';

const ACHAR_O_PYMOBILEDEVICE3 = [
  'for c in "$NOVA_PYMOBILEDEVICE3" "$1/.nova-prova/bin/pymobiledevice3" "$1/.local/bin/pymobiledevice3" /opt/homebrew/bin/pymobiledevice3 /usr/local/bin/pymobiledevice3; do',
  '  if [ -n "$c" ] && [ -x "$c" ]; then echo "$c"; exit 0; fi',
  'done',
  'exit 1',
].join('\n');

const SEM_FERRAMENTAS = { ambiente: {}, faltas: [] };

async function acharAsFerramentas(maquina, home) {
  if (maquina.nome !== 'mac') return SEM_FERRAMENTAS;
  const resposta = await maquina.executar(['sh', '-c', ACHAR_O_PYMOBILEDEVICE3, 'sh', home]);
  const caminho = resposta.codigo === 0 ? resposta.saida.trim() : '';
  if (caminho) return { ambiente: { NOVA_PYMOBILEDEVICE3: caminho }, faltas: [] };
  return { ambiente: {}, faltas: [{ ferramenta: PYMOBILEDEVICE3, conserto: CONSERTO_DO_PYMOBILEDEVICE3 }] };
}

const naoPassouSozinho = resposta => resposta.codigo !== 0 || resposta.naoDeu.length > 0;

function comAsFaltasCitadas(resposta, faltas = []) {
  if (!naoPassouSozinho(resposta)) return resposta;
  const citadas = faltas.filter(falta => resposta.texto.includes(falta.ferramenta));
  return { ...resposta, naoDeu: [...resposta.naoDeu, ...citadas.map(falta => ({ oQue: `o ${falta.ferramenta} falta na máquina`, motivo: falta.conserto }))] };
}

module.exports = { CONSERTO_DO_PYMOBILEDEVICE3, acharAsFerramentas, comAsFaltasCitadas };
