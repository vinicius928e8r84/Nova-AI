'use strict';

const fs = require('fs');
const path = require('path');
const { app, systemPreferences } = require('electron');

const SAIDA = path.resolve(process.env.NOVA_LOTE1_SAIDA);
const PRAZO_TOTAL_EM_MS = 120000;
const PRAZO_DA_RESPOSTA_EM_MS = 60000;

const sairDeVerdade = app.exit.bind(app);
let conduzindo = true;

const doApp = nome => require(path.join(process.resourcesPath, 'app', 'electron', 'services', nome));

function comPrazo(promessa) {
  return Promise.race([promessa, new Promise(resolver => setTimeout(() => resolver({ semResposta: true }), PRAZO_DA_RESPOSTA_EM_MS))]);
}

async function conduzir() {
  const ajustesPedidos = [];
  const antes = systemPreferences.getMediaAccessStatus('camera');
  const comoSeVe = { systemPreferences, shell: { openExternal: async endereco => { ajustesPedidos.push(endereco); } }, platform: process.platform };
  const inicio = Date.now();
  const resposta = await comPrazo(doApp('camera-acesso').liberar(comoSeVe));
  return { antes, resposta, duracaoEmMs: Date.now() - inicio, depois: systemPreferences.getMediaAccessStatus('camera'), ajustesPedidos };
}

function sair() {
  conduzindo = false;
  app.quit();
}

app.exit = codigo => {
  if (!conduzindo) sairDeVerdade(codigo);
};
setTimeout(() => sairDeVerdade(4), PRAZO_TOTAL_EM_MS).unref();
app.whenReady().then(conduzir).then(resultado => {
  fs.writeFileSync(SAIDA, JSON.stringify(resultado));
  sair();
}, erro => {
  fs.writeFileSync(SAIDA, JSON.stringify({ erro: String(erro) }));
  sairDeVerdade(1);
});
