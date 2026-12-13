'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { proximaVersao } = require('./versao');

const PACOTE_DO_APP = path.join(__dirname, '..', '..', 'app', 'package.json');

function tagsDoRepositorio() {
  return execFileSync('git', ['tag', '--list'], { encoding: 'utf8' }).split('\n').filter(Boolean);
}

if (require.main === module) {
  try {
    const versaoDoApp = JSON.parse(fs.readFileSync(PACOTE_DO_APP, 'utf8')).version;
    console.log(proximaVersao({ versaoDoApp, tagsDosReleases: tagsDoRepositorio() }));
  } catch (erro) {
    console.error(erro.message);
    process.exit(1);
  }
}

module.exports = { tagsDoRepositorio };
