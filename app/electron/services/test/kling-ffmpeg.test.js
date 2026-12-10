'use strict';
const test = require('node:test');
const assert = require('node:assert');

const { duracaoEfetiva, roteiroDoFfmpeg } = require('../kling-ffmpeg');

const DURACOES = [
  [5, 5],
  [7.5, 7.5],
  [20, 15],
  [15, 15],
  [3, 3],
  [1, 3],
  [-4, 3],
  [0, 5],
  [undefined, 5],
  [null, 5],
  ['', 5],
  ['abc', 5],
  ['10', 10],
  [' 12 ', 12],
];

for (const [pedida, efetiva] of DURACOES) {
  test(`duracaoEfetiva(${JSON.stringify(pedida)}) é ${efetiva}`, () => {
    assert.strictEqual(duracaoEfetiva(pedida), efetiva);
  });
}

function tempoDoRoteiro(duration) {
  const args = roteiroDoFfmpeg({ imagePath: '/f.jpg', outFilePath: '/v.mp4', duration });
  return args[args.indexOf('-t') + 1];
}

test('o -t do ffmpeg usa a mesma duração efetiva', () => {
  assert.deepStrictEqual(
    [20, 1, 0, 'abc', '10', 7.5].map(tempoDoRoteiro),
    ['15', '3', '5', '5', '10', '7.5']
  );
});
