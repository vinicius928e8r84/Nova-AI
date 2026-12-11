'use strict';

const fs = require('fs');
const path = require('path');

const APPS_INSTALADOS_NO_MAC = ['/Applications/Nova AI Mac.app', '/Applications/Encenario.app'];

function appInstaladoNoMac(existe = fs.existsSync) {
  return APPS_INSTALADOS_NO_MAC.find((app) => existe(app)) || APPS_INSTALADOS_NO_MAC[0];
}

const recursosDoAppNoMac = (existe = fs.existsSync) => path.join(appInstaladoNoMac(existe), 'Contents', 'Resources');

module.exports = { APPS_INSTALADOS_NO_MAC, appInstaladoNoMac, recursosDoAppNoMac };
