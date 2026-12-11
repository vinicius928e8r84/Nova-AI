'use strict';

const fs = require('fs');
const path = require('path');

const PAGINA = path.join(__dirname, 'pagina.js');

const scriptDaPagina = () => `window.__prova562 = { chamadas: [] };${fs.readFileSync(PAGINA, 'utf8')}\n;undefined`;

module.exports = { scriptDaPagina };
