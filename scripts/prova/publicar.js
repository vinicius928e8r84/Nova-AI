'use strict';

const path = require('path');

const REGISTRAR = path.join(__dirname, '..', 'regras', 'registrar-na-pr.js');
const RAIZ_DO_REPOSITORIO = path.join(__dirname, '..', '..');
const NAO_PUBLICOU = /Nada foi publicado[^\n]*/;
const GRAVOU_O_CORPO = /Corpo gravado/;

function argumentosDoRegistro({ pr, cobertura, arquivoDaNota, opcoes }) {
  const args = [REGISTRAR, 'prova', '--pr', String(pr.numero), '--head', pr.head, '--cobertura', cobertura, '--nota', arquivoDaNota];
  return [...args, ...(opcoes.repo ? ['--repo', opcoes.repo] : []), ...(opcoes.publicar ? ['--publicar'] : [])];
}

const recusaDoRegistro = resposta => NAO_PUBLICOU.exec(resposta.saida);

const naoGravou = (resposta, publicar) => publicar && !GRAVOU_O_CORPO.test(resposta.saida);

const falhouAoPublicar = (resposta, publicar) => recusaDoRegistro(resposta) !== null || resposta.codigo === 2 || naoGravou(resposta, publicar);

const semGravar = resposta => [`o registro saiu com ${resposta.codigo} sem gravar o corpo`, (resposta.erro || '').trim()].filter(Boolean).join(': ');

function motivoDaRecusa(resposta) {
  const recusa = recusaDoRegistro(resposta);
  if (recusa) return recusa[0].slice(0, 300);
  return (resposta.codigo === 2 && resposta.saida.trim() ? resposta.saida.trim() : semGravar(resposta)).slice(0, 300);
}

const saidaCompleta = resposta => [resposta.saida, resposta.erro].filter(Boolean).join('\n');

async function publicarAProva(pedido, rodarLocal) {
  const resposta = await rodarLocal('node', argumentosDoRegistro(pedido), { cwd: RAIZ_DO_REPOSITORIO });
  if (falhouAoPublicar(resposta, pedido.opcoes.publicar)) return { publicada: false, detalhe: motivoDaRecusa(resposta), saida: saidaCompleta(resposta) };
  const { publicar } = pedido.opcoes;
  return { publicada: publicar, detalhe: publicar ? 'publicada no corpo da PR' : 'ensaio: nada foi publicado', saida: resposta.saida };
}

module.exports = { publicarAProva };
