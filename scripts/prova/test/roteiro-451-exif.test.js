'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { valoresDoModelo, camposDeForaQueFaltam } = require('../roteiros/451-aparelho');

const exifDaFotoInjetadaPeloExiftool = {
  Make: 'Apple',
  Model: 'iPhone 8 Plus',
  Orientation: 6,
  ExposureTime: 0.02237140007,
  FNumber: 1.8,
  ISO: 20,
  BrightnessValue: 4.5,
  ExposureCompensation: 0,
  MeteringMode: 1,
  FocalLength: 3.99,
  FocalLengthIn35mmFormat: 28,
  LensModel: 'iPhone 8 Plus back dual camera 3.99mm f/1.8',
};

test('valores do modelo: a compensação de exposição é lida pelo nome que o exiftool dá à tag 0x9204', () => {
  assert.strictEqual(valoresDoModelo(exifDaFotoInjetadaPeloExiftool), true);
});

test('valores do modelo: compensação diferente de zero não passa', () => {
  assert.strictEqual(valoresDoModelo({ ...exifDaFotoInjetadaPeloExiftool, ExposureCompensation: 1 }), false);
});

test('campos de fora: a compensação de exposição é campo desta PR, não entra na lista do que falta', () => {
  assert.deepStrictEqual(camposDeForaQueFaltam({}), [
    'ApertureValue', 'ShutterSpeedValue', 'ExposureProgram', 'ExposureMode', 'LensInfo', 'SubjectArea', 'WhiteBalance',
  ]);
});
