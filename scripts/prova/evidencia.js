'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const apelido = nome => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function criarEvidencia({ data, numero, maquina, raiz = path.join(os.homedir(), 'Nova-AI-reservas') }) {
  const pasta = path.join(raiz, `${data}-lote`, String(numero));
  const garantir = relativo => {
    const completo = path.join(pasta, relativo);
    fs.mkdirSync(path.dirname(completo), { recursive: true });
    return completo;
  };
  return {
    pasta,
    gravarTexto: (relativo, texto) => fs.writeFileSync(garantir(relativo), texto),
    guardarArquivo: (remoto, relativo) => maquina.baixar(remoto, garantir(relativo)).catch(() => null),
    gravarItens(itens) {
      itens.forEach((item, indice) => {
        const base = `itens/${String(indice + 1).padStart(2, '0')}-${apelido(item.nome)}`;
        if (item.main !== undefined) fs.writeFileSync(garantir(`${base}.main.txt`), String(item.main));
        if (item.head !== undefined) fs.writeFileSync(garantir(`${base}.head.txt`), String(item.head));
      });
      fs.writeFileSync(garantir('itens.json'), JSON.stringify(itens.map(({ nome, origem, estado, detalhe }) => ({ nome, origem, estado, detalhe })), null, 2));
    },
  };
}

module.exports = { apelido, criarEvidencia };
