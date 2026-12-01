'use strict';

const { rodar, ultimasLinhas } = require('./processo');

const DISTRIBUICAO = 'Ubuntu';
const TEMPO_DA_MONTAGEM = 2400000;
const TEMPO_DA_LIMPEZA = 120000;

const MONTAR = `set -eu
PATH="$HOME/local/usr/bin:/usr/local/bin:/usr/bin:/bin"
export PATH
LD_LIBRARY_PATH="$HOME/local/usr/lib/x86_64-linux-gnu"
export LD_LIBRARY_PATH
url=$1
commit=$2
pr=$3
saida=$4
base="$HOME/nova-lote-wsl"
clone="$base/clone"
destino="$base/pacotes-$commit"
[ -d "$clone/.git" ] || git clone -q "$url" "$clone"
cd "$clone"
[ "$pr" = 0 ] || git fetch -q origin "pull/$pr/head"
git checkout -q -f --detach "$commit"
git clean -fdxq
rm -rf "$destino"
sh iphone/retrato/montar-pacotes.sh "$clone" "$destino" >&2 || { tail -n 15 "$destino"/*.log >&2; exit 1; }
saida_no_wsl=$(wslpath -u "$saida")
mkdir -p "$saida_no_wsl"
cp "$destino"/*.deb "$destino/commit.txt" "$saida_no_wsl/"
`;

const LIMPAR = 'rm -rf "$HOME/nova-lote-wsl"';

const semNulos = texto => texto.replace(/\u0000/g, '');

const comBarras = caminho => caminho.replace(/\\/g, '/');

function criarPacotesNoWsl({ rodarProcesso = rodar, distribuicao = DISTRIBUICAO } = {}) {
  const noWsl = (script, args, tempo) => rodarProcesso('wsl.exe', ['-d', distribuicao, '--exec', 'sh', '-c', script, 'sh', ...args], { tempo });
  return {
    async montar({ url, commit, pr = 0, saida }) {
      const resposta = await noWsl(MONTAR, [url, commit, String(pr), comBarras(saida)], TEMPO_DA_MONTAGEM);
      if (resposta.codigo !== 0) throw new Error(`montar os pacotes no WSL saiu com ${resposta.codigo}: ${ultimasLinhas(semNulos(resposta.erro || resposta.saida))}`);
      return saida;
    },
    async limpar() {
      await noWsl(LIMPAR, [], TEMPO_DA_LIMPEZA);
    },
  };
}

module.exports = { criarPacotesNoWsl };
