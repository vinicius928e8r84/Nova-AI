'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { executar } = require('../roteiros/502/camera-geral-do-usuario');
const { CHAVE_GERAL_DO_USUARIO } = require('../../../app/electron/services/camera-ajuste-desktop');

function registroSimulado(inicial) {
  const gravacoes = [];
  const valores = { ...inicial };
  const reg = (comando, chave, ...resto) => {
    if (comando === 'add') {
      valores[chave] = resto[resto.indexOf('/d') + 1];
      gravacoes.push([chave, valores[chave]]);
      return '';
    }
    return `\r\n${chave}\r\n    Value    REG_SZ    ${valores[chave]}\r\n`;
  };
  const lerAjustes = async () => [valores.aparelho || null, valores[CHAVE_GERAL_DO_USUARIO] || null, valores.apps || null];
  return { valores, gravacoes, reg, lerAjustes };
}

const comTudoEmAllow = () => registroSimulado({ aparelho: 'Allow', [CHAVE_GERAL_DO_USUARIO]: 'Allow', apps: 'Allow' });

test('desliga só o ajuste geral do usuário, confere a negada e restaura Allow', async () => {
  const registro = comTudoEmAllow();
  const { linhas, falhou } = await executar({ reg: registro.reg, lerAjustes: registro.lerAjustes });
  assert.strictEqual(falhou, false);
  assert.strictEqual(linhas.length, 3);
  assert.ok(linhas.every((texto) => texto.startsWith('OK')), linhas.join('\n'));
  assert.deepStrictEqual(registro.gravacoes, [[CHAVE_GERAL_DO_USUARIO, 'Deny'], [CHAVE_GERAL_DO_USUARIO, 'Allow']]);
  assert.strictEqual(registro.valores[CHAVE_GERAL_DO_USUARIO], 'Allow');
  assert.match(linhas[linhas.length - 1], /reg query final: .*Value REG_SZ Allow$/);
});

test('restaura Allow mesmo quando a conferência quebra no meio', async () => {
  const registro = comTudoEmAllow();
  let chamadas = 0;
  const lerAjustes = async () => {
    chamadas += 1;
    if (chamadas > 1) throw new Error('quebrou depois do Deny');
    return registro.lerAjustes();
  };
  const estado = { negado: false };
  await assert.rejects(executar({ reg: registro.reg, lerAjustes, estado }), /quebrou depois do Deny/);
  assert.strictEqual(registro.valores[CHAVE_GERAL_DO_USUARIO], 'Allow');
  assert.strictEqual(estado.negado, false);
});

for (const [nome, inicial] of [
  ['o ajuste geral do usuário já está em Deny', { aparelho: 'Allow', [CHAVE_GERAL_DO_USUARIO]: 'Deny', apps: 'Allow' }],
  ['o ajuste do aparelho está em Deny', { aparelho: 'Deny', [CHAVE_GERAL_DO_USUARIO]: 'Allow', apps: 'Allow' }],
  ['o ajuste dos apps da área de trabalho está em Deny', { aparelho: 'Allow', [CHAVE_GERAL_DO_USUARIO]: 'Allow', apps: 'Deny' }],
  ['o registro não responde', {}],
]) {
  test(`NÃO DEU sem gravar nada quando ${nome}`, async () => {
    const registro = registroSimulado(inicial);
    const { linhas, falhou } = await executar({ reg: registro.reg, lerAjustes: registro.lerAjustes });
    assert.strictEqual(falhou, true);
    assert.match(linhas[0], /^NÃO DEU \|/);
    assert.deepStrictEqual(registro.gravacoes, []);
  });
}

test('falha quando o ajuste não volta a Allow', async () => {
  const registro = comTudoEmAllow();
  const reg = (comando, chave, ...resto) => registro.reg(comando, chave, ...(registro.valores[chave] === 'Deny' ? ['/d', 'Deny'] : resto));
  const { linhas, falhou } = await executar({ reg, lerAjustes: registro.lerAjustes });
  assert.strictEqual(falhou, true);
  assert.match(linhas[linhas.length - 1], /^FALHOU \| o ajuste geral do usuário voltou a Allow/);
});
