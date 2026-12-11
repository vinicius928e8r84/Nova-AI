'use strict';

const { igual, linhasDoCorpo, trechoDaSecao, valoresDe } = require('../regras/corpo-da-pr');

const SECAO_DO_ROTEIRO = 'Roteiro de prova';
const PLATAFORMAS = ['mac', 'windows'];
const PROGRAMAS_PERMITIDOS = ['node', 'npm', 'npx', 'bash', 'python3'];
const ITEM = /^\s*(?:[-*]|\d+[.)])\s+(.+?):\s*`([^`]+)`\s*$/;
const ESTADO_SO_MAC = 'so-mac';
const MARCA_SO_MAC = /^\[\s*s[óo]\s+mac\s*\]\s*/i;

function separarPalavras(comando) {
  const palavras = comando.match(/"[^"]*"|'[^']*'|\S+/g) || [];
  return palavras.map(palavra => palavra.replace(/^(["'])(.*)\1$/, '$2'));
}

function itemDaLinha(crua) {
  const achado = ITEM.exec(crua);
  if (!achado) return null;
  const argv = separarPalavras(achado[2]);
  const permitido = PROGRAMAS_PERMITIDOS.includes(argv[0]);
  const nome = achado[1].trim();
  return { nome: nome.replace(MARCA_SO_MAC, ''), soMac: MARCA_SO_MAC.test(nome), argv, recusa: permitido ? null : `o programa "${argv[0]}" não está entre ${PROGRAMAS_PERMITIDOS.join(', ')}` };
}

function plataformasPedidas(textos) {
  const pedidas = (valoresDe(textos, 'Plataformas')[0] || 'mac').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return PLATAFORMAS.filter(plataforma => pedidas.includes(plataforma));
}

function soWindowsDeclarado(textos) {
  const linhas = valoresDe(textos, 'Plataformas');
  if (linhas.length !== 1) return false;
  const pedidas = linhas[0].toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return pedidas.length > 0 && pedidas.every(plataforma => plataforma === 'windows');
}

function menuDeclarado(textos, campo) {
  return valoresDe(textos, campo).flatMap(valor => valor.split(';').map(entrada => entrada.trim()).filter(Boolean));
}

function lerRoteiro(corpo) {
  const trecho = trechoDaSecao(linhasDoCorpo(corpo), SECAO_DO_ROTEIRO);
  if (!trecho) return null;
  const validas = trecho.filter(linha => linha.vale);
  const textos = validas.map(linha => linha.texto);
  const plataformas = plataformasPedidas(textos);
  const itens = validas.map(linha => itemDaLinha(linha.crua)).filter(Boolean);
  const soWindows = soWindowsDeclarado(textos) && !itens.some(item => item.soMac);
  return { plataformas: plataformas.length ? plataformas : ['mac'], soWindows, menuSem: menuDeclarado(textos, 'Menu sem'), menuCom: menuDeclarado(textos, 'Menu com'), itens };
}

function plataformasJaProvadas(corpo, head) {
  const trecho = trechoDaSecao(linhasDoCorpo(corpo), 'Prova real');
  const textos = (trecho || []).filter(linha => linha.vale).map(linha => linha.texto);
  if (!valoresDe(textos, 'Head').some(valor => igual(valor, head))) return {};
  return Object.fromEntries(PLATAFORMAS.map(nome => [nome, (valoresDe(textos, `Plataforma ${nome}`)[0] || '').toUpperCase()]).filter(([, estado]) => estado));
}

module.exports = { ESTADO_SO_MAC, PLATAFORMAS, PROGRAMAS_PERMITIDOS, SECAO_DO_ROTEIRO, lerRoteiro, plataformasJaProvadas, separarPalavras };
