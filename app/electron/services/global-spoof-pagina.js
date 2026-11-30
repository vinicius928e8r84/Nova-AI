'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ambiente = require('./global-spoof-pagina-ambiente');
const midia = require('./global-spoof-pagina-midia');
const iniciar = require('./global-spoof-pagina-iniciar');

const PASTA_DA_EXTENSAO = 'anti_detect_ext';
const MANIFESTO = {
  manifest_version: 3,
  name: 'Nova Stealth Injector',
  version: '4.0',
  content_scripts: [{
    matches: ['<all_urls>'],
    js: ['inject.js'],
    run_at: 'document_start',
    world: 'MAIN',
    all_frames: true,
    match_about_blank: true,
    match_origin_as_fallback: true,
  }],
};
const SEMENTE_DO_CANVAS = 42;
const SEMENTE_DO_WEBGL = 88;
const SEMENTE_DO_AUDIO = 0.0000001;
const NUCLEOS_PADRAO = 8;
const MEMORIA_PADRAO = 8;
const PLATAFORMA_DE_COMPUTADOR = 'Win32';
const PLATAFORMA_DO_IPHONE = 'iPhone';
const PLATAFORMA_DO_ANDROID = 'Linux armv8l';
const GPU_DE_COMPUTADOR = { fabricante: 'Google Inc. (NVIDIA)', renderizador: 'NVIDIA GeForce RTX 3060' };
const GPU_DO_IPHONE = { fabricante: 'Apple Inc.', renderizador: 'Apple GPU' };
const GPU_DO_ANDROID = { fabricante: 'Google Inc. (Qualcomm)', renderizador: 'Adreno (TM) 750' };

const FUNCOES_DA_PAGINA = [ambiente, midia, iniciar].flatMap((modulo) => Object.values(modulo));

const comoNumero = (valor) => (typeof valor === 'string' ? Number(valor) : valor);

function ehIphone(aparelho) {
  return Boolean(aparelho.id && aparelho.id.includes('iphone'));
}

function plataformaPadrao(aparelho, celular) {
  if (!celular) return PLATAFORMA_DE_COMPUTADOR;
  return ehIphone(aparelho) ? PLATAFORMA_DO_IPHONE : PLATAFORMA_DO_ANDROID;
}

function gpuPadrao(aparelho, celular) {
  if (!celular) return GPU_DE_COMPUTADOR;
  return ehIphone(aparelho) ? GPU_DO_IPHONE : GPU_DO_ANDROID;
}

function inteiroOuPadrao(valor, padrao) {
  return valor && valor !== 'Auto' ? parseInt(valor) : padrao;
}

function ruidosDoPerfil(perfil) {
  const ligado = (campo) => perfil[campo] !== false;
  return {
    canvas: ligado('canvasNoise'),
    webglImagem: ligado('webglImageNoise'),
    retangulos: ligado('clientRectsNoise'),
    audio: ligado('audioNoise'),
    vozes: ligado('speechVoicesNoise'),
  };
}

function sementesDoPerfil(perfil) {
  return {
    canvas: comoNumero(perfil.canvasNoiseSeed || SEMENTE_DO_CANVAS),
    webgl: comoNumero(perfil.webglNoiseSeed || SEMENTE_DO_WEBGL),
    audio: comoNumero(perfil.audioNoiseSeed || SEMENTE_DO_AUDIO),
  };
}

function dispositivosVirtuais(perfil) {
  return {
    videoinput: { id: String(perfil.virtualCamId || 'mock_cam_id'), rotulo: String(perfil.virtualCamLabel || 'HD Camera') },
    audioinput: { id: String(perfil.virtualMicId || 'mock_mic_id'), rotulo: String(perfil.virtualMicLabel || 'Microphone') },
    audiooutput: { id: String(perfil.virtualSpeakerId || 'mock_speaker_id'), rotulo: String(perfil.virtualSpeakerLabel || 'Speakers') },
  };
}

function identificadoresDaTrilha(camera) {
  const id = crypto.randomBytes(32).toString('hex');
  const grupo = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  return { id, grupo, largura: camera.largura, altura: camera.altura };
}

function localDoDisfarce(identidade) {
  return {
    fuso: String(identidade.fuso),
    deslocamento: identidade.deslocamento,
    latitude: comoNumero(identidade.latitude),
    longitude: comoNumero(identidade.longitude),
    rotuloGmt: String(identidade.rotuloGmt),
    idioma: String(identidade.idioma),
    idiomas: identidade.idiomas,
  };
}

function aparelhoDoDisfarce({ perfil, device, celular }) {
  const gpu = gpuPadrao(device, celular);
  return {
    celular,
    plataforma: String(perfil.platformStr || plataformaPadrao(device, celular)),
    nucleos: inteiroOuPadrao(perfil.cpuCores, NUCLEOS_PADRAO),
    memoria: inteiroOuPadrao(perfil.ramSize, MEMORIA_PADRAO),
    gpuFabricante: String(perfil.webglVendor || gpu.fabricante),
    gpuRenderizador: String(perfil.webglRenderer || gpu.renderizador),
    rastreio: String(perfil.doNotTrack),
    protecaoDePortas: String(perfil.portScanProtection || 'enable'),
  };
}

function valoresDoDisfarce(contexto) {
  const { perfil, identidade, camera } = contexto;
  return {
    ...aparelhoDoDisfarce(contexto),
    ...localDoDisfarce(identidade),
    ruidos: ruidosDoPerfil(perfil),
    sementes: sementesDoPerfil(perfil),
    virtuais: dispositivosVirtuais(perfil),
    trilha: identificadoresDaTrilha(camera),
  };
}

function montarScriptDaPagina(valores) {
  const funcoes = FUNCOES_DA_PAGINA.map((funcao) => String(funcao).replace(/\r\n/g, '\n')).join('\n');
  return `(function () {\n${funcoes}\niniciarNaPagina(${JSON.stringify(valores)});\n})();\n`;
}

function gravarExtensao(pastaTemporaria, script) {
  const pasta = path.join(pastaTemporaria, PASTA_DA_EXTENSAO);
  if (!fs.existsSync(pasta)) fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'manifest.json'), JSON.stringify(MANIFESTO));
  fs.writeFileSync(path.join(pasta, 'inject.js'), script);
  return pasta;
}

module.exports = { valoresDoDisfarce, montarScriptDaPagina, gravarExtensao };
