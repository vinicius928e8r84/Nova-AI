'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const {execFile} = require('child_process');
function run(file,args=[],options={}) {
  return new Promise((resolve,reject)=>execFile(file,args,{timeout:15000,...options},(error,stdout)=>error?reject(error):resolve(String(stdout).trim())));
}
function tool(name) {
  const dirs = [process.resourcesPath && path.join(process.resourcesPath,'bin'),path.join(__dirname,'../../resources/bin'),'/opt/homebrew/bin','/usr/local/bin',path.join(os.homedir(),'Library/Android/sdk/platform-tools'),...(process.env.PATH||'').split(':')].filter(Boolean);
  return dirs.map(d=>path.join(d,name)).find(p=>{try{fs.accessSync(p,fs.constants.X_OK);return true;}catch{return false;}})||null;
}
const NOMES_DOS_NAVEGADORES={chrome:['Google Chrome','Google Chrome for Testing'],brave:['Brave Browser'],vivaldi:['Vivaldi'],firefox:['Firefox'],edge:['Microsoft Edge']};
const executavelDoApp = nome=>nome==='Firefox'?'firefox':nome;
function pastasEmbutidas() {
  return [process.resourcesPath&&path.join(process.resourcesPath,'browsers'),path.join(__dirname,'../../browsers')].filter(Boolean);
}
function appsDoNavegador(kind,nome,embutidas) {
  const instalados=['/Applications',path.join(os.homedir(),'Applications')].map(root=>path.join(root,nome+'.app'));
  return [...instalados,...embutidas.map(root=>path.join(root,kind,nome+'.app'))];
}
function executaveisCandidatos(kind,embutidas) {
  const nomes=NOMES_DOS_NAVEGADORES[kind]||NOMES_DOS_NAVEGADORES.chrome;
  return nomes.flatMap(nome=>appsDoNavegador(kind,nome,embutidas).map(app=>path.join(app,'Contents','MacOS',executavelDoApp(nome))));
}
function chromiumDoPlaywright() {
  try {const p=require('playwright').chromium.executablePath();if(fs.existsSync(p))return p;}catch{}
  return null;
}
function chromiumDeReserva(embutidas) {
  const {findBundledChromiumExecutable}=require('./platform-utils');
  return findBundledChromiumExecutable(embutidas)||chromiumDoPlaywright();
}
function browser(kind='chrome') {
  const embutidas=pastasEmbutidas();
  const encontrado=executaveisCandidatos(kind,embutidas).find(p=>fs.existsSync(p));
  if(encontrado)return encontrado;
  return kind==='chrome'?chromiumDeReserva(embutidas):null;
}
module.exports={run,tool,browser};
