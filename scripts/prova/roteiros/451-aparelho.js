'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RAIZ = process.env.NOVA_LOTE_RAIZ || process.cwd();
const SERVICOS = path.join(RAIZ, 'app', 'electron', 'services');
const AUTOMACAO = path.join(RAIZ, 'iphone', 'automacao-de-prova', 'iphone.sh');
const HOMEBREW = '/opt/homebrew/bin';
const CAMPOS_DESTA_PR = ['ExposureTime', 'FNumber', 'ISO', 'BrightnessValue', 'FocalLength', 'FocalLengthIn35mmFormat', 'LensModel'];
const CAMPOS_DE_FORA = ['ApertureValue', 'ShutterSpeedValue', 'ExposureProgram', 'ExposureMode', 'ExposureCompensation', 'LensInfo', 'SubjectArea', 'WhiteBalance'];
const LENTE_DA_PESQUISA = 'iPhone 8 Plus back dual camera 3.99mm f/1.8';
const falhas = [];

function conferir(nome, passou, detalhe) {
  if (!passou) falhas.push(nome);
  console.log(`${passou ? 'ok' : 'FALHOU'} | ${nome} | ${detalhe}`);
}

function naoDeu(o, motivo) {
  console.log(`NÃO DEU | ${o} | ${motivo}`);
  process.exit(0);
}

const gesto = (...argumentos) => execFileSync('bash', [AUTOMACAO, ...argumentos], { stdio: 'ignore' });
const esperar = segundos => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, segundos * 1000);

function comandoNoAparelho(comando, opcoes = {}) {
  const ssh = require(path.join(SERVICOS, 'tool-paths')).exigirOpenssh('ssh');
  const base = ['-p', '2222', ...require(path.join(SERVICOS, 'iphone-ssh')).sshOptions(), '-o', 'BatchMode=yes', 'mobile@127.0.0.1'];
  return execFileSync(ssh, [...base, comando], { maxBuffer: 256 * 1024 * 1024, ...opcoes });
}

function ferramentaDeExif() {
  const exiftool = path.join(HOMEBREW, 'exiftool');
  return fs.existsSync(exiftool) ? exiftool : null;
}

function fotoNova() {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'aparelho-451-'));
  const ultima = 'ls -t /var/mobile/Media/DCIM/*/*.HEIC /var/mobile/Media/DCIM/*/*.JPG 2>/dev/null | head -1';
  const antes = comandoNoAparelho(ultima).toString().trim();
  gesto('abrir', 'com.apple.camera');
  esperar(4);
  gesto('tap', 621, 1950);
  esperar(5);
  const depois = comandoNoAparelho(ultima).toString().trim();
  if (!depois || depois === antes) return null;
  const destino = path.join(pasta, path.basename(depois));
  fs.writeFileSync(destino, comandoNoAparelho(`cat ${depois}`));
  return destino;
}

function lerExif(exiftool, arquivo) {
  return JSON.parse(execFileSync(exiftool, ['-j', '-n', arquivo]).toString())[0];
}

function conferirADestaPR(exif) {
  for (const campo of CAMPOS_DESTA_PR) conferir(`o EXIF tem ${campo}`, exif[campo] !== undefined, `${exif[campo]}`);
  conferir('a lente é a da pesquisa (dupla, 3,99 mm f/1,8)', exif.LensModel === LENTE_DA_PESQUISA, `${exif.LensModel}`);
  conferir('marca e modelo como na linha de base', exif.Make === 'Apple' && exif.Model === 'iPhone 8 Plus', `${exif.Make} ${exif.Model}`);
  conferir('tamanho 4032 x 3024 e orientação 6', exif.ImageWidth === 4032 && exif.ImageHeight === 3024 && exif.Orientation === 6, `${exif.ImageWidth}x${exif.ImageHeight} orientação ${exif.Orientation}`);
  conferir('o horário tem fuso', typeof exif.OffsetTimeOriginal === 'string' && exif.OffsetTimeOriginal.length > 0, `${exif.DateTimeOriginal} ${exif.OffsetTimeOriginal}`);
}

function mostrarOQueFalta(exif) {
  const faltam = CAMPOS_DE_FORA.filter(campo => exif[campo] === undefined);
  console.log(`info | campos de fora desta PR que ainda faltam: ${faltam.join(', ') || 'nenhum'}`);
  console.log(`info | MeteringMode ${exif.MeteringMode} (a pesquisa: real 5, injetado 1)`);
  const maker = Object.keys(exif).filter(chave => /^(AE|AF|AWB|Acceleration|Focus|Runtime|Image(Capture|Unique)|Content|Burst|Camera)/.test(chave));
  console.log(`info | chaves de MakerNote lidas pelo exiftool: ${maker.length}`);
}

const exiftool = ferramentaDeExif();
if (!exiftool) naoDeu('ler o EXIF da foto', 'exiftool não está em /opt/homebrew/bin');
let arquivo;
try { arquivo = fotoNova(); } catch (erro) { naoDeu('tirar a foto no aparelho', erro.message.split('\n')[0]); }
if (!arquivo) naoDeu('tirar a foto no aparelho', 'nenhuma foto nova apareceu no DCIM depois do toque no obturador');
const exif = lerExif(exiftool, arquivo);
conferirADestaPR(exif);
mostrarOQueFalta(exif);
process.exit(falhas.length ? 1 : 0);
