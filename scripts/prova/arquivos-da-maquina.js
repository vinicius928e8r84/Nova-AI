'use strict';

const { executarOuFalhar } = require('./processo');

const SCRIPTS = {
  criar: "for (const p of process.argv.slice(1)) require('fs').mkdirSync(p, { recursive: true })",
  remover: "for (const p of process.argv.slice(1)) require('fs').rmSync(p, { recursive: true, force: true })",
  ler: "process.stdout.write(require('fs').readFileSync(process.argv[1], 'utf8'))",
  existe: "process.exit(require('fs').existsSync(process.argv[1]) ? 0 : 1)",
  escrever: "require('fs').writeFileSync(process.argv[1], process.argv[2])",
  alterado: "try { process.stdout.write(String(require('fs').statSync(process.argv[1]).mtimeMs)) } catch { process.stdout.write('ausente') }",
  ligar: "require('fs').symlinkSync(process.argv[1], process.argv[2], 'junction')",
};

function usarOsArquivos(maquina) {
  const rodarScript = (nome, args) => maquina.executar(['node', '-e', SCRIPTS[nome], ...args]);
  const exigir = async (nome, args) => {
    const resultado = await rodarScript(nome, args);
    if (resultado.codigo !== 0) throw new Error(`falhou em ${nome} ${args.join(' ')}: ${resultado.erro.trim()}`);
    return resultado.saida;
  };
  return {
    criar: pastas => exigir('criar', pastas),
    remover: caminhos => exigir('remover', caminhos),
    ler: caminho => exigir('ler', [caminho]),
    escrever: (caminho, texto) => exigir('escrever', [caminho, texto]),
    ligar: (alvo, ligacao) => exigir('ligar', [alvo, ligacao]),
    existe: async caminho => (await rodarScript('existe', [caminho])).codigo === 0,
    alterado: async caminho => (await rodarScript('alterado', [caminho])).saida,
  };
}

const git = (maquina, pasta, args) => executarOuFalhar(maquina, ['git', '-C', pasta, ...args]);

module.exports = { git, usarOsArquivos };
