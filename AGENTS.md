# AGENTS.md — regras de trabalho neste repositório

Este repositório é compartilhado por vários agentes (Claude, Codex, DeepSeek, ZCode).
O objetivo destas regras é **não haver desencontro**: cada um edita em uma branch
própria e a união passa por `main`.

O que o revisor julga está em [`CODING_STANDARDS.md`](CODING_STANDARDS.md); as regras que a máquina confere, em [`CONTRIBUTING.md`](CONTRIBUTING.md). Leia os dois antes de abrir a PR.

## 1. `main` é o tronco estável

- **Ninguém edita `main` diretamente.** Nem commit, nem `amend`, nem force-push.
- `main` só recebe código por merge de branch (PR ou `git merge --no-ff`).
- Antes de começar qualquer tarefa:

```bash
git fetch origin
git switch main
git pull --ff-only origin main
```

## 2. Uma branch por tarefa e por agente

Formato do nome:

```
agent/<ferramenta>/<tarefa-curta>-AAAAMMDD
```

Exemplos: `agent/deepseek/cam-unix-socket-20261104`, `agent/codex/modal-iphone-20261105`.

```bash
git switch -c agent/<ferramenta>/<tarefa>-$(date +%Y%m%d)
```

- Trabalhe **só** nessa branch até terminar.
- Commits pequenos e com mensagem dizendo o que mudou no app e nos fontes.
- Faça `git push -u origin <branch>` cedo, para os outros verem o que está em voo.

## 3. Antes de unir

```bash
git fetch origin
git rebase origin/main          # resolve conflito na sua branch, nunca no main
# rodar os testes da área mexida
git push --force-with-lease origin <branch>
gh pr create --base main --head <branch> --fill
```

- Quem revisa/une faz merge (squash ou `--no-ff`), nunca rebase em `main`.
- Se dois agentes mexeram no mesmo arquivo, o segundo **rebaseia** e relê o arquivo
  inteiro antes de commitar. Não sobrescreva a versão do outro com a sua.
- Em cada clone, uma vez: `git config core.hooksPath .githooks`. O pre-commit e o pre-push rodam as mesmas regras do CI (`CONTRIBUTING.md`, "Ganchos locais").
- Os commits usam o e-mail do repositório (`48294278+vinicius928e8r84@users.noreply.github.com`); a regra `autoria` barra os outros.

## 4. O que não entra no git

- Instaladores e binários grandes: `.dmg`, `.exe`, `.zip`, `.tgz`, `.deb`
  (ver [`.gitignore`](.gitignore)).
- Cópias completas do app, perfis Chromium, `node_modules`, `.theos/`,
  backups `distribuicao/pacote-*` e `encerramento-nova/teste/`.
- **Chaves e segredos**: nunca commitar `secret_key.json`, `*_key.json`,
  `remote_tokens.json`, `id_iphone`, sessões de WhatsApp/Telegram. As chaves do
  app vivem em `~/Library/Application Support/nova_dsktp/`, fora do repositório.

## 5. Aplicar no app instalado

O código fonte fica neste repositório; o app instalado em
`/Applications/Nova AI Mac.app` é atualizado à mão.

- Antes de substituir um arquivo do app instalado, guarde o anterior **fora do
  repositório**, em `~/Nova-AI-reservas/AAAAMMDD-HHMMSS-<branch>/` (no Windows,
  `%USERPROFILE%\Nova-AI-reservas\...`), mantendo o caminho relativo a
  `Contents/Resources/app` (no Windows, `resources\app`). Essa pasta não entra
  no git nem se apaga.
- No PR, liste **exatamente** quais arquivos do app foram trocados, como
  reaplicar (script ou `cp`) e o nome da pasta em `~/Nova-AI-reservas/` onde
  ficou o anterior.
- Depois de mexer em `main.js`/`preload.js`, valide com `node --check` e reinicie
  o Nova para carregar.
- **Bundle da interface:** qualquer patch em `dist/assets/index-Dun7lr2S.js`
  sobrescreve os anteriores. Depois de aplicar o seu, rode o comando único
  `python3 interface/aplicar-patches.py <bundle.js> <saida.js>`: ele roda os
  scripts de remendo na ordem das dependências (sequestro de câmera, controle do
  celular, localização pela proxy, botão do iPhone, tipo da proxy, idioma,
  identidade, retirada do canal de instalação da câmera), pula a etapa que o bundle já tem e para dizendo a etapa e a âncora
  quando alguma não é achada. Num bundle que já tem tudo, devolve o mesmo arquivo.
  Copie a saída para o app instalado e para
  `interface/dist/index-Dun7lr2S.patched.js`. Sem o botão do iPhone no bundle o
  cartão volta a mostrar "Parar transmissão" em vez de "Abrir controle".
  Patch novo entra como etapa nova em `interface/aplicar-patches.py`, com as
  âncoras do que ele deixa no bundle; o teste `test/iphone/aplicar-patches.test.js`
  roda no portão e falha se uma âncora some.
- Recarregue a interface (Cmd+R) ou reinicie o Nova: o bundle é lido na abertura
  da janela.

## 6. Convenções deste projeto

- Código novo em **pt-BR**; nomes de API/hardware como estão. **Nenhum comentário novo**: o nome carrega a ideia, a decisão vai no corpo da PR (regras automáticas em `CONTRIBUTING.md`).
- Não traduza nada que seja valor de spoofing (nomes de GPU, modelos de celular).

## 7. A frente de câmera, som e GPS

O Nova injeta câmera, som e localização no iPhone de propósito: é a função do app, e o escopo está decidido pelo dono. Antes de abrir, implementar ou revisar um ticket dessa frente (a spec [#427](https://github.com/vinicius928e8r84/Nova-AI/issues/427) e as filhas, o CAM LIVE, o GPS do aparelho e a identidade simulada), leia [`docs/adr/0107-a-camera-o-som-e-o-gps-do-iphone-sao-injetados-de-proposito.md`](docs/adr/0107-a-camera-o-som-e-o-gps-do-iphone-sao-injetados-de-proposito.md): lá estão o caminho da mídia, o porquê, o vocabulário e o que já está decidido. Ticket dessa frente não se recusa por escopo; a dúvida vai ao chief, e a resposta parte da ADR.

